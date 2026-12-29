#!/usr/bin/env python3
"""Zero-dependency WebDAV server for Zotero Mac primary host.

Turns your Mac into an unlimited-storage, unlimited-bandwidth WebDAV server
compatible with Zotero Desktop (macOS/Windows) and official Zotero mobile apps
(iPad/iPhone/Android). Pair with Tailscale Serve (https://<mac>.ts.net/zotero)
for zero-warning HTTPS access from iOS/iPadOS/Android anywhere.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import email.utils
import hmac
import html
import os
from pathlib import Path
import secrets
import shutil
import ssl
import sys
import tempfile
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ALLOW_METHODS = "OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, PROPFIND, MOVE, COPY"
CHUNK_SIZE = 256 * 1024


def format_rfc1123(ts: float) -> str:
    return email.utils.formatdate(ts, usegmt=True)


def format_iso8601(ts: float) -> str:
    return dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_etag(st: os.stat_result) -> str:
    return f'"{st.st_mtime_ns:x}-{st.st_size:x}"'


def safe_resolve(root: Path, url_path: str) -> Path | None:
    parsed = urllib.parse.urlsplit(url_path)
    decoded = urllib.parse.unquote(parsed.path)
    parts = [p for p in decoded.split("/") if p and p != "."]
    if any(p == ".." or "\x00" in p or "\\" in p for p in parts):
        return None
    target = (root.joinpath(*parts)).resolve()
    root_resolved = root.resolve()
    try:
        target.relative_to(root_resolved)
    except ValueError:
        return None
    return target


def build_propfind_xml(target: Path, req_href: str, depth: str) -> bytes:
    base_href = req_href.split("?", 1)[0] or "/"
    if target.is_dir() and not base_href.endswith("/"):
        base_href += "/"

    def entry_xml(path: Path, href: str) -> str:
        st = path.stat()
        is_dir = path.is_dir()
        res_type = "<D:collection/>" if is_dir else ""
        size_xml = "" if is_dir else f"<D:getcontentlength>{st.st_size}</D:getcontentlength>"
        etag_xml = "" if is_dir else f"<D:getetag>{html.escape(make_etag(st))}</D:getetag>"
        return (
            "<D:response>"
            f"<D:href>{html.escape(href)}</D:href>"
            "<D:propstat>"
            "<D:prop>"
            f"<D:displayname>{html.escape(path.name or 'root')}</D:displayname>"
            f"<D:resourcetype>{res_type}</D:resourcetype>"
            f"<D:getlastmodified>{format_rfc1123(st.st_mtime)}</D:getlastmodified>"
            f"<D:creationdate>{format_iso8601(st.st_ctime)}</D:creationdate>"
            f"{size_xml}{etag_xml}"
            "</D:prop>"
            "<D:status>HTTP/1.1 200 OK</D:status>"
            "</D:propstat>"
            "</D:response>"
        )

    responses = [entry_xml(target, base_href)]
    if target.is_dir() and depth != "0":
        for child in sorted(target.iterdir(), key=lambda p: p.name):
            if child.name.startswith(".zb-tmp-"):
                continue
            child_href = base_href + urllib.parse.quote(child.name) + ("/" if child.is_dir() else "")
            responses.append(entry_xml(child, child_href))

    body = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<D:multistatus xmlns:D="DAV:">'
        + "".join(responses)
        + "</D:multistatus>"
    )
    return body.encode("utf-8")


class ZoteroWebDAVServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(
        self,
        server_address: tuple[str, int],
        root_dir: Path,
        username: str,
        password: str,
        max_upload_bytes: int = 512 * 1024 * 1024,
    ) -> None:
        self.root_dir = root_dir.resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)
        # Ensure default /zotero folder exists for zero-friction Zotero verification.
        (self.root_dir / "zotero").mkdir(exist_ok=True)
        self.username = username
        self.password = password
        self.max_upload_bytes = max_upload_bytes
        super().__init__(server_address, ZoteroWebDAVHandler)


class ZoteroWebDAVHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: ZoteroWebDAVServer

    def log_message(self, fmt: str, *args: object) -> None:
        if os.environ.get("ZB_WEBDAV_QUIET"):
            return
        sys.stderr.write(f"[Zotero-Bridge WebDAV] {self.address_string()} - {fmt % args}\n")

    def _send_empty(self, status: int, extra_headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Length", "0")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()

    def _check_auth(self) -> bool:
        header = self.headers.get("Authorization", "")
        if header.startswith("Basic "):
            try:
                raw = base64.b64decode(header[6:].strip()).decode("utf-8")
                user, _, pwd = raw.partition(":")
                if hmac.compare_digest(user, self.server.username) and hmac.compare_digest(
                    pwd, self.server.password
                ):
                    return True
            except Exception:
                pass
        self._send_empty(
            HTTPStatus.UNAUTHORIZED,
            {"WWW-Authenticate": 'Basic realm="Zotero Bridge WebDAV", charset="UTF-8"'},
        )
        return False

    def _resolve(self, url_path: str | None = None) -> Path | None:
        target = safe_resolve(self.server.root_dir, self.path if url_path is None else url_path)
        if target is None:
            self._send_empty(HTTPStatus.FORBIDDEN)
        return target

    def _drain_body(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        remaining = length
        while remaining > 0:
            chunk = self.rfile.read(min(remaining, CHUNK_SIZE))
            if not chunk:
                break
            remaining -= len(chunk)

    def do_OPTIONS(self) -> None:
        if not self._check_auth():
            return
        self._send_empty(
            HTTPStatus.OK,
            {
                "DAV": "1, 2",
                "Allow": ALLOW_METHODS,
                "MS-Author-Via": "DAV",
            },
        )

    def do_PROPFIND(self) -> None:
        if not self._check_auth():
            return
        self._drain_body()
        target = self._resolve()
        if target is None:
            return
        if not target.exists():
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        depth = self.headers.get("Depth", "1").strip()
        if depth not in ("0", "1"):
            depth = "1"
        payload = build_propfind_xml(target, self.path, depth)
        self.send_response(HTTPStatus.MULTI_STATUS)
        self.send_header("Content-Type", 'application/xml; charset="utf-8"')
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_MKCOL(self) -> None:
        if not self._check_auth():
            return
        self._drain_body()
        target = self._resolve()
        if target is None:
            return
        if target.exists():
            self._send_empty(HTTPStatus.METHOD_NOT_ALLOWED)
            return
        if not target.parent.exists():
            self._send_empty(HTTPStatus.CONFLICT)
            return
        target.mkdir()
        self._send_empty(HTTPStatus.CREATED)

    def do_HEAD(self) -> None:
        self._serve_file(send_body=False)

    def do_GET(self) -> None:
        self._serve_file(send_body=True)

    def _serve_file(self, send_body: bool) -> None:
        if not self._check_auth():
            return
        target = self._resolve()
        if target is None:
            return
        if not target.exists():
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        if target.is_dir():
            body = b"Zotero Bridge WebDAV ready.\n"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if send_body:
                self.wfile.write(body)
            return
        st = target.stat()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(st.st_size))
        self.send_header("Last-Modified", format_rfc1123(st.st_mtime))
        self.send_header("ETag", make_etag(st))
        self.end_headers()
        if send_body:
            with target.open("rb") as f:
                while True:
                    chunk = f.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    self.wfile.write(chunk)

    def do_PUT(self) -> None:
        if not self._check_auth():
            return
        target = self._resolve()
        if target is None:
            return
        if target.is_dir():
            self._send_empty(HTTPStatus.METHOD_NOT_ALLOWED)
            return
        if not target.parent.exists():
            self._send_empty(HTTPStatus.CONFLICT)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_empty(HTTPStatus.LENGTH_REQUIRED)
            return
        if length < 0 or length > self.server.max_upload_bytes:
            self._send_empty(HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            return
        existed = target.exists()
        fd, tmp_name = tempfile.mkstemp(prefix=".zb-tmp-", dir=target.parent)
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "wb") as out:
                remaining = length
                while remaining > 0:
                    chunk = self.rfile.read(min(remaining, CHUNK_SIZE))
                    if not chunk:
                        raise IOError("Truncated PUT body")
                    out.write(chunk)
                    remaining -= len(chunk)
            os.replace(tmp_path, target)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            self._send_empty(HTTPStatus.INTERNAL_SERVER_ERROR)
            return
        self._send_empty(HTTPStatus.NO_CONTENT if existed else HTTPStatus.CREATED)

    def do_DELETE(self) -> None:
        if not self._check_auth():
            return
        target = self._resolve()
        if target is None:
            return
        if target == self.server.root_dir:
            self._send_empty(HTTPStatus.FORBIDDEN)
            return
        if not target.exists():
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()
        self._send_empty(HTTPStatus.NO_CONTENT)

    def do_MOVE(self) -> None:
        self._transfer(copy=False)

    def do_COPY(self) -> None:
        self._transfer(copy=True)

    def _transfer(self, copy: bool) -> None:
        if not self._check_auth():
            return
        src = self._resolve()
        if src is None:
            return
        if not src.exists():
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        dest_hdr = self.headers.get("Destination", "")
        if not dest_hdr:
            self._send_empty(HTTPStatus.BAD_REQUEST)
            return
        dst = self._resolve(dest_hdr)
        if dst is None:
            return
        if not dst.parent.exists():
            self._send_empty(HTTPStatus.CONFLICT)
            return
        overwrite = self.headers.get("Overwrite", "T").upper() != "F"
        existed = dst.exists()
        if existed and not overwrite:
            self._send_empty(HTTPStatus.PRECONDITION_FAILED)
            return
        if copy:
            if src.is_dir():
                if existed:
                    shutil.rmtree(dst)
                shutil.copytree(src, dst)
            else:
                shutil.copy2(src, dst)
        else:
            if existed and dst.is_dir():
                shutil.rmtree(dst)
            shutil.move(str(src), str(dst))
        self._send_empty(HTTPStatus.NO_CONTENT if existed else HTTPStatus.CREATED)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Zotero Bridge Mac 主主机专属 WebDAV 服务（零依赖）")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址（配合 Tailscale Serve 用 127.0.0.1，局域网直连用 0.0.0.0）")
    parser.add_argument("--port", type=int, default=8765, help="监听端口，默认 8765")
    parser.add_argument("--dir", default=str(Path.home() / "Zotero-Bridge-WebDAV"), help="WebDAV 存储目录")
    parser.add_argument("--user", default=os.environ.get("ZB_WEBDAV_USER", "zotero"), help="WebDAV 用户名")
    parser.add_argument("--password", default=os.environ.get("ZB_WEBDAV_PASS", ""), help="WebDAV 密码（留空则自动生成强密码）")
    parser.add_argument("--cert", help="可选 TLS 证书文件路径（启用 HTTPS）")
    parser.add_argument("--key", help="可选 TLS 私钥文件路径")
    args = parser.parse_args(argv)

    password = args.password or secrets.token_urlsafe(18)
    server = ZoteroWebDAVServer((args.host, args.port), Path(args.dir), args.user, password)
    scheme = "http"
    if args.cert and args.key:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=args.cert, keyfile=args.key)
        server.socket = ctx.wrap_socket(server.socket, server_side=True)
        scheme = "https"

    print(f"Zotero Bridge WebDAV 已启动：{scheme}://{args.host}:{args.port}/")
    print(f"存储根目录：{server.root_dir}")
    print(f"Zotero 同步用户名：{args.user}")
    if not args.password:
        print(f"本次自动生成的密码：{password}")
    print("提示：搭配 `tailscale serve --bg 8765` 即可获得 iPad/iPhone/Android/Windows 全端可用的受信任 HTTPS 地址。")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在关闭 Zotero Bridge WebDAV...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

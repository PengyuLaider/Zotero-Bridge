#!/usr/bin/env python3
"""Zero-dependency WebDAV server for Zotero Mac primary host.

Turns your Mac into an unlimited-storage, unlimited-bandwidth WebDAV server
compatible with Zotero Desktop (macOS/Windows) and official Zotero mobile apps
(iPad/iPhone/Android). Pair with Tailscale Serve (https://<mac>.ts.net/) for
zero-warning HTTPS access from iOS/iPadOS/Android anywhere.

Supports --zotero-storage ~/Zotero/storage (zero-duplicate mode):
when Mac Zotero uploads /zotero/<KEY>.zip for an attachment already stored in
~/Zotero/storage/<KEY>/, only a tiny stub is saved on disk (0 extra GB used!),
and GET/HEAD from Windows/iPad/iPhone/Android dynamically packages and streams
the live ZIP from ~/Zotero/storage/<KEY>/. New uploads from other devices whose
key is not yet in ~/Zotero/storage/ are stored normally so Mac Zotero can pull them.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import email.utils
import hmac
import html
import io
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import ssl
import sys
import tempfile
import urllib.parse
import zipfile
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ALLOW_METHODS = "OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, PROPFIND, MOVE, COPY"
CHUNK_SIZE = 256 * 1024
ZOTERO_ZIP_RE = re.compile(r"^([A-Z0-9]{8})\.zip$")
ZOTERO_REF_SUFFIX = ".zb-ref"
SKIP_STORAGE_PREFIXES = (".zotero", ".DS_Store", ".zb-")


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


def iter_storage_files(storage_item_dir: Path) -> list[tuple[Path, str]]:
    """Collect attachment files inside ~/Zotero/storage/<KEY>/ in deterministic order."""
    out: list[tuple[Path, str]] = []
    if not storage_item_dir.is_dir():
        return out
    for dirpath, dirnames, filenames in os.walk(storage_item_dir):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith(SKIP_STORAGE_PREFIXES))
        for fname in sorted(filenames):
            if fname.startswith(SKIP_STORAGE_PREFIXES):
                continue
            full = Path(dirpath) / fname
            if full.is_file():
                arcname = full.relative_to(storage_item_dir).as_posix()
                out.append((full, arcname))
    return out


def build_storage_zip_bytes(storage_item_dir: Path) -> tuple[bytes, float]:
    """Build a Zotero-compatible ZIP (ZIP_STORED) for ~/Zotero/storage/<KEY>/."""
    files = iter_storage_files(storage_item_dir)
    if not files:
        raise FileNotFoundError(f"Empty storage dir: {storage_item_dir}")
    buf = io.BytesIO()
    latest_mtime = 0.0
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
        for full, arcname in files:
            st = full.stat()
            if st.st_mtime > latest_mtime:
                latest_mtime = st.st_mtime
            zinfo = zipfile.ZipInfo.from_file(full, arcname)
            zinfo.compress_type = zipfile.ZIP_STORED
            # Always set UTF-8 filename flag (bit 11) for CJK PDF filenames
            zinfo.flag_bits |= 0x800
            with full.open("rb") as src:
                zf.writestr(zinfo, src.read())
    return buf.getvalue(), (latest_mtime or storage_item_dir.stat().st_mtime)


def build_propfind_xml(
    target: Path,
    req_href: str,
    depth: str,
    zotero_storage: Path | None = None,
) -> bytes:
    base_href = req_href.split("?", 1)[0] or "/"
    if target.is_dir() and not base_href.endswith("/"):
        base_href += "/"

    def entry_xml(name: str, href: str, is_dir: bool, mtime: float, ctime: float, size: int, etag: str) -> str:
        res_type = "<D:collection/>" if is_dir else ""
        size_xml = "" if is_dir else f"<D:getcontentlength>{size}</D:getcontentlength>"
        etag_xml = "" if is_dir else f"<D:getetag>{html.escape(etag)}</D:getetag>"
        return (
            "<D:response>"
            f"<D:href>{html.escape(href)}</D:href>"
            "<D:propstat>"
            "<D:prop>"
            f"<D:displayname>{html.escape(name or 'root')}</D:displayname>"
            f"<D:resourcetype>{res_type}</D:resourcetype>"
            f"<D:getlastmodified>{format_rfc1123(mtime)}</D:getlastmodified>"
            f"<D:creationdate>{format_iso8601(ctime)}</D:creationdate>"
            f"{size_xml}{etag_xml}"
            "</D:prop>"
            "<D:status>HTTP/1.1 200 OK</D:status>"
            "</D:propstat>"
            "</D:response>"
        )

    def path_entry(path: Path, href: str) -> str:
        st = path.stat()
        return entry_xml(path.name, href, path.is_dir(), st.st_mtime, st.st_ctime, st.st_size, make_etag(st))

    responses = [path_entry(target, base_href)]
    if target.is_dir() and depth != "0":
        seen_names: set[str] = set()
        for child in sorted(target.iterdir(), key=lambda p: p.name):
            if child.name.startswith(".zb-tmp-"):
                continue
            if child.name.endswith(ZOTERO_REF_SUFFIX):
                zip_name = child.name[:-len(ZOTERO_REF_SUFFIX)] + ".zip"
                if zip_name in seen_names:
                    continue
                seen_names.add(zip_name)
                st = child.stat()
                size = st.st_size
                try:
                    meta = json.loads(child.read_text(encoding="utf-8"))
                    size = int(meta.get("size", size))
                except Exception:
                    pass
                child_href = base_href + urllib.parse.quote(zip_name)
                responses.append(entry_xml(zip_name, child_href, False, st.st_mtime, st.st_ctime, size, make_etag(st)))
                continue
            seen_names.add(child.name)
            child_href = base_href + urllib.parse.quote(child.name) + ("/" if child.is_dir() else "")
            responses.append(path_entry(child, child_href))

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
        zotero_storage: Path | None = None,
    ) -> None:
        self.root_dir = root_dir.resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)
        # Ensure default /zotero folder exists for zero-friction Zotero verification.
        (self.root_dir / "zotero").mkdir(exist_ok=True)
        self.zotero_storage = zotero_storage.resolve() if zotero_storage else None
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
        self._drain_body()
        self.close_connection = True
        self._send_empty(
            HTTPStatus.UNAUTHORIZED,
            {
                "WWW-Authenticate": 'Basic realm="Zotero Bridge WebDAV", charset="UTF-8"',
                "Connection": "close",
            },
        )
        return False

    def _resolve(self, url_path: str | None = None) -> Path | None:
        target = safe_resolve(self.server.root_dir, self.path if url_path is None else url_path)
        if target is None:
            self._send_empty(HTTPStatus.FORBIDDEN)
        return target

    def _virtual_storage_key(self, target: Path) -> str | None:
        """If target is /zotero/<KEY>.zip and zotero_storage/<KEY> has files, return KEY."""
        if not self.server.zotero_storage:
            return None
        m = ZOTERO_ZIP_RE.match(target.name)
        if not m:
            return None
        key = m.group(1)
        storage_dir = self.server.zotero_storage / key
        if iter_storage_files(storage_dir):
            return key
        return None

    def _ref_path(self, target: Path) -> Path:
        return target.with_name(target.stem + ZOTERO_REF_SUFFIX)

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
            ref = self._ref_path(target)
            if ref.exists() and self._virtual_storage_key(target):
                st = ref.stat()
                size = st.st_size
                try:
                    size = int(json.loads(ref.read_text(encoding="utf-8")).get("size", size))
                except Exception:
                    pass
                href = self.path.split("?", 1)[0]
                body = (
                    '<?xml version="1.0" encoding="utf-8"?>'
                    '<D:multistatus xmlns:D="DAV:">'
                    "<D:response>"
                    f"<D:href>{html.escape(href)}</D:href>"
                    "<D:propstat><D:prop>"
                    f"<D:displayname>{html.escape(target.name)}</D:displayname>"
                    "<D:resourcetype/>"
                    f"<D:getlastmodified>{format_rfc1123(st.st_mtime)}</D:getlastmodified>"
                    f"<D:getcontentlength>{size}</D:getcontentlength>"
                    f"<D:getetag>{html.escape(make_etag(st))}</D:getetag>"
                    "</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>"
                    "</D:response></D:multistatus>"
                ).encode("utf-8")
                self.send_response(HTTPStatus.MULTI_STATUS)
                self.send_header("Content-Type", 'application/xml; charset="utf-8"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        depth = self.headers.get("Depth", "1").strip()
        if depth not in ("0", "1"):
            depth = "1"
        payload = build_propfind_xml(target, self.path, depth, self.server.zotero_storage)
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
            # Zero-duplicate mode: dynamically package ~/Zotero/storage/<KEY>/ as ZIP
            ref = self._ref_path(target)
            key = self._virtual_storage_key(target)
            if key and (ref.exists() or target.with_suffix(".prop").exists()):
                try:
                    data, mtime = build_storage_zip_bytes(self.server.zotero_storage / key)
                except FileNotFoundError:
                    self._send_empty(HTTPStatus.NOT_FOUND)
                    return
                etag = f'"{int(mtime * 1e9):x}-{len(data):x}"'
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Last-Modified", format_rfc1123(mtime))
                self.send_header("ETag", etag)
                self.end_headers()
                if send_body:
                    self.wfile.write(data)
                return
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

        # Zero-duplicate mode: if <KEY>.zip already exists in local ~/Zotero/storage/<KEY>/,
        # drain stream (verify ZIP header) and save only a tiny .zb-ref stub (0 extra disk space!).
        key = self._virtual_storage_key(target)
        ref = self._ref_path(target)
        if key:
            existed = target.exists() or ref.exists()
            remaining = length
            header_bytes = b""
            try:
                while remaining > 0:
                    chunk = self.rfile.read(min(remaining, CHUNK_SIZE))
                    if not chunk:
                        raise IOError("Truncated PUT body")
                    if len(header_bytes) < 4:
                        header_bytes += chunk[: 4 - len(header_bytes)]
                    remaining -= len(chunk)
                if length >= 4 and not header_bytes.startswith(b"PK"):
                    self._send_empty(HTTPStatus.BAD_REQUEST)
                    return
                if target.exists():
                    target.unlink()
                ref.write_text(json.dumps({"key": key, "size": length}), encoding="utf-8")
            except Exception:
                self._send_empty(HTTPStatus.INTERNAL_SERVER_ERROR)
                return
            self._send_empty(HTTPStatus.NO_CONTENT if existed else HTTPStatus.CREATED)
            return

        existed = target.exists()
        if target.suffix == ".zip" and ref.exists():
            ref.unlink(missing_ok=True)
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
        ref = self._ref_path(target)
        if not target.exists() and ref.exists():
            ref.unlink()
            self._send_empty(HTTPStatus.NO_CONTENT)
            return
        if not target.exists():
            self._send_empty(HTTPStatus.NOT_FOUND)
            return
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()
            if target.suffix == ".zip":
                ref.unlink(missing_ok=True)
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
    parser.add_argument("--dir", default=str(Path.home() / "Zotero-Bridge-WebDAV"), help="WebDAV 元数据与异地上传目录")
    parser.add_argument("--zotero-storage", default=os.environ.get("ZB_ZOTERO_STORAGE", ""), help="可选：本机 Zotero storage 目录（启用零重复占用直出模式）")
    parser.add_argument("--user", default=os.environ.get("ZB_WEBDAV_USER", "zotero"), help="WebDAV 用户名")
    parser.add_argument("--password", default=os.environ.get("ZB_WEBDAV_PASS", ""), help="WebDAV 密码（留空则自动生成强密码）")
    parser.add_argument("--password-file", default=os.environ.get("ZB_WEBDAV_PASS_FILE", ""), help="可选：从 0600 权限文件读取 WebDAV 密码")
    parser.add_argument("--cert", help="可选 TLS 证书文件路径（启用 HTTPS）")
    parser.add_argument("--key", help="可选 TLS 私钥文件路径")
    args = parser.parse_args(argv)

    password = args.password
    if not password and args.password_file:
        password = Path(args.password_file).read_text(encoding="utf-8").strip()
    if not password:
        password = secrets.token_urlsafe(18)
    zotero_storage = Path(args.zotero_storage) if args.zotero_storage else None
    server = ZoteroWebDAVServer(
        (args.host, args.port),
        Path(args.dir),
        args.user,
        password,
        zotero_storage=zotero_storage,
    )
    scheme = "http"
    if args.cert and args.key:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=args.cert, keyfile=args.key)
        server.socket = ctx.wrap_socket(server.socket, server_side=True)
        scheme = "https"

    print(f"Zotero Bridge WebDAV 已启动：{scheme}://{args.host}:{args.port}/", flush=True)
    print(f"WebDAV 根目录：{server.root_dir}", flush=True)
    if server.zotero_storage:
        print(f"零重复占用直出模式已启用：{server.zotero_storage}", flush=True)
    print(f"Zotero 同步用户名：{args.user}", flush=True)
    if not args.password and not args.password_file:
        print(f"本次自动生成的密码：{password}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在关闭 Zotero Bridge WebDAV...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

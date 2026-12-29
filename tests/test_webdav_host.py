#!/usr/bin/env python3
"""End-to-end tests for server/webdav_host.py simulating Zotero WebDAV traffic."""

from __future__ import annotations

import base64
import http.client
import io
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
import webdav_host  # noqa: E402

os.environ["ZB_WEBDAV_QUIET"] = "1"


class TestWebDAVHost(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(prefix="zb-dav-test-")
        self.root = Path(self.tmp.name)
        self.user = "zotero"
        self.pwd = "strong-test-pass-123"
        self.auth = "Basic " + base64.b64encode(f"{self.user}:{self.pwd}".encode()).decode()
        self.server = webdav_host.ZoteroWebDAVServer(("127.0.0.1", 0), self.root, self.user, self.pwd)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
        self.tmp.cleanup()

    def req(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None, auth: bool = True):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        hdrs = dict(headers or {})
        if auth:
            hdrs.setdefault("Authorization", self.auth)
        conn.request(method, path, body=body, headers=hdrs)
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, dict(resp.getheaders()), data

    def test_auth_required_and_options(self) -> None:
        status, hdrs, _ = self.req("OPTIONS", "/zotero/", auth=False)
        self.assertEqual(status, 401)
        self.assertIn("Basic", hdrs.get("WWW-Authenticate", ""))

        status, hdrs, _ = self.req("OPTIONS", "/zotero/")
        self.assertEqual(status, 200)
        self.assertIn("1", hdrs.get("DAV", ""))

    def test_zotero_sync_lifecycle(self) -> None:
        # PROPFIND /zotero/
        status, _, body = self.req("PROPFIND", "/zotero/", headers={"Depth": "0"})
        self.assertEqual(status, 207)
        root_xml = ET.fromstring(body)
        self.assertTrue(root_xml.tag.endswith("multistatus"))

        # PUT lastsync + prop + zip attachment
        status, _, _ = self.req("PUT", "/zotero/lastsync", body=b"1798536000")
        self.assertEqual(status, 201)
        status, _, _ = self.req("PUT", "/zotero/VA9IQPMR.prop", body=b"<properties version='1'><mtime>100</mtime></properties>")
        self.assertEqual(status, 201)
        pdf_zip = b"PK\x03\x04" + b"A" * 8192
        status, _, _ = self.req("PUT", "/zotero/VA9IQPMR.zip", body=pdf_zip)
        self.assertEqual(status, 201)

        # Overwrite existing file returns 204
        status, _, _ = self.req("PUT", "/zotero/lastsync", body=b"1798536099")
        self.assertEqual(status, 204)

        # HEAD & GET round-trip
        status, hdrs, data = self.req("HEAD", "/zotero/VA9IQPMR.zip")
        self.assertEqual(status, 200)
        self.assertEqual(int(hdrs["Content-Length"]), len(pdf_zip))
        self.assertEqual(data, b"")

        status, _, data = self.req("GET", "/zotero/VA9IQPMR.zip")
        self.assertEqual(status, 200)
        self.assertEqual(data, pdf_zip)

        # PROPFIND Depth 1 lists children
        status, _, body = self.req("PROPFIND", "/zotero/", headers={"Depth": "1"})
        self.assertEqual(status, 207)
        self.assertIn(b"VA9IQPMR.zip", body)

        # MKCOL, MOVE, DELETE
        status, _, _ = self.req("MKCOL", "/zotero/sub")
        self.assertEqual(status, 201)
        status, _, _ = self.req("MOVE", "/zotero/VA9IQPMR.prop", headers={"Destination": "/zotero/sub/VA9IQPMR.prop"})
        self.assertEqual(status, 201)
        status, _, _ = self.req("DELETE", "/zotero/sub/VA9IQPMR.prop")
        self.assertEqual(status, 204)

    def test_path_traversal_blocked(self) -> None:
        status, _, _ = self.req("GET", "/zotero/../../etc/passwd")
        self.assertEqual(status, 403)
        status, _, _ = self.req("DELETE", "/")
        self.assertEqual(status, 403)

    def test_zero_duplicate_storage_mode(self) -> None:
        with tempfile.TemporaryDirectory(prefix="zb-storage-") as sdir:
            storage = Path(sdir)
            item_dir = storage / "VA9IQPMR"
            item_dir.mkdir()
            pdf_bytes = b"%PDF-1.4\n% AI4Paper Bilingual Test\n" + b"X" * 4096 + b"\n%%EOF\n"
            (item_dir / "AI4Paper 双语全文 - Test.pdf").write_bytes(pdf_bytes)
            (item_dir / ".zotero-ft-cache").write_text("skip me", encoding="utf-8")

            dav_dir = storage / "dav"
            srv = webdav_host.ZoteroWebDAVServer(
                ("127.0.0.1", 0), dav_dir, self.user, self.pwd, zotero_storage=storage
            )
            port = srv.server_address[1]
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            try:
                def req2(method: str, path: str, body: bytes | None = None, headers: dict | None = None):
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                    hdrs = {"Authorization": self.auth, **(headers or {})}
                    conn.request(method, path, body=body, headers=hdrs)
                    resp = conn.getresponse()
                    data = resp.read()
                    conn.close()
                    return resp.status, dict(resp.getheaders()), data

                # Simulate Mac Zotero uploading .zip + .prop for a key already in ~/Zotero/storage/
                status, _, _ = req2("PUT", "/zotero/VA9IQPMR.zip", body=b"PK\x03\x04fakezip")
                self.assertEqual(status, 201)
                status, _, _ = req2("PUT", "/zotero/VA9IQPMR.prop", body=b"<properties version='1'/>")
                self.assertEqual(status, 201)
                # Ensure no duplicate .zip file was saved on disk — only tiny .zb-ref!
                self.assertFalse((dav_dir / "zotero" / "VA9IQPMR.zip").exists())
                self.assertTrue((dav_dir / "zotero" / "VA9IQPMR.zb-ref").exists())

                # Simulate Windows/iPad/iPhone/Android downloading VA9IQPMR.zip
                status, hdrs, data = req2("GET", "/zotero/VA9IQPMR.zip")
                self.assertEqual(status, 200)
                with zipfile.ZipFile(io.BytesIO(data)) as zf:
                    names = zf.namelist()
                    self.assertEqual(names, ["AI4Paper 双语全文 - Test.pdf"])
                    self.assertEqual(zf.read(names[0]), pdf_bytes)

                # PROPFIND lists VA9IQPMR.zip virtually
                status, _, xml_body = req2("PROPFIND", "/zotero/", headers={"Depth": "1"})
                self.assertEqual(status, 207)
                self.assertIn(b"VA9IQPMR.zip", xml_body)

                # Upload from another device for a key NOT in local storage saves normally
                foreign_zip = b"PK\x03\x04foreign-from-ipad"
                status, _, _ = req2("PUT", "/zotero/IPAD9999.zip", body=foreign_zip)
                self.assertEqual(status, 201)
                self.assertTrue((dav_dir / "zotero" / "IPAD9999.zip").exists())
                status, _, got = req2("GET", "/zotero/IPAD9999.zip")
                self.assertEqual(status, 200)
                self.assertEqual(got, foreign_zip)
            finally:
                srv.shutdown()
                srv.server_close()
                t.join(timeout=3)


if __name__ == "__main__":
    unittest.main()

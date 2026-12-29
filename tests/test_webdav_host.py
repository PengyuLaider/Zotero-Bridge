#!/usr/bin/env python3
"""End-to-end tests for server/webdav_host.py simulating Zotero WebDAV traffic."""

from __future__ import annotations

import base64
import http.client
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET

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


if __name__ == "__main__":
    unittest.main()

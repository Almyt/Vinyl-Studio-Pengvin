import io
import unittest
from email.message import Message

from server import API
from backend import Error


class HTTPBodyTests(unittest.TestCase):
    def handler(self, headers, body=b""):
        handler = API.__new__(API)
        handler.headers = Message()
        for name, value in headers:
            handler.headers[name] = value
        handler.rfile = io.BytesIO(body)
        return handler

    def test_valid_body(self):
        h = self.handler([("Content-Length", "2")], b"{}")
        self.assertEqual(h.read_body(), b"{}")

    def test_missing_length(self):
        with self.assertRaises(Error):
            self.handler([]).read_body()

    def test_duplicate_length(self):
        with self.assertRaises(Error):
            self.handler([
                ("Content-Length", "2"),
                ("Content-Length", "2")
            ], b"{}").read_body()

    def test_invalid_length(self):
        for value in ("abc", "-1", "+2", "2,2", "0"):
            with self.subTest(value=value):
                with self.assertRaises(Error):
                    self.handler([
                        ("Content-Length", value)
                    ]).read_body()

    def test_oversized_body(self):
        with self.assertRaises(Error):
            self.handler([
                ("Content-Length", str(34 * 1024 * 1024))
            ]).read_body()

    def test_incomplete_body(self):
        with self.assertRaises(Error):
            self.handler([
                ("Content-Length", "10")
            ], b"{}").read_body()

    def test_transfer_encoding(self):
        with self.assertRaises(Error):
            self.handler([
                ("Transfer-Encoding", "chunked"),
                ("Content-Length", "2")
            ], b"{}").read_body()

    def test_socket_timeout_configured(self):
        self.assertEqual(API.timeout, 15)


if __name__ == "__main__":
    unittest.main()

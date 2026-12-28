import os
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import requests

from api.index import handler


class HostedApi(unittest.TestCase):
    def test_no_anonymous_preview_or_unsigned_webhook(self):
        with patch.dict(os.environ, {"VERCEL": "1", "BOT_TOKEN": "test", "WEBHOOK_SECRET": "test"}):
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as http:
                thread = threading.Thread(target=http.serve_forever, daemon=True)
                thread.start()
                try:
                    url = f"http://127.0.0.1:{http.server_port}/api"
                    for action in ("open", "admin", "request", "start", "answer", "history", "export", "sync",
                                   "photo", "session", "add", "decide", "favorite", "view", "importFavorites", "catalog", "editRecipe", "card"):
                        r = requests.post(url, json={"action": action, "preview": True, "uid": 10001}, timeout=2)
                        self.assertEqual(r.status_code, 401)
                        self.assertNotIn("recipes", r.json())
                        self.assertIn("no-store", r.headers["Cache-Control"])
                    r = requests.post(url, headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"}, json={}, timeout=2)
                    self.assertEqual(r.status_code, 403)
                    r = requests.post(url, headers={"X-Telegram-Bot-Api-Secret-Token": "test"}, json={}, timeout=2)
                    self.assertEqual(r.json(), {"ok": True})
                finally:
                    http.shutdown()
                    thread.join()

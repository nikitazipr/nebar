import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from server.core import Error, dispatch, webhook


class handler(BaseHTTPRequestHandler):
    preview = False

    def do_POST(self):
        if self.path.split("?")[0].rstrip("/") != "/api":
            return self.respond(404, {"error": "Нет такого маршрута"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 65536:
                raise Error("Неверный размер запроса", 413)
            if self.headers.get_content_type() != "application/json":
                raise Error("Нужен JSON", 415)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise Error("Неверный запрос")
            token = self.headers.get("X-Telegram-Bot-Api-Secret-Token")
            if token is not None and not self.preview:
                result = webhook(data, token)
            else:
                if self.preview and (self.headers.get("Host") not in ("127.0.0.1:5173", "127.0.0.1:8788", "localhost:5173")
                                     or self.headers.get("Origin") not in ("http://127.0.0.1:5173", "http://localhost:5173")):
                    raise Error("Только локальный просмотр", 403)
                result = dispatch(data, local=self.preview)
            self.respond(200, result)
        except Error as e:
            self.respond(e.status, {"error": str(e)})
        except (KeyError, TypeError, json.JSONDecodeError):
            self.respond(400, {"error": "Проверьте данные запроса"})
        except Exception as e:
            print("API error:", type(e).__name__)
            self.respond(503, {"error": "Не удалось получить данные. Повторите попытку."})

    def respond(self, code, result):
        body = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__" and not os.getenv("VERCEL"):
    import sys
    from dotenv import load_dotenv
    load_dotenv(".env.local")
    handler.preview = "--preview" in sys.argv
    ThreadingHTTPServer(("127.0.0.1", 8788), handler).serve_forever()

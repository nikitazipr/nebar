import os
import re
from scripts.preflight import check
from server.core import bot

if not check():
    raise SystemExit("Вебхук не менялся")
url = os.getenv("APP_URL", "").rstrip("/")
if not re.fullmatch(r"https://[A-Za-z0-9.-]+", url):
    raise SystemExit("Укажите APP_URL — HTTPS-адрес проекта без пути")
secret = os.environ["WEBHOOK_SECRET"]
if not re.fullmatch(r"[A-Za-z0-9_-]{32,256}", secret):
    raise SystemExit("Проверьте WEBHOOK_SECRET")
bot("setWebhook", url=url + "/api", secret_token=secret,
    allowed_updates=["message", "callback_query"])
bot("setChatMenuButton", menu_button={"type": "web_app", "text": "Книга", "web_app": {"url": url}})
commands = [
    ("menu", "Меню с кнопками"), ("start", "Открыть книгу рецептов"),
    ("favorites", "Избранное"), ("search", "Поиск по названию, составу или тегам"),
    ("recent", "Недавние"), ("random", "Случайный напиток"), ("id", "Мой Telegram ID")
]
bot("setMyCommands", commands=[{"command": k, "description": v} for k,v in commands])
scope = {"type": "all_group_chats"}
group_commands = [{"command": "search", "description": "Найти напиток по названию, составу или тегам"}]
bot("setMyCommands", scope=scope, commands=group_commands)
if bot("getMyCommands", scope=scope) != group_commands:
    raise SystemExit("Команда поиска в группах не подтверждена")
if bot("getWebhookInfo")["url"] != url + "/api":
    raise SystemExit("Вебхук не подтверждён")
button = bot("getChatMenuButton")
if button.get("type") != "web_app" or button.get("web_app", {}).get("url", "").rstrip("/") != url:
    raise SystemExit("Адрес кнопки меню не подтверждён")
print("Меню и вебхук настроены")

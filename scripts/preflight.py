"""Verify the deployment without updating the bot or sharing any files."""
import os
import re
import sys

import requests
from dotenv import load_dotenv

from server.core import bot
from server.menu import recipes, credentials_json


def check():
    load_dotenv(".env.local")
    errors = []
    if not re.fullmatch(r"[1-9][0-9]{0,18}", os.getenv("ADMIN_ID", "")):
        errors.append("Нужен Telegram ID администратора")
    url = os.getenv("APP_URL", "").rstrip("/")
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+", url):
        errors.append("Нет HTTPS-адреса APP_URL")
    else:
        try:
            r = requests.post(url + "/api", json={"action": "open"}, timeout=15, allow_redirects=False)
            if r.status_code != 401 or not r.json().get("error"):
                errors.append("Публичный API должен отвечать 401 на запрос без подписи")
        except (requests.RequestException, ValueError):
            errors.append("Ошибка проверки HTTPS или маршрута /api")
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,256}", os.getenv("WEBHOOK_SECRET", "")):
        errors.append("Нужен WEBHOOK_SECRET")
    try:
        me = bot("getMe")
        if me.get("username") != "ngbartenderbot":
            errors.append("Токен принадлежит другому боту")
    except Exception:
        errors.append("Не удалось проверить BOT_TOKEN")
    if not errors:
        try:
            response = requests.post(url + "/api", json={"probe": "readiness"},
                headers={"X-Telegram-Bot-Api-Secret-Token": os.environ["WEBHOOK_SECRET"]},
                timeout=32, allow_redirects=False)
            response.raise_for_status()
            info = response.json()
            if (info.get("url") != url or info.get("admin") != int(os.environ["ADMIN_ID"])
                    or info.get("bot") != me["username"] or not info.get("count")):
                errors.append("Проверьте домен, бота, администратора и меню в Vercel")
            else:
                print("База подключена. Рецептов на сервере:", info["count"])
        except (requests.RequestException, ValueError):
            errors.append("Сервер не подтвердил подключение к БД, боту или ТТК")
    public = os.getenv("ALLOW_CSV") == "1" and not credentials_json()
    if not credentials_json() and not public:
        errors.append("Нет GOOGLE_SERVICE_ACCOUNT_JSON")
    else:
        try:
            if not recipes():
                errors.append("Меню пустое")
        except Exception:
            errors.append("Не удалось прочитать ТТК из Google")
    for key in ("SHEET_ID", "REPORT_SHEET_ID"):
        sid = os.getenv(key)
        if not sid:
            if key == "SHEET_ID":
                errors.append("Не указан SHEET_ID")
            continue
        if key == "SHEET_ID" and public:
            print("Внимание! ТТК доступна по ссылке вне Telegram.")
            continue
        if key == "REPORT_SHEET_ID" and not credentials_json():
            errors.append("Для отчётов требуется сервисный аккаунт")
        if key == "REPORT_SHEET_ID" and sid == os.getenv("SHEET_ID"):
            errors.append("Нужна отдельная таблица для отчётов")
        try:
            # Only inspect the anonymous response headers. Never fetch report contents.
            link = f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv"
            if key == "SHEET_ID":
                link += "&gid=" + os.getenv("SHEET_GID", "0")
            with requests.get(link, stream=True, timeout=10) as r:
                if r.ok and "csv" in r.headers.get("Content-Type", ""):
                    errors.append(f"{key} доступна без входа в Google")
                elif (r.status_code not in (401,403) and
                      not r.url.startswith("https://accounts.google.com/")):
                    errors.append(f"Не удалось подтвердить закрытый доступ к {key}")
        except requests.RequestException:
            errors.append(f"Ошибка проверки прав {key}")
    if errors:
        for message in errors:
            print("-", message)
        return False
    print("Проверки пройдены")
    return True


if __name__ == "__main__":
    sys.exit(0 if check() else 1)

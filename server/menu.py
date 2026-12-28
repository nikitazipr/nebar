"""Return only the fields a bartender is allowed to see."""
import hashlib
import json
import os
import re
import time
from threading import Lock
from .catalog import category, kind
from .workbook import workbook, photo_url, MAX_ARCHIVE
from pathlib import Path
from urllib.parse import quote

import requests

LOCAL = Path(".local")
SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]


def credentials_json():
    raw = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
    key = LOCAL / "service-account.json"
    if not raw and not os.getenv("VERCEL") and key.is_file():
        raw = key.read_text(encoding="utf8")
    return raw


def google(*, write=False, drive=False):
    from google.oauth2.service_account import Credentials
    from google.auth.transport.requests import AuthorizedSession
    credentials = Credentials.from_service_account_info(
        json.loads(credentials_json()), scopes=(["https://www.googleapis.com/auth/drive.readonly"] if drive else SCOPES if write else [SCOPES[0] + ".readonly"]))
    return AuthorizedSession(credentials)


def sheets_url(sheet, cell_range):
    return f"https://sheets.googleapis.com/v4/spreadsheets/{sheet}/values/{quote(cell_range, safe='')}"


def download():
    sheet = os.environ["SHEET_ID"]
    if credentials_json():
        # Drive exports include drawings. Sheets API remains useful when Drive is disabled.
        try:
            response = google(drive=True).get(
                f"https://www.googleapis.com/drive/v3/files/{sheet}/export",
                params={"mimeType":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
                timeout=8)
            if response.ok:
                return workbook(response.content)
        except requests.RequestException:
            pass
        response = google().get(sheets_url(sheet, "'ТТК'!A1:L"), timeout=8)
        response.raise_for_status()
        return response.json()["values"], {}
    if os.getenv("ALLOW_CSV") != "1":
        raise RuntimeError("Google Sheets not configured")
    # Explicit opt-in for a workbook that the owner already shares by link.
    gid = os.environ.get("SHEET_GID", "0")
    with requests.get(f"https://docs.google.com/spreadsheets/d/{sheet}/export",
                      params={"gid":gid, "format":"xlsx"}, stream=True, timeout=10) as response:
        response.raise_for_status()
        raw = bytearray()
        for part in response.iter_content(65536):
            if len(raw)+len(part) > MAX_ARCHIVE:
                raise ValueError("Google export exceeds size limit")
            raw.extend(part)
    return workbook(raw)


def read_rows():
    return download()[0]


def parse(rows):
    result = []
    if not rows or rows[0][:9] != ["Категория", "Название", "Ингредиенты", "Метод", "Посуда",
                                    "Гарнир", "Фото (ссылка)", "Примечание", "Показывать"]:
        raise ValueError("Unexpected header")
    seen = set()
    for row in rows[1:]:
        if len(row) < 9 or row[8].strip().lower() not in {"да", "true", "1"}:
            continue
        cat, title, lines, method, glass, garnish, photo, note = [v.strip() for v in row[:8]]
        items = []
        for line in lines.splitlines():
            if not line.strip():
                continue
            parts = re.split(r"\s*[-–—]\s+(?=\d)", line.strip(), maxsplit=1)
            items.append([parts[0], parts[1] if len(parts) == 2 else ""])
        rid = hashlib.sha256((cat + "\n" + title).encode()).hexdigest()[:16]
        if not cat or not title or not items or rid in seen:
            raise ValueError("Invalid or duplicate recipe")
        seen.add(rid)
        extra = {k.strip().lower():v.strip() for k,v in zip(rows[0][9:12],row[9:12])}
        volume = extra.get("выход (мл)", "").replace(",",".")
        clip = extra.get("360", "") or extra.get("360°", "")
        result.append(dict(id=rid, cat=category(cat,title), name=title, items=items, method=method,
                           tags=extra.get("теги",""), prep=kind(cat,title),
                           yieldMl=float(volume) if re.fullmatch(r"\d{1,7}(?:\.\d{1,6})?",volume) and 0<float(volume)<=1000000 else "",
                           orbit=clip if clip=="highball" or photo_url(clip) else "",
                           glass=glass, garnish=garnish, note=note,
                           photo=photo if re.fullmatch(r"embedded:[a-f0-9]{64}", photo) else photo_url(photo)))
    return result


_lock = Lock()
_snapshot = None


def snapshot():
    global _snapshot
    with _lock:
        if not _snapshot or time.monotonic() - _snapshot[0] >= 8:
            rows, photos = download()
            data = parse(rows)
            revision = hashlib.sha256(json.dumps(data,ensure_ascii=False).encode()).hexdigest()
            _snapshot = (time.monotonic(), data, photos, revision)
        return _snapshot


def recipes(local=False):
    return snapshot()[1]


def embedded_photo(rid, ref):
    _, menu, files, _ = snapshot()
    if any(r["id"] == rid and r["photo"] == ref for r in menu):
        return files.get(ref)
    return None


def export_results(rows):
    # Only export to a separate private workbook configured by the owner.
    sheet = os.environ["REPORT_SHEET_ID"]
    if sheet == os.environ["SHEET_ID"]:
        raise ValueError("Separate report workbook required")
    values = [["Начат (UTC)", "Бармен", "Telegram ID", "Верно", "Всего", "%", "Статус", "Ошибки"]]
    for r in rows:
        values.append([time.strftime("%Y-%m-%d %H:%M", time.gmtime(r["started"])), r["name"],
                       str(r["uid"]), r["score"], r["total"], round(100*r["score"]/r["total"]),
                       "Завершён" if r["status"] == "done" else "Прерван", ", ".join(r["errors"])])
    response = google(write=True).put(sheets_url(sheet, "'Результаты'!A1:H"),
                            params={"valueInputOption": "RAW"}, json={"values": values}, timeout=10)
    response.raise_for_status()

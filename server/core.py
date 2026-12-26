import hashlib
import hmac
import json
import os
import random
import re
import secrets
import sqlite3
import time
from collections import Counter
from contextlib import contextmanager
from urllib.parse import parse_qsl

import requests

from .menu import LOCAL, recipes, export_results, credentials_json, snapshot, embedded_photo

LIMIT = 20
rng = random.SystemRandom()


class Error(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def identity(raw):
    if not isinstance(raw, str) or not raw or len(raw) > 8192:
        raise Error("Откройте приложение в Telegram", 401)
    fields = dict(parse_qsl(raw, keep_blank_values=True))
    signature = fields.pop("hash", "")
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    key = hmac.digest(b"WebAppData", os.environ["BOT_TOKEN"].encode(), "sha256")
    digest = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(digest.encode(), signature.encode()):
        raise Error("Подпись Telegram не подтверждена", 401)
    try:
        if not -30 <= time.time() - int(fields["auth_date"]) <= 3600:
            raise Error("Откройте приложение заново в Telegram", 401)
        u = json.loads(fields["user"])
        return int(u["id"]), " ".join([u["first_name"], u.get("last_name", "")]).strip()
    except (KeyError, ValueError, TypeError):
        raise Error("Не удалось проверить данные Telegram", 401)


def admin():
    return int(os.environ["ADMIN_ID"])


@contextmanager
def database(preview=False):
    pg = None if preview else (os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL"))
    if pg:
        import psycopg
        from psycopg.rows import dict_row
        db = psycopg.connect(pg, connect_timeout=6, row_factory=dict_row)
    else:
        if os.getenv("VERCEL"):
            raise Error("Хранилище не подключено", 503)
        LOCAL.mkdir(exist_ok=True)
        db = sqlite3.connect(LOCAL / ("preview.sqlite" if preview else "bar.sqlite"), timeout=6)
        db.row_factory = sqlite3.Row
        db.execute("BEGIN IMMEDIATE")

    def sql(query, *args):
        return db.execute(query.replace("?", "%s") if pg else query, args)
    try:
        sql("""CREATE TABLE IF NOT EXISTS members (
              id TEXT PRIMARY KEY, uid BIGINT NOT NULL, device TEXT NOT NULL, name TEXT NOT NULL,
              state TEXT NOT NULL, created BIGINT NOT NULL, UNIQUE(uid,device))""")
        sql("""CREATE TABLE IF NOT EXISTS attempts (
              id TEXT PRIMARY KEY, uid BIGINT NOT NULL, device TEXT NOT NULL, name TEXT NOT NULL,
              started BIGINT NOT NULL, deadline BIGINT NOT NULL, status TEXT NOT NULL,
              score INTEGER NOT NULL, total INTEGER NOT NULL, step INTEGER NOT NULL,
              questions TEXT NOT NULL, errors TEXT NOT NULL)""")
        sql("CREATE INDEX IF NOT EXISTS by_user ON attempts(uid, started)")
        yield sql, " FOR UPDATE" if pg else ""
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def bot(method, **body):
    url = "https://api.telegram.org/bot" + os.environ["BOT_TOKEN"] + "/" + method
    try:
        r = requests.post(url, json=body, timeout=6)
        if r.ok and r.json().get("ok"):
            return r.json()["result"]
    except (requests.RequestException, ValueError):
        pass
    raise Error("Telegram не ответил", 502)


def notify(member):
    buttons = [{"text": label, "callback_data": state + ":" + member["id"]}
               for label, state in [("Одобрить", "ok"), ("Отклонить", "denied")]]
    bot("sendMessage", chat_id=admin(), text=f"Доступ к ТТК\n{member['name']} · ID {member['uid']}",
        reply_markup={"inline_keyboard": [buttons]})


def decide(sql, mid, state, pending=False):
    if state not in ("ok", "denied"):
        raise Error("Недопустимый статус")
    cond = " AND state='waiting'" if pending else ""
    return sql("UPDATE members SET state=? WHERE id=?" + cond, state, mid).rowcount == 1


def webhook(data, secret):
    expected = os.getenv("WEBHOOK_SECRET")
    if not expected or not hmac.compare_digest(expected.encode(), secret.encode()):
        raise Error("Доступ закрыт", 403)
    if data == {"probe": "readiness"}:
        # No user impersonation or test messages. Check the same services used by the app.
        with database() as (sql, _):
            sql("SELECT 1 FROM members LIMIT 1")
        return {"ok": True, "bot": bot("getMe")["username"], "url": os.environ["APP_URL"],
                "admin": admin(), "count": len(recipes())}
    cb = data.get("callback_query", {})
    if cb and cb["from"]["id"] == admin():
        state, _, mid = cb.get("data", "").partition(":")
        with database() as (sql, _):
            changed = decide(sql, mid, state, pending=True)
        result = ("Доступ открыт" if state == "ok" else "Заявка отклонена") if changed else "Заявка уже обработана"
        bot("answerCallbackQuery", callback_query_id=cb["id"], text=result)
        if changed and "message" in cb:
            bot("editMessageText", chat_id=admin(), message_id=cb["message"]["message_id"],
                text=cb["message"]["text"] + "\n" + result)
    msg = data.get("message", {})
    if msg.get("chat", {}).get("type") == "private" and msg.get("text", "").split(" ", 1)[0] == "/start":
        bot("sendMessage", chat_id=msg["chat"]["id"], text="Negorchit · Книга рецептов",
            reply_markup={"inline_keyboard": [[{"text": "Открыть книгу", "web_app": {"url": os.environ["APP_URL"]}}]]})
    return {"ok": True}


def make_questions(menu, category):
    available = [r for r in menu if (not category or r["cat"] == category) and not r["note"]
                 and all(q and "ассорт" not in n.lower() for n, q in r["items"])]
    pool = {item for r in menu for item, _ in r["items"] if "ассорт" not in item.lower()}
    questions = []
    for i, r in enumerate(rng.sample(available, min(10, len(available)))):
        item, dose = rng.choice(r["items"])
        missing = sorted(pool - {x for x, _ in r["items"]})
        amounts = {q for other in menu for _, q in other["items"]
                   if re.sub(r"^[\d.,]+\s*", "", q) == re.sub(r"^[\d.,]+\s*", "", dose)}
        amounts = sorted(amounts - {q for n, q in r["items"] if n == item})
        if i % 2 and len(amounts) >= 3:
            prompt, answer, wrong = f"Сколько нужно «{item}»?", dose, amounts
        elif len(missing) >= 3:
            prompt, answer, wrong = "Что входит в состав?", item, missing
        else:
            continue
        choices = rng.sample(wrong, 3) + [answer]
        rng.shuffle(choices)
        questions.append(dict(title=r["name"], prompt=prompt, choices=choices, correct=choices.index(answer)))
    if not questions:
        raise Error("Нет уточнённых рецептов для теста")
    return questions


def question(a):
    q = json.loads(a["questions"])[a["step"]]
    return {"id": a["id"], "step": a["step"], "total": a["total"], "seconds": LIMIT,
            "deadline": a["deadline"], "now": int(time.time()), "title": q["title"],
            "prompt": q["prompt"], "choices": q["choices"]}


def history(sql, uid=None):
    query = "SELECT uid,name,started,status,score,total,errors FROM attempts WHERE status!='active'"
    args = () if uid is None else (uid,)
    if args:
        query += " AND uid=?"
    rows = sql(query + " ORDER BY started DESC LIMIT 500", *args).fetchall()
    return [dict(dict(row), errors=json.loads(row["errors"])) for row in rows]


def dispatch(p, local=False):
    action = p.get("action")
    if local and not os.getenv("VERCEL"):
        uid, name = admin(), "Бармен"
    else:
        uid, name = identity(p.get("initData"))
    device = p.get("device")
    if not isinstance(device, str) or not re.fullmatch("[a-f0-9]{32,64}", device):
        raise Error("Не удалось узнать устройство")
    device = hashlib.sha256(device.encode()).hexdigest()
    owner = uid == admin()
    now = int(time.time())
    with database(local) as (sql, lock):
        row = sql("SELECT * FROM members WHERE uid=? AND device=?" + lock, uid, device).fetchone()
        state = "ok" if owner else row["state"] if row else "new"
        if not owner and row:
            name = row["name"]
        if action == "request" and state == "new":
            requested = " ".join(str(p.get("name", "")).split())
            if not 2 <= len(requested) <= 64:
                raise Error("Укажите имя и фамилию")
            if sql("SELECT count(*) AS n FROM members WHERE uid=? AND created>?", uid, now-86400).fetchone()["n"] >= 5:
                raise Error("Слишком много заявок за сутки", 429)
            mid = secrets.token_hex(10)
            saved = sql("INSERT INTO members VALUES (?,?,?,?,?,?) ON CONFLICT(uid,device) DO NOTHING",
                        mid, uid, device, requested, "waiting", now).rowcount

        elif state != "ok":
            if action in ("open", "request"):
                return dict(state=state, name=name)
            raise Error("Доступ закрыт", 403)
        elif action == "open":
            # A lost pagehide request must not leave the last test active.
            sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND device=? AND status='active'", uid, device)
        elif action in ("admin", "decide", "export"):
            if not owner:
                raise Error("Только для администратора", 403)
            if action == "decide" and not decide(sql, p["id"], p["state"]):
                raise Error("Заявка не найдена")
            sql("UPDATE attempts SET status='interrupted' WHERE status='active' AND deadline<?", now-60)
            rows = history(sql)
            if action == "export":
                export_results(rows)
                return {"count": len(rows)}
            members = sql("SELECT id,uid,name,state,created FROM members ORDER BY created DESC").fetchall()
            counts = Counter(title for r in rows for title in r["errors"])
            return dict(members=[dict(m) for m in members], results=rows, common=counts.most_common(10),
                        canExport=bool(os.getenv("REPORT_SHEET_ID") and credentials_json()))
        elif action == "history":
            return {"results": history(sql, uid)}
        elif action in ("answer", "stop"):
            row = sql("SELECT * FROM attempts WHERE id=? AND uid=? AND device=?" + lock, p["id"], uid, device).fetchone()
            if not row or row["status"] != "active":
                raise Error("Попытка уже закончилась", 409)
            a = dict(row)
            if action == "stop" or now > a["deadline"] + 60:
                sql("UPDATE attempts SET status='interrupted' WHERE id=?", a["id"])
                return {"status": "interrupted"}
            if p["step"] != a["step"]:
                raise Error("Ответ уже принят", 409)
            q = json.loads(a["questions"])[a["step"]]
            errors = json.loads(a["errors"])
            if now < a["deadline"] and p["choice"] == q["correct"]:
                a["score"] += 1
            else:
                errors.append(q["title"])
            a["step"] += 1
            a["deadline"] = now + LIMIT
            status = "done" if a["step"] == a["total"] else "active"
            sql("UPDATE attempts SET score=?,step=?,deadline=?,errors=?,status=? WHERE id=?",
                a["score"], a["step"], a["deadline"], json.dumps(errors), status, a["id"])
            if status == "done":
                return dict(status=status, score=a["score"], total=a["total"], errors=errors)
            return question(a)
        elif action not in ("start","sync","photo"):
            raise Error("Неизвестное действие")
    if action == "request":
        if saved:
            try:
                notify(dict(id=mid, uid=uid, name=requested))
            except Error:
                return {"state": "waiting", "notice": "Заявка в списке администратора. Уведомление не доставлено."}
        return {"state": "waiting"}
    if action == "sync":
        _, menu, _, version = snapshot()
        if version == p.get("version"):
            return {"version":version}
        return {"version": version, "recipes": menu}
    if action == "photo":
        photo = embedded_photo(p.get("id"), p.get("ref"))
        if not photo:
            raise Error("Нет фотографии", 404)
        return {"photo": photo}
    menu = recipes(local)
    if action == "open":
        return dict(state="ok", uid=uid, name=name, admin=owner, recipes=menu,
                    version=hashlib.sha256(json.dumps(menu,ensure_ascii=False).encode()).hexdigest())
    questions = make_questions(menu, p.get("category"))
    started = int(time.time())
    a = dict(id=secrets.token_hex(12), uid=uid, device=device, name=name, started=started,
             deadline=started+LIMIT, status="active", score=0, total=len(questions),
             step=0, questions=json.dumps(questions), errors="[]")
    with database(local) as (sql, lock):
        if not owner and not sql("SELECT id FROM members WHERE uid=? AND device=? AND state='ok'" + lock, uid, device).fetchone():
            raise Error("Доступ отозван", 403)
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND status='active'", uid)
        sql("INSERT INTO attempts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", *a.values())
    return question(a)

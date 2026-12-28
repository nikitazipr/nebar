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

from .access import (Error, init_access, current, request_access, add_member, moderate,
                     member_list, chat_allowed)
from .search import chat_response, exact
from . import groups
from . import library, catalog
from .menu import LOCAL, recipes, export_results, credentials_json, snapshot, embedded_photo

LIMIT = 20
rng = random.SystemRandom()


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
        username = u.get("username", "")
        name = " ".join([u["first_name"], u.get("last_name", "")]).strip()
        # Derive a stable, non-authenticating identifier from the verified launch.
        session_key = hashlib.sha256(digest.encode()).hexdigest()
        return int(u["id"]), name, username, session_key, int(fields["auth_date"])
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
        init_access(sql)
        library.init_library(sql)
        catalog.init(sql)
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
        if method=="sendPhoto":
            photo = body.pop("photo")
            fields = {k: v if isinstance(v,str) else json.dumps(v,ensure_ascii=False) for k,v in body.items()}
            r = requests.post(url, data=fields, files={"photo":("recipe.jpg",photo,"image/jpeg")}, timeout=9)
        else:
            r = requests.post(url, json=body, timeout=6)
        if r.ok and r.json().get("ok"):
            return r.json()["result"]
    except (requests.RequestException, ValueError):
        pass
    raise Error("Telegram не ответил", 502)


def send_card(item,target,keyboard):
    try:
        from .cards import render
        bot("sendPhoto", **target, photo=render(item), caption=item["name"][:480],
            reply_markup={"inline_keyboard":keyboard})
        return True
    except (Error, OSError, ValueError):
        return False


def notify(member):
    buttons = [{"text": label, "callback_data": state + ":" + member["id"]}
               for label, state in [("Одобрить", "ok"), ("Отклонить", "denied")]]
    username = "@" + member["username"] if member["username"] else "Юзернейм не указан"
    bot("sendMessage", chat_id=admin(),
        text=f"Заявка на доступ\n{member['name']}\n{username}\nTelegram ID {member['uid']}",
        link_preview_options={"is_disabled": True}, reply_markup={"inline_keyboard": [buttons]})


def chat_reply(uid, command, value="", callback=None):
    links = [[library.button("Меню", "menu:home"), library.book_button()]]
    if command == "home":
        return "Выберите раздел внизу или пришлите название напитка. Книга открывается кнопкой у поля ввода.", []
    if command == "id":
        return f"Ваш Telegram ID — {uid}", []
    if command == "search" and not value:
        return "Пришлите название, ингредиент или тег. Можно указать несколько слов, например «ром лайм».", []
    if command == "useful":
        # Only old text keyboards reach the bot. Replace them once with the direct Web App key.
        return "Клавиатура обновлена. Теперь «Полезное» открывает сайт сразу.", []
    denied = "Доступ к рецептам закрыт. Откройте книгу, чтобы проверить доступ.", links
    if uid != admin():
        with database() as (sql, _):
            if not chat_allowed(sql, uid):
                return denied
    try:
        source = recipes()
        with database() as (sql, _):
            menu, _ = catalog.read(sql,source)
    except Exception:
        return "Не удалось загрузить меню. Попробуйте ещё раз.", links
    available = {item["id"]: item for item in menu}
    if command in ("favorites", "recent"):
        page = int(value) if re.fullmatch(r"[0-9]{1,5}", value) else 0
        with database() as (sql, _):
            if uid != admin() and not chat_allowed(sql, uid):
                return denied
            ids = library.favorites(sql, uid) if command == "favorites" else library.recent(sql, uid)
        answer, keyboard = library.listing(ids, available, command, page)
        return answer, keyboard + links
    if command in ("save","unsave") and callback:
        if value not in available:
            return "Этот напиток больше не доступен.", links
        saved = command == "save"
        with database() as (sql, _):
            if uid != admin() and not chat_allowed(sql, uid):
                return denied
            library.favorite(sql, uid, value, saved)
        try:
            bot("editMessageReplyMarkup", chat_id=uid, message_id=callback["message"]["message_id"],
                reply_markup={"inline_keyboard":library.recipe_keyboard(value, saved)})
            return None
        except Error:
            return ("Добавлено в избранное" if saved else "Удалено из избранного"), links
    if command == "random" and menu:
        command, value = "drink", rng.choice(menu)["id"]
    answer, keyboard, rid = chat_response(menu, value, value if command == "drink" else None)
    if rid:
        with database() as (sql, _):
            if uid != admin() and not chat_allowed(sql, uid):
                return denied
            library.view(sql, uid, rid)
            saved = rid in library.favorites(sql, uid)
        keys = library.recipe_keyboard(rid, saved)
        if command=="search" and exact(available[rid],value):
            if send_card(available[rid],dict(chat_id=uid,protect_content=True),
                         [[library.button("Состав текстом","drink:"+rid)]]+keys):
                return None
        return answer, keys
    return answer, keyboard + links


def send_chat(uid, command, value="", callback=None):
    reply = chat_reply(uid, command, value, callback)
    if reply:
        text, keyboard = reply
        # Telegram accepts one markup per message. Inline results keep the reply keyboard in place.
        markup = {"inline_keyboard": keyboard} if keyboard else library.menu_keyboard()
        bot("sendMessage", chat_id=uid, text=text, protect_content=True,
            link_preview_options={"is_disabled": True}, reply_markup=markup)


def webhook(data, secret):
    expected = os.getenv("WEBHOOK_SECRET")
    if not expected or not hmac.compare_digest(expected.encode(), secret.encode()):
        raise Error("Доступ закрыт", 403)
    if data == {"probe": "readiness"}:
        # No user impersonation or test messages. Check the same services used by the app.
        from .cards import render
        render(dict(name="Тест",cat="Проверка",items=[["Вода","1 мл"]]))
        source = recipes()
        with database() as (sql, _):
            menu, _ = catalog.read(sql,source)
            # Confirm the transition without returning any member data.
            if sql("""SELECT 1 FROM members old
                LEFT JOIN memberships m ON m.uid=old.uid
                WHERE m.uid IS NULL LIMIT 1""").fetchone():
                raise Error("Не все аккаунты перенесены", 503)
        return {"ok": True, "bot": bot("getMe")["username"], "url": os.environ["APP_URL"],
                "admin": admin(), "count": len(menu)}
    if groups.handle(data, database=database, bot=bot, recipes=recipes, admin=admin, send_card=send_card):
        return {"ok":True}
    cb = data.get("callback_query", {})
    if cb and cb.get("data", "").startswith(("drink:", "menu:", "save:", "unsave:")):
        uid = cb["from"]["id"]
        chat = cb.get("message", {}).get("chat", {})
        bot("answerCallbackQuery", callback_query_id=cb["id"])
        if chat.get("type") == "private" and chat.get("id") == uid:
            command, _, value = cb["data"].partition(":")
            if command == "menu":
                command, _, value = value.partition(":")
                if command not in ("home","id","search","random","favorites","recent"):
                    return {"ok": True}
            send_chat(uid, command, value, cb)
        return {"ok": True}
    if cb and cb["from"]["id"] == admin() and cb.get("data","").startswith(("ok:", "denied:")):
        state, _, mid = cb.get("data", "").partition(":")
        with database() as (sql, lock):
            changed = moderate(sql, lock, admin(), mid, state, pending=True)
        result = ("Доступ открыт" if state == "ok" else "Заявка отклонена") if changed else "Заявка уже обработана"
        bot("answerCallbackQuery", callback_query_id=cb["id"], text=result)
        if changed and "message" in cb:
            bot("editMessageText", chat_id=admin(), message_id=cb["message"]["message_id"],
                text=cb["message"]["text"] + "\n" + result)
    msg = data.get("message", {})
    text = msg.get("text", "").strip()
    if msg.get("chat", {}).get("type") == "private" and text:
        uid = msg["chat"]["id"]
        if msg.get("from", {}).get("id", uid) != uid or msg.get("from", {}).get("is_bot"):
            return {"ok": True}
        if text.startswith("/"):
            raw, _, value = text.partition(" ")
            command = raw.split("@")[0][1:].lower()
            if command not in ("id", "search", "favorites", "recent", "random"):
                command = "home"
            send_chat(uid, command, value.strip() if command=="search" else "")
        elif action := library.MENU_ACTIONS.get(text.casefold()):
            send_chat(uid, action)
        else:
            send_chat(uid, "search", text)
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
        uid, name, username, session_key, launched = admin(), "Бармен", "", "preview", 0
    else:
        uid, name, username, session_key, launched = identity(p.get("initData"))
    owner = uid == admin()
    now = int(time.time())
    with database(local) as (sql, lock):
        state, row = ("ok", None) if owner else current(sql, lock, uid, session_key, launched, username, action)
        if row:
            name = row["name"]
        if action == "request" and state == "ok":
            action = "open"
        if action == "request" and state in ("new", "waiting", "denied"):
            submission = request_access(sql, uid, p.get("name"), username, row, now)
            if submission is None:
                return dict(state="waiting", name=name, retryAt=row["created"] + 60)
        elif state != "ok":
            if action in ("open", "request"):
                return dict(state=state, name=name, retryAt=row["created"]+60 if row else 0)
            raise Error("Доступ закрыт", 403)
        elif action == "session":
            return {"state": "ok"}
        elif action == "open":
            favs = library.favorites(sql, uid)
            # The legacy attempts.device column now identifies a signed launch, never a permission.
            sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND device=? AND status='active'", uid, session_key)
        elif action in ("catalog", "editRecipe", "card"):
            if not owner:
                raise Error("Только для администратора",403)
        elif action == "sync":
            favs = library.favorites(sql, uid)
        elif action in ("admin", "decide", "export", "add"):
            if not owner:
                raise Error("Только для администратора", 403)
            if action == "add":
                add_member(sql, lock, admin(), p)
            if action == "decide" and not moderate(sql, lock, admin(), p["id"], p["state"], session_id=p.get("sessionId")):
                raise Error("Заявка изменилась. Обновите список.", 409)
            sql("UPDATE attempts SET status='interrupted' WHERE status='active' AND deadline<?", now-60)
            rows = history(sql)
            if action == "export":
                export_results(rows)
                return {"count": len(rows)}
            members = member_list(sql)
            counts = Counter(title for r in rows for title in r["errors"])
            return dict(members=members, results=rows, common=counts.most_common(10),
                        canExport=bool(os.getenv("REPORT_SHEET_ID") and credentials_json()))
        elif action == "history":
            return {"results": history(sql, uid)}
        elif action in ("answer", "stop"):
            row = sql("SELECT * FROM attempts WHERE id=? AND uid=? AND device=?" + lock, p["id"], uid, session_key).fetchone()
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
        elif action not in ("start", "photo", "favorite", "view", "importFavorites"):
            raise Error("Неизвестное действие")
    if action == "request" and state != "ok":
        result = dict(state="waiting", name=submission["name"], retryAt=now+60)
        if not local:
            try:
                notify(submission)
            except Error:
                result["notice"] = "Заявка сохранена. Уведомление не доставлено."
        return result
    if action == "photo":
        rid, ref = p.get("id"), p.get("ref")
        if isinstance(ref,str) and ref.startswith("https://iimg.su/i/"):
            from .photos import shared_image
            source = recipes(local)
            with database(local) as (sql,_):
                photo_menu, _ = catalog.read(sql,source)
            photo = shared_image(ref) if any(r["id"]==rid and r.get("photo")==ref for r in photo_menu) else None
        else:
            photo = embedded_photo(rid, ref)
        if not photo:
            raise Error("Нет фотографии", 404)
        return {"photo": photo}
    source = snapshot()[1] if action=="sync" else recipes(local)
    with database(local) as (sql, lock):
        if action=="editRecipe":
            menu, trash = catalog.write(sql,lock,source,p)
        else:
            menu, trash = catalog.read(sql,source)
    version = catalog.revision(menu)
    if action in ("catalog","editRecipe"):
        return dict(recipes=menu, trash=trash, version=version, editVersion=catalog.revision([menu,trash]))
    if action=="card":
        from .cards import preview
        return preview(menu,p.get("id"))
    if action == "sync":
        result = {"version":version}
        if version != p.get("version"):
            result["recipes"] = menu
        if p.get("favorites", []) != favs:
            result["favorites"] = favs
        return result
    # A cold Google export can take seconds. Recheck access after it, outside the first transaction.
    if action in ("favorite", "view", "importFavorites"):
        valid = {r["id"] for r in menu}
        with database(local) as (sql, lock):
            if not owner and current(sql, lock, uid, session_key, launched, username, action)[0] != "ok":
                raise Error("Доступ отозван", 403)
            if action == "importFavorites":
                library.import_favorites(sql, uid, p.get("ids"), valid)
            else:
                rid = p.get("id")
                if not isinstance(rid, str) or rid not in valid:
                    raise Error("Рецепт не найден", 404)
                if action == "view":
                    library.view(sql, uid, rid)
                    return {"ok": True}
                library.favorite(sql, uid, rid, p.get("saved"))
            return {"favorites": library.favorites(sql, uid)}
    if action == "open":
        return dict(state="ok", uid=uid, name=name, admin=owner, recipes=menu, favorites=favs,
                    version=version)
    questions = make_questions(menu, p.get("category"))
    started = int(time.time())
    a = dict(id=secrets.token_hex(12), uid=uid, device=session_key, name=name, started=started,
             deadline=started+LIMIT, status="active", score=0, total=len(questions),
             step=0, questions=json.dumps(questions), errors="[]")
    with database(local) as (sql, lock):
        if not owner and current(sql, lock, uid, session_key, launched, username, "start")[0] != "ok":
            raise Error("Доступ отозван", 403)
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND status='active'", uid)
        sql("INSERT INTO attempts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", *a.values())
    return question(a)

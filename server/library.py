"""Account-scoped recipe references shared by the bot and Mini App."""
import os
import time

from .access import Error


def init_library(sql):
    sql("""CREATE TABLE IF NOT EXISTS recipe_library (
        uid BIGINT NOT NULL, rid TEXT NOT NULL, saved BIGINT, viewed BIGINT,
        PRIMARY KEY (uid,rid))""")


def favorites(sql, uid):
    return [row["rid"] for row in sql(
        "SELECT rid FROM recipe_library WHERE uid=? AND saved>0 ORDER BY saved DESC,rid", uid
    ).fetchall()]


def recent(sql, uid):
    return [row["rid"] for row in sql(
        "SELECT rid FROM recipe_library WHERE uid=? AND viewed>0 ORDER BY viewed DESC,rid", uid
    ).fetchall()]


def view(sql, uid, rid):
    sql("""INSERT INTO recipe_library(uid,rid,viewed) VALUES (?,?,?)
        ON CONFLICT(uid,rid) DO UPDATE SET viewed=excluded.viewed""", uid, rid, time.time_ns()//1000)


def favorite(sql, uid, rid, on):
    if not isinstance(on, bool):
        raise Error("Укажите состояние избранного")
    sql("""INSERT INTO recipe_library(uid,rid,saved) VALUES (?,?,?)
        ON CONFLICT(uid,rid) DO UPDATE SET saved=excluded.saved""", uid, rid, time.time_ns()//1000 if on else 0)


def import_favorites(sql, uid, ids, valid):
    if not isinstance(ids, list) or len(ids) > 1000 or not all(isinstance(i,str) for i in ids):
        raise Error("Проверьте список избранного")
    # A previous explicit removal (saved=0) wins over an old copy on a different device.
    selected = list(dict.fromkeys(i for i in ids if i in valid))
    if not selected:
        return
    now = time.time_ns()//1000
    args = [value for i, rid in enumerate(selected) for value in (uid, rid, now-i)]
    values = ",".join(["(?,?,?)"] * len(selected))
    sql(f"""INSERT INTO recipe_library(uid,rid,saved) VALUES {values}
        ON CONFLICT(uid,rid) DO UPDATE SET saved=COALESCE(recipe_library.saved,excluded.saved)""", *args)


def button(text, data):
    return {"text": text, "callback_data": data}


def book_button():
    return {"text": "Открыть книгу", "web_app": {"url": os.environ["APP_URL"]}}


MENU_ROWS = (
    (("Избранное", "favorites"), ("Поиск", "search"), ("Недавние", "recent")),
    (("Случайный", "random"), ("Мой ID", "id"), ("Полезное", "useful")),
)
MENU_ACTIONS = {label.casefold(): action for row in MENU_ROWS for label, action in row}
MENU_ACTIONS["меню"] = "home"


def menu_key(label, action):
    if action == "useful":
        return {"text": label, "web_app": {"url": "https://onclinic.kz/proktologiya"}}
    return {"text": label}


def menu_keyboard():
    return {
        "keyboard": [[menu_key(label, action) for label, action in row] for row in MENU_ROWS],
        "resize_keyboard": True,
        "is_persistent": True,
        "one_time_keyboard": False,
        "input_field_placeholder": "Название напитка",
    }


def recipe_keyboard(rid, saved):
    toggle = button("Убрать из избранного", "unsave:"+rid) if saved else button("В избранное", "save:"+rid)
    return [[toggle], [button("Меню", "menu:home"), book_button()]]


def listing(ids, available, kind, page):
    items = [available[rid] for rid in ids if rid in available]
    title = "Избранное" if kind == "favorites" else "Недавние"
    if not items:
        text = ("Добавьте напиток в избранное, нажав на сердце в книге или кнопку под рецептом."
                if kind == "favorites" else "Здесь появятся рецепты, которые вы открыли в книге или в чате.")
        return text, []
    page = min(page, (len(items)-1)//8)
    rows = [[button(f"{r['name']} · {r['cat']}"[:64], "drink:"+r["id"])]
            for r in items[page*8:page*8+8]]
    nav = []
    if page:
        nav.append(button("Назад", f"menu:{kind}:{page-1}"))
    if (page+1)*8 < len(items):
        nav.append(button("Дальше", f"menu:{kind}:{page+1}"))
    if nav:
        rows.append(nav)
    return title, rows

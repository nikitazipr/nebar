"""Only address explicit mentions in groups. Approval is checked for every button."""
import re
from . import catalog, library
from .search import find_drinks, chat_response, exact
from .access import chat_allowed

NAME = "ngbartenderbot"
PROMPT = "Ответьте на это сообщение названием напитка, ингредиентом или тегом."
BOT_LINK = {"text":"Открыть бота","url":f"https://t.me/{NAME}?start=book"}


def handle(data, *, database, bot, recipes, admin, send_card):
    cb = data.get("callback_query", {})
    message = cb.get("message",{}) if cb else data.get("message",{})
    chat = message.get("chat",{})
    if chat.get("type") not in ("group","supergroup"):
        return False
    sender = cb.get("from",{}) if cb else message.get("from",{})
    uid = sender.get("id")
    if not uid or sender.get("is_bot"):
        return True
    target = {"chat_id":chat["id"],"protect_content":True}
    if message.get("is_topic_message") and message.get("message_thread_id"):
        target["message_thread_id"] = message["message_thread_id"]
    def send(text, rows=None):
        bot("sendMessage",**target,text=text,link_preview_options={"is_disabled": True},
            reply_markup={"inline_keyboard":(rows or [])+[[BOT_LINK]]})
    def answer(text=""):
        bot("answerCallbackQuery", callback_query_id=cb["id"],text=text)
    page = 0
    if cb:
        data = cb.get("data","")
        match = re.fullmatch(r"grp:(pick|save|text):([a-f0-9]{16,24})",data)
        paging = re.fullmatch(r"grp:page:([0-9]{1,5})",data)
        if paging and message.get("text","").startswith("Поиск «"):
            page = int(paging.group(1))
            cmd, value = "search", message["text"][7:].rsplit("»\n",1)[0]
        elif match:
            cmd, value = match.groups()
        else:
            return True
    else:
        text = message.get("text","").strip()
        tag = re.compile(r"(?<![\w@])(?:/(?:search|recipe|start|help))?@"+NAME+r"(?!\w)",re.I)
        reply = message.get("reply_to_message", {})
        if tag.search(text):
            value = tag.sub(" ",text).strip(" ,:—-")
        elif re.match(r"^/search(?:\s|$)", text, re.I):
            value = text[7:].strip()
        elif (text and reply.get("from",{}).get("username","").lower()==NAME
              and reply.get("text")==PROMPT):
            value = text
        else:
            return True
        cmd = "search"
    with database() as (sql,_):
        allowed = uid == admin() or chat_allowed(sql, uid)
    if not allowed:
        if cb:
            answer("Откройте бота и запросите доступ.")
        else:
            send("Для поиска нужен доступ к книге.")
        return True
    if cmd=="search" and not value:
        bot("sendMessage", **target, text=PROMPT,
            reply_parameters={"message_id":message["message_id"]},
            reply_markup={"force_reply":True,"selective":True,"input_field_placeholder":"Например, ром лайм"})
        return True
    if cmd=="search" and len(value)>256:
        send("Сократите запрос до 256 символов.")
        return True
    if cb and cmd!="save":
        answer()
    try:
        source = recipes()
    except Exception:
        if cmd=="save":
            answer("Каталог временно недоступен")
        else:
            send("Каталог временно недоступен.")
        return True
    with database() as (sql,_):
        if uid!=admin() and not chat_allowed(sql,uid):
            return True
        menu,_ = catalog.read(sql,source)
        results = find_drinks(menu, value) if cmd=="search" else [r for r in menu if r["id"]==value]
        if cmd=="save" and results:
            library.favorite(sql,uid,value,True)
        elif len(results)==1:
            library.view(sql,uid,results[0]["id"])
    if cmd=="save":
        answer("Сохранено в избранном" if results else "Позиция недоступна")
    elif not results:
        send("Совпадений нет. Попробуйте другой запрос.")
    elif len(results)>1:
        last = (len(results)-1)//8
        page = min(page,last)
        rows = [[library.button(f"{r['name']} · {r['cat']}"[:64],"grp:pick:"+r["id"])]
                for r in results[page*8:page*8+8]]
        if last:
            rows.append([library.button(label,f"grp:page:{n}") for label,n in
                         (("Назад",page-1),("Дальше",page+1)) if 0<=n<=last])
        summary = f"Поиск «{value}»\nНайдено {len(results)}"
        if last:
            summary += f" · Страница {page+1} из {last+1}"
        if cb:
            bot("editMessageText",chat_id=chat["id"],message_id=message["message_id"],
                text=summary,reply_markup={"inline_keyboard":rows+[[BOT_LINK]]},
                link_preview_options={"is_disabled": True})
        else:
            send(summary,rows)
    else:
        r = results[0]
        rows = [[library.button("В избранное","grp:save:"+r["id"]),BOT_LINK]]
        if cmd=="pick" or (cmd=="search" and exact(r,value)):
            keys = [[library.button("Состав текстом","grp:text:"+r["id"])]] + rows
            if send_card(r,target,keys):
                return True
        text = chat_response(menu,rid=r["id"])[0]
        bot("sendMessage",**target,text=text,reply_markup={"inline_keyboard":rows},link_preview_options={"is_disabled":True})
    return True

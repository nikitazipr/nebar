import hashlib
import hmac
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode

from server import core, menu

OWNER = 10001
HEADER = ["Категория","Название","Ингредиенты","Метод","Посуда","Гарнир","Фото (ссылка)","Примечание","Показывать"]
ROWS = [HEADER] + [["Чаи", f"Чай {i}", f"Сироп {i} - {i}.25 мл\nЧай Сенча- 7 г", "", "", "", "", "", "да"] for i in range(1,12)]


def signed(uid, dated=None, username="", query="123"):
    fields = {"auth_date": str(dated or int(time.time())), "user":json.dumps({"id":uid,"first_name":"Test","username":username}), "query_id":query}
    payload = "\n".join(f"{k}={v}" for k,v in sorted(fields.items())).encode()
    secret = hmac.new(b"WebAppData",b"mock",hashlib.sha256).digest()
    return urlencode({**fields,"hash":hmac.new(secret,payload,hashlib.sha256).hexdigest()})


class Tests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.dict(os.environ, {"APP_URL":"https://example.org","ADMIN_ID":str(OWNER),"BOT_TOKEN":"mock","WEBHOOK_SECRET":"expected"}, clear=True))
        self.enterContext(patch.object(core,"LOCAL",Path(folder.name)))
        self.data=self.enterContext(patch.object(core,"recipes",return_value=menu.parse(ROWS)))
        self.launched = int(time.time())
        self.notify=self.enterContext(patch.object(core,"bot"))

    def send(self, action, uid=OWNER, device="a"*32, **extra):
        return core.dispatch(dict(action=action,initData=signed(uid,self.launched,query=device),device=device,**extra))

    def test_identity(self):
        self.assertEqual(core.identity(signed(34))[0],34)
        for raw in ("",signed(123)+"1",signed(123,10), signed(123,int(time.time())+200)):
            with self.assertRaises(core.Error):
                core.identity(raw)
        with patch.dict(os.environ, {"VERCEL":"1"}):
            with self.assertRaises(core.Error):
                core.dispatch(dict(action="open",device="a"*32),local=True)

    def test_access(self):
        self.assertEqual(self.send("open",20)["state"],"new")
        self.send("request",20,name="Иван Тест")
        self.send("request",20,name="Иван Тест")
        self.notify.assert_called_once()
        self.assertNotIn("recipes",self.send("open",20))
        for action in ("admin","history","start","export","decide","sync","photo"):
            with self.assertRaises(core.Error):
                self.send(action,20)
        self.data.assert_not_called()
        mid=self.send("admin")["members"][0]["id"]
        cb=dict(callback_query={"from":{"id":OWNER},"id":"test","data":"ok:"+mid})
        with self.assertRaises(core.Error):
            core.webhook(cb,"wrong")
        core.webhook(cb,"expected")
        self.assertIn("recipes",self.send("open",20))
        with self.assertRaises(core.Error):
            self.send("admin",20)
        self.assertEqual(self.send("open",20,"b"*32)["state"],"ok")
        self.assertEqual(self.send("open",21)["state"],"new")
        self.send("decide",id=mid,state="denied")
        core.webhook(cb,"expected")
        self.assertEqual(self.send("open",20)["state"],"denied")

    def test_signed_username_and_repeat(self):
        payload = dict(action="request", initData=signed(20, username="real_account"), device="a"*32,
                       name="Кира Тест", username="fake")
        core.dispatch(payload)
        message = self.notify.call_args.kwargs["text"]
        self.assertIn("Кира Тест", message)
        self.assertIn("@real_account", message)
        self.assertNotIn("fake", message)
        old = self.send("admin")["members"][0]
        self.assertEqual(old["username"],"real_account")
        core.dispatch(payload)
        self.notify.assert_called_once()
        with core.database() as (sql,_):
            sql("UPDATE memberships SET created=created-61")
        core.dispatch(payload)
        self.assertEqual(self.notify.call_count,2)
        mid=self.send("admin")["members"][0]["id"]
        self.assertNotEqual(old["id"],mid)
        core.webhook(dict(callback_query={"id":"old","from":{"id":OWNER},"data":"ok:"+old["id"]}),"expected")
        self.assertEqual(self.send("open",20)["state"],"waiting")
        self.send("decide",id=mid,state="denied")
        self.assertEqual(self.send("request",20,name="Новое имя")["state"],"waiting")
        self.assertIn("Юзернейм не указан",self.notify.call_args.kwargs["text"])

    def test_add_kick_ban(self):
        for target in (OWNER,0,-1,2**52,"@user","bad"):
            with self.assertRaises(core.Error):
                self.send("add",telegramId=target,name="Тест")
        invite=self.send("add",telegramId="20",name="Иван Тест")["members"][0]
        self.assertEqual(invite["state"],"invited")
        self.assertEqual(self.send("open",20)["name"],"Иван Тест")
        self.assertEqual(self.send("open",20,"b"*32)["state"],"ok")
        with self.assertRaises(core.Error):
            self.send("add",20,telegramId=21,name="Тест")
        mid=invite["id"]
        self.assertEqual(len(self.send("admin")["members"]),1)
        self.send("start",20)
        launch=signed(20,self.launched,query="a"*32)
        target=core.identity(launch)[3]
        with self.assertRaises(core.Error):
            self.send("decide",id=mid,state="kick",sessionId="unknown")
        self.send("decide",id=mid,state="kick",sessionId=target)
        self.assertEqual(self.send("open",20)["state"],"kicked")
        self.assertEqual(self.send("session",20,"b"*32)["state"],"ok")
        self.assertEqual(self.send("history",20,"b"*32)["results"][0]["status"],"interrupted")
        with self.assertRaises(core.Error):
            self.send("session",20)
        self.assertEqual(self.send("request",20,name="Тест")["state"],"kicked")
        self.assertEqual(core.dispatch(dict(action="open",initData=launch,device="f"*32))["state"],"kicked")
        self.assertEqual(self.send("open",20,"c"*32)["state"],"ok")
        self.assertEqual(self.send("admin")["members"][0]["state"],"ok")
        self.notify.assert_not_called()
        self.send("decide",id=mid,state="ban")
        for device in ("a"*32,"b"*32,"c"*32):
            self.assertEqual(self.send("open",20,device)["state"],"banned")
            self.assertEqual(self.send("request",20,device,name="Тест")["state"],"banned")
        with self.assertRaises(core.Error):
            self.send("add",telegramId=20,name="Тест")
        self.send("decide",id=mid,state="unban")
        self.assertEqual(self.send("open",20)["state"],"denied")
        self.assertEqual(self.send("request",20,name="Тест")["state"],"waiting")

    def test_grant_follows_signed_account_without_device(self):
        first=signed(20,query="phone")
        second=signed(20,query="desktop")
        for launch in (first,second):
            response=core.dispatch(dict(action="request",initData=launch,name="Иван Тест"))
            self.assertEqual(response["state"],"waiting")
        self.notify.assert_called_once()
        member,=self.send("admin")["members"]
        self.send("decide",id=member["id"],state="ok")
        for launch in (first,second,signed(20,query="tablet")):
            result=core.dispatch(dict(action="open",initData=launch))
            self.assertEqual(result["state"],"ok")
            self.assertEqual(result["name"],"Иван Тест")
        self.assertEqual(self.send("request",20,name="Тест")["state"],"ok")
        self.notify.assert_called_once()
        self.assertEqual(core.dispatch(dict(action="open",initData=signed(21),uid=20))["state"],"new")
        self.assertEqual(len(self.send("admin")["members"]),1)

    def test_legacy_approvals(self):
        from server.access import migrate_members
        with core.database() as (sql,_):
            for uid, states in [(20,["ok","denied","waiting"]), (21,["waiting","waiting"]),
                                (22,["denied"]), (23,["ok","ok"]), (24,["invited"])]:
                for n,state in enumerate(states):
                    sql("INSERT INTO members VALUES (?,?,?,?,?,?)",str(uid)+"-"+str(n),uid,str(n),"Имя",state,100+n)
            sql("INSERT INTO accounts(uid,banned) VALUES (23,1)")
            migrate_members(sql)
            migrate_members(sql)
        admin=self.send("admin")["members"]
        self.assertEqual(len(admin),5)
        self.assertEqual(self.send("open",20)["state"],"ok")
        self.assertEqual(self.send("open",21)["state"],"waiting")
        self.assertEqual(self.send("open",22)["state"],"denied")
        self.assertEqual(self.send("open",23)["state"],"banned")
        self.assertEqual(self.send("open",24)["state"],"ok")
        self.send("decide",id="20-0",state="denied")
        self.assertEqual(self.send("open",20)["state"],"denied")
        with self.assertRaises(core.Error):
            self.send("decide",id="20-2",state="ok")
        self.send("decide",id="21-1",state="ok")
        self.assertEqual(self.send("open",21)["state"],"ok")

    def test_chat_access_and_callbacks(self):
        def chat(text, kind="private"):
            core.webhook({"message":{"text":text,"chat":{"type":kind,"id":20},"from":{"id":20}}},"expected")
        chat("Чай", "group")
        self.notify.assert_not_called()
        chat("/id")
        self.assertIn("20",self.notify.call_args.kwargs["text"])
        chat("Чай")
        self.data.assert_not_called()
        mid = self.send("add",telegramId=20,name="Тест")["members"][0]["id"]
        chat("  ЧАЙ 1 ")
        self.assertTrue(self.notify.call_args.kwargs["photo"].startswith(b"\xff\xd8"))
        chat("ча")
        choices=self.notify.call_args.kwargs["reply_markup"]["inline_keyboard"]
        self.assertEqual(len(choices),9)
        cb={"callback_query":{"id":"hit","from":{"id":20},"message":{"chat":{"type":"private","id":20}},
                              "data":choices[0][0]["callback_data"]}}
        core.webhook(cb,"expected")
        self.assertIn("Состав",self.notify.call_args.kwargs["text"])
        chat("несуществующий")
        self.assertIn("Ничего",self.notify.call_args.kwargs["text"])
        self.send("decide",id=mid,state="ban")
        self.data.reset_mock()
        core.webhook(cb,"expected")
        chat("чай")
        self.data.assert_not_called()

    def test_quiz(self):
        q=self.send("start")
        self.assertNotIn("correct",q)
        with core.database() as (sql,_):
            answers=json.loads(sql("SELECT questions FROM attempts").fetchone()["questions"])
            sql("UPDATE attempts SET deadline=deadline-22")
        for i,answer in enumerate(answers):
            self.assertEqual(len(set(q["choices"])),4)
            p=dict(id=q["id"],step=i,choice=answer["correct"])
            q=self.send("answer",**p)
            with self.assertRaises(core.Error):
                self.send("answer",**p)
        self.assertEqual((q["score"],q["total"]),(9,10))
        self.assertEqual(self.send("history")["results"][0]["errors"],[answers[0]["title"]])
        self.assertEqual(self.send("admin")["common"][0][1],1)

    def test_interrupted(self):
        q=self.send("start")
        self.send("stop",id=q["id"])
        self.assertEqual(self.send("history")["results"][0]["status"],"interrupted")
        self.send("start")
        self.send("open")
        self.assertEqual(len(self.send("history")["results"]),2)

    def test_refresh(self):
        with patch.object(menu, "_snapshot", None), patch.object(menu, "download", return_value=(ROWS, {})) as download:
            initial = self.send("open")
            self.assertEqual(self.send("sync",version=initial["version"]), {"version":initial["version"]})
            self.assertEqual(self.send("sync",version="old")["recipes"], initial["recipes"])
            download.assert_called_once()
            with self.assertRaises(core.Error):
                self.send("photo", id="missing", ref="fake")

    def test_bot_start(self):
        with patch.dict(os.environ, {"APP_URL":"https://example.org"}):
            core.webhook({"message":{"text":"/start book","chat":{"type":"private","id":5}}},"expected")
            markup = self.notify.call_args.kwargs["reply_markup"]
            self.assertTrue(markup["is_persistent"])
            self.assertFalse(markup["one_time_keyboard"])
            self.assertTrue(markup["resize_keyboard"])
            self.assertNotIn("inline_keyboard", markup)
            self.assertEqual(len(markup["keyboard"]), 2)

    def test_chat_menu_and_library(self):
        def message(text):
            core.webhook({"message":{"text":text,"chat":{"type":"private","id":20}}},"expected")
            return self.notify.call_args.kwargs

        def callback(data):
            core.webhook({"callback_query":{"id":"one","from":{"id":20},"data":data,
                "message":{"message_id":9,"chat":{"id":20,"type":"private"}}}},"expected")
            return self.notify.call_args.kwargs

        def buttons(result):
            return [button for row in result["reply_markup"]["inline_keyboard"] for button in row]

        home = message("/menu")["reply_markup"]
        self.assertEqual(list(map(len, home["keyboard"])), [3, 2])
        labels = [b["text"] for row in home["keyboard"] for b in row]
        self.assertEqual(labels, ["Избранное", "Поиск", "Недавние", "Случайный", "Полезное"])
        self.assertEqual(home["keyboard"][1][1], {
            "text": "Полезное", "web_app": {"url": "https://onclinic.kz/proktologiya"}
        })
        self.assertEqual(message("Полезное")["reply_markup"], home)  # Old text-only keyboard.
        self.notify.reset_mock()
        core.webhook({"message": {"chat": {"type": "private", "id": 20},
                      "web_app_data": {"button_text": "Полезное", "data": "ignored"}}}, "expected")
        self.notify.assert_not_called()
        for result in (callback("menu:home"), message("Меню"), message("/id"), message("Поиск")):
            self.assertEqual(result["reply_markup"], home)
        self.assertIn("закрыт", message("Избранное")["text"])
        self.assertIn("Пришлите",callback("menu:search")["text"])
        self.assertIn("закрыт",callback("menu:recent")["text"])
        self.data.assert_not_called()
        key=self.send("add",telegramId=20,name="Тест")["members"][0]["id"]
        recipe=self.send("open",20)["recipes"][0]
        rid=recipe["id"]
        self.assertEqual(self.send("favorite",20,id=rid,saved=True)["favorites"],[rid])
        self.assertEqual(buttons(message("/favorites"))[0]["callback_data"],"drink:"+rid)
        self.send("view",20,id=rid)
        self.assertEqual(buttons(callback("menu:recent"))[0]["callback_data"],"drink:"+rid)
        self.assertEqual(buttons(callback("drink:"+rid))[0]["callback_data"],"unsave:"+rid)
        self.assertEqual(buttons(callback("unsave:"+rid))[0]["callback_data"],"save:"+rid)
        self.assertEqual(self.send("open",20)["favorites"],[])
        callback("save:"+rid)
        with patch.object(core,"snapshot",return_value=(0,self.data.return_value,{},"new")):
            self.assertEqual(self.send("sync",20,version="old")["favorites"],[rid])
        self.assertIn("Состав",message("/random")["text"])
        self.assertEqual(buttons(message("Избранное"))[0]["callback_data"],"drink:"+rid)
        self.assertIn("Состав",message("Случайный")["text"])
        self.assertIn("drink:",buttons(message("Недавние"))[0]["callback_data"])
        self.assertEqual(buttons(message("Недавние"))[-1]["web_app"]["url"], "https://example.org")
        self.assertEqual(self.send("open")["favorites"],[])
        self.send("decide",id=key,state="ban")
        self.assertIn("закрыт",callback("menu:favorites")["text"])
        self.assertIn("закрыт",callback("save:"+rid)["text"])
        for action in ("view", "favorite", "importFavorites"):
            with self.assertRaises(core.Error):
                self.send(action,20,id=rid,saved=True,ids=[rid])

    def test_library_access_revoked_during_download(self):
        key = self.send("add", telegramId=20, name="Тест")["members"][0]["id"]
        def revoke(local):
            self.send("decide", id=key, state="ban")
            return self.data.return_value
        self.data.side_effect = revoke
        with self.assertRaises(core.Error) as denied:
            self.send("view", 20, id=self.data.return_value[0]["id"])
        self.assertEqual(denied.exception.status, 403)
        with core.database() as (sql, _):
            self.assertEqual(core.library.recent(sql, 20), [])

    def test_chat_library_pages(self):
        ids = [r["id"] for r in self.data.return_value]
        self.send("importFavorites", ids=ids)
        _, first = core.chat_reply(OWNER, "favorites")
        self.assertEqual(first[8][0]["callback_data"], "menu:favorites:1")
        _, last = core.chat_reply(OWNER, "favorites", "1")
        self.assertEqual(last[0][0]["callback_data"], "drink:"+ids[8])
        self.assertEqual(last[-2][0]["callback_data"], "menu:favorites:0")
        for rid in (ids[0], ids[1], ids[0]):
            self.send("view", id=rid)
        _, recent = core.chat_reply(OWNER, "recent")
        self.assertEqual([row[0]["callback_data"] for row in recent[:-1]], ["drink:"+rid for rid in ids[:2]])

    def test_import_preserves_explicit_removal(self):
        ids=[r["id"] for r in self.send("open")["recipes"]]
        self.send("favorite",id=ids[0],saved=False)
        self.send("view",id=ids[1])
        result=self.send("importFavorites",ids=ids+["missing",ids[0]])
        self.assertEqual(result["favorites"],ids[1:])
        with self.assertRaises(core.Error):
            self.send("view",id="missing")
        with self.assertRaises(core.Error):
            self.send("favorite",id=ids[0],saved="true")

    def test_catalog_management(self):
        def change(old, op, rid=None, **fields):
            return self.send("editRecipe", operation=op, version=old["editVersion"], id=rid, recipe=fields)
        self.send("add", telegramId=20,name="Тест")
        self.send("open",20)
        for action in ("catalog","card","editRecipe"):
            with self.assertRaises(core.Error) as fail:
                self.send(action,20)
            self.assertEqual(fail.exception.status,403)
        start=self.send("catalog")
        new=change(start,"save",cat="ПФ",name="Тестовый сироп",tags="заготовка",items=[["Тест","50 мл"]],yieldMl=50)
        rid=new["recipes"][-1]["id"]
        self.assertTrue(new["recipes"][-1]["prep"])
        with self.assertRaises(core.Error):
            change(start,"remove",rid)
        changed=change(new,"save",rid,cat="ПФ",name="Новый сироп",items=[["Тест","20 мл"]])
        self.assertEqual(self.send("open",20)["recipes"][-1]["name"],"Новый сироп")
        removed=change(changed,"remove",rid)
        self.assertEqual(removed["trash"][0]["id"],rid)
        restored=change(removed,"restore",rid)
        self.assertEqual(restored["recipes"][-1]["id"],rid)
        base=restored["recipes"][0]
        edited=change(restored,"save",base["id"],**{k:v for k,v in {**base,"name":"Другое имя"}.items() if k!="id"})
        self.data.return_value[0]["method"]="Метод из таблицы"
        fresh=self.send("catalog")
        self.assertEqual(fresh["recipes"][0]["method"],"Метод из таблицы")
        self.assertEqual(fresh["recipes"][0]["name"],"Другое имя")
        reset=change(fresh,"reset",base["id"])
        self.assertEqual(reset["recipes"][0]["name"],base["name"])
        with self.assertRaises(core.Error):
            change(reset,"save",cat="Тест",name="Невалидный",items=[],photo="file:///tmp")

    def test_share_preview(self):
        from server.photos import Preview, shared_image
        parser = Preview()
        parser.feed('<meta property="og:image" content="https://s10.iimage.su.example/s/1/f.jpg">')
        self.assertIsNone(parser.image)
        self.assertIsNone(shared_image("https://iimg.su/i/abc?next=example.com"))
        url = "https://s10.iimage.su/s/12/example.jpg"
        parser.feed(f'<meta property="og:image" content="{url}">')
        self.assertEqual(parser.image,url)

    def test_keywords_and_categories(self):
        from server.search import find_drinks
        r={**self.data.return_value[0],"name":"Alpha Test","tags":"персик","items":[["Bacardi Blanca","10 мл"]]}
        for q in ("ром","rum","bakardi","бакарди","персик","persik","at","bacardi персик"):
            self.assertEqual(find_drinks([r],q),[r],q)
        self.assertEqual(find_drinks([r],"виски"),[])
        self.assertFalse(find_drinks([{**r,"items":[["Ромашка","1 г"]]}],"ром"))
        parsed=menu.parse([HEADER+["Теги","Выход (мл)","360°"],
            ["Своя категория"]+ROWS[1][1:]+["зима","10,5","highball"]])
        self.assertEqual(parsed[0]["cat"],"Своя категория")
        self.assertEqual(parsed[0]["tags"],"зима")
        self.assertEqual(parsed[0]["yieldMl"],10.5)

    def test_group(self):
        import io
        from PIL import Image
        def search(text,uid=20):
            core.webhook({"message":{"text":text,"from":{"id":uid},
                "is_topic_message":True,"message_thread_id":8,"chat":{"type":"supergroup","id":-333}}},"expected")
            return self.notify.call_args
        search("Чай")
        self.notify.assert_not_called()
        search("@ngbartenderbot Чай")
        self.data.assert_not_called()
        key=self.send("add",telegramId=20,name="Тест")["members"][0]["id"]
        command={"message_id":15,"text":"/search@ngbartenderbot","from":{"id":20},
                 "chat":{"type":"group","id":-333}}
        core.webhook({"message":command},"expected")
        prompt=self.notify.call_args.kwargs
        self.assertTrue(prompt["reply_markup"]["force_reply"])
        core.webhook({"message":dict(command,text="Чай 1",reply_to_message={
            "text":prompt["text"],"from":{"username":"ngbartenderbot"}})},"expected")
        self.assertEqual(self.notify.call_args.args[0],"sendPhoto")
        result=search("/search@ngbartenderbot Чай")
        button=result.kwargs["reply_markup"]["inline_keyboard"][0][0]
        self.assertTrue(button["callback_data"].startswith("grp:pick:"))
        next_page=result.kwargs["reply_markup"]["inline_keyboard"][-2][0]["callback_data"]
        core.webhook({"callback_query":{"id":"page","from":{"id":20},"message":{
            "chat":{"type":"group","id":-333},"message_id":18,"text":result.kwargs["text"]},
            "data":next_page}},"expected")
        self.assertIn("Страница 2",self.notify.call_args.kwargs["text"])
        out=search("@ngbartenderbot Чай 1")
        self.assertEqual(out.args[0],"sendPhoto")
        self.assertEqual(out.kwargs["chat_id"],-333)
        self.assertEqual(out.kwargs["message_thread_id"],8)
        self.assertEqual(Image.open(io.BytesIO(out.kwargs["photo"])).size,(1440,1440))
        self.send("decide",id=key,state="ban")
        self.notify.reset_mock()
        core.webhook({"callback_query":{"id":"cb","message":{"chat":{"type":"group","id":-333}},
            "from":{"id":20},"data":button["callback_data"]}},"expected")
        self.notify.assert_called_once()
        self.assertEqual(self.notify.call_args.args[0],"answerCallbackQuery")

    def test_parse(self):
        result=menu.parse([HEADER,ROWS[1]+["Цена"],ROWS[2][:8]+["нет"]])
        self.assertEqual(result[0]["items"],[["Сироп 1","1.25 мл"],["Чай Сенча","7 г"]])
        self.assertEqual(len(result),1)
        self.assertNotIn("Цена",str(result))
        with self.assertRaises(ValueError):
            menu.parse([HEADER,ROWS[1],ROWS[1]])
        with self.assertRaises(ValueError):
            menu.parse([["bad"]])

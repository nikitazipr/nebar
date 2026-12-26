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


def signed(uid, dated=None):
    fields = {"auth_date": str(dated or int(time.time())), "user":json.dumps({"id":uid,"first_name":"Test"}), "query_id":"123"}
    payload = "\n".join(f"{k}={v}" for k,v in sorted(fields.items())).encode()
    secret = hmac.new(b"WebAppData",b"mock",hashlib.sha256).digest()
    return urlencode({**fields,"hash":hmac.new(secret,payload,hashlib.sha256).hexdigest()})


class Tests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.dict(os.environ, {"ADMIN_ID":str(OWNER),"BOT_TOKEN":"mock","WEBHOOK_SECRET":"expected"}, clear=True))
        self.enterContext(patch.object(core,"LOCAL",Path(folder.name)))
        self.data=self.enterContext(patch.object(core,"recipes",return_value=menu.parse(ROWS)))
        self.notify=self.enterContext(patch.object(core,"bot"))

    def send(self, action, uid=OWNER, device="a"*32, **extra):
        return core.dispatch(dict(action=action,initData=signed(uid),device=device,**extra))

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
        self.assertEqual(self.send("open",20,"b"*32)["state"],"new")
        self.assertEqual(self.send("open",21)["state"],"new")
        self.send("decide",id=mid,state="denied")
        core.webhook(cb,"expected")
        self.assertEqual(self.send("open",20)["state"],"denied")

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
            button=self.notify.call_args.kwargs["reply_markup"]["inline_keyboard"][0][0]
            self.assertEqual(button["web_app"]["url"], "https://example.org")

    def test_parse(self):
        result=menu.parse([HEADER,ROWS[1]+["Цена"],ROWS[2][:8]+["нет"]])
        self.assertEqual(result[0]["items"],[["Сироп 1","1.25 мл"],["Чай Сенча","7 г"]])
        self.assertEqual(len(result),1)
        self.assertNotIn("Цена",str(result))
        with self.assertRaises(ValueError):
            menu.parse([HEADER,ROWS[1],ROWS[1]])
        with self.assertRaises(ValueError):
            menu.parse([["bad"]])

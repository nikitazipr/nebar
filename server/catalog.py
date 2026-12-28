"""Validated edits on top of the read-only Google source."""
import hashlib
import json
import math
import re
import secrets

from .access import Error
from .search import index, normalize
from .workbook import photo_url

FIELDS = {"cat": 80, "name": 120, "method": 450, "glass": 120, "garnish": 220,
          "note": 800, "tags": 350, "photo": 2048, "orbit": 2048}


def init(sql):
    sql("""CREATE TABLE IF NOT EXISTS recipe_edits (
        rid TEXT PRIMARY KEY, patch TEXT NOT NULL, custom INTEGER NOT NULL, removed INTEGER NOT NULL)""")
    sql("CREATE TABLE IF NOT EXISTS catalog_lock (key_id INTEGER PRIMARY KEY)")
    sql("INSERT INTO catalog_lock VALUES (1) ON CONFLICT(key_id) DO NOTHING")


def revision(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def kind(category, name):
    return bool(re.search(r"(?:^|\s)(?:п[./ ]?ф|заготовк\w*|полуфабрикат\w*)(?:\s|$|[.:-])",
                          (category+" "+name).lower()))


def category(cat, title):
    # Only split the two legacy combined labels. Publish new source labels verbatim.
    if cat.casefold() == "лимонады и айс-ти":
        return "Айс-ти" if re.search(r"айс[- ]?ти|ice[d -]*tea|холодный чай",title,re.I) else "Лимонады"
    if cat.casefold() == "чаи и cold brew":
        return "Cold brew" if re.search(r"cold|колд",title,re.I) else "Чаи"
    return cat


def clean(raw, source):
    if not isinstance(raw,dict):
        raise Error("Проверьте поля рецепта")
    out = {}
    for key, limit in FIELDS.items():
        value = raw.get(key, "")
        if not isinstance(value,str) or len(value)>limit or "\x00" in value:
            raise Error("Проверьте длину полей")
        out[key] = value.strip()
    if not out["name"] or not out["cat"]:
        raise Error("Укажите название и категорию")
    for key in ("photo", "orbit"):
        url = out[key]
        if not url or (key=="photo" and url == source.get("photo")):
            continue
        if key=="orbit" and url=="highball":
            continue
        if not photo_url(url):
            raise Error("Нужна ссылка HTTPS на изображение или видео")
        if key=="photo":
            out[key] = photo_url(url)
    out["prep"] = raw.get("prep") is True or kind(out["cat"],out["name"])
    volume = raw.get("yieldMl", "")
    if volume not in ("",None):
        try:
            volume = float(str(volume).replace(",","."))
        except (TypeError,ValueError):
            raise Error("Укажите выход в мл")
        if not math.isfinite(volume) or not 0 < volume <= 1000000:
            raise Error("Выход должен быть больше нуля и до 1 000 000 мл")
    out["yieldMl"] = volume or ""
    rows = raw.get("items")
    if not isinstance(rows,list) or not 1 <= len(rows) <= 50:
        raise Error("Добавьте от 1 до 50 ингредиентов")
    out["items"] = []
    for pair in rows:
        if (not isinstance(pair,list) or len(pair)!=2 or
            not all(isinstance(v,str) and len(v)<=140 and "\x00" not in v for v in pair)
            or not pair[0].strip()):
            raise Error("Проверьте названия и количества ингредиентов")
        out["items"].append([v.strip() for v in pair])
    return out


def read(sql, source):
    edits = {r["rid"]:dict(r) for r in sql("SELECT * FROM recipe_edits ORDER BY rid").fetchall()}
    base = {r["id"]:r for r in source}
    result, trash = [], []
    for rid in list(base)+[k for k,e in edits.items() if e["custom"] and k not in base]:
        e = edits.get(rid)
        r = dict(base.get(rid,{}),id=rid)
        if e:
            r.update(json.loads(e["patch"]))
            if e["removed"]:
                trash.append(dict(id=rid, name=r["name"], cat=r["cat"]))
                continue
            r["origin"] = "custom" if e["custom"] else "edited"
        r["keywords"] = index(r)
        result.append(r)
    return result, trash


def write(sql, lock, source, payload):
    sql("SELECT key_id FROM catalog_lock WHERE key_id=1"+lock).fetchone()
    menu, trash = read(sql,source)
    if payload.get("version") != revision([menu,trash]):
        raise Error("Каталог изменился. Закройте редактор и обновите список.",409)
    cmd, rid = payload.get("operation"), payload.get("id")
    base = next((r for r in source if r["id"]==rid), None)
    item = next((r for r in menu if r["id"]==rid),None)
    if cmd == "restore" and any(r["id"]==rid for r in trash):
        sql("UPDATE recipe_edits SET removed=0 WHERE rid=?",rid)
    elif cmd=="reset" and base and item:
        sql("DELETE FROM recipe_edits WHERE rid=?",rid)
    elif cmd=="remove" and item:
        sql("""INSERT INTO recipe_edits VALUES (?, '{}', 0, 1)
            ON CONFLICT(rid) DO UPDATE SET removed=1""",rid)
    elif cmd=="save" and (item or rid is None):
        clean_data = clean(payload.get("recipe"), base or {})
        rid = rid or secrets.token_hex(12)
        patch = {k:v for k,v in clean_data.items() if not base or base.get(k,"") != v}
        if patch:
            sql("""INSERT INTO recipe_edits VALUES (?,?,?,0)
                ON CONFLICT(rid) DO UPDATE SET patch=excluded.patch,removed=0""",
                rid,json.dumps(patch,ensure_ascii=False),int(not base))
        else:
            sql("DELETE FROM recipe_edits WHERE rid=?",rid)
    else:
        raise Error("Неизвестное действие или позиция",404)
    updated, removed = read(sql,source)
    affected = next((r for r in updated if r["id"]==rid),None)
    if affected and any(r["id"]!=rid and normalize(affected["cat"])==normalize(r["cat"])
                        and normalize(affected["name"])==normalize(r["name"]) for r in updated):
        raise Error("Позиция с таким названием уже есть в категории",409)
    return updated, removed

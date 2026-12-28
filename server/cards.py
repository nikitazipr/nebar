"""One square layout for the CMS preview and Telegram. No remote image fetches."""
import base64
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from .access import Error

SIZE = 1440
INK, GOLD, SUB = "#f4f2ec", "#ffde59", "#c1beb5"


@lru_cache(maxsize=64)
def font(size):
    return ImageFont.truetype(str(Path(__file__).with_name("finlandica.ttf")), size)


def wrap(text, size, width):
    f = font(size)
    lines, line = [], ""
    for word in text.split():
        if f.getlength((line+" "+word).strip()) <= width:
            line = (line+" "+word).strip()
            continue
        if line:
            lines.append(line)
        line = ""
        for ch in word:
            if f.getlength(line+ch)>width:
                lines.append(line)
                line = ""
            line += ch
    if line:
        lines.append(line)
    return lines


def layout(r, size):
    rows = []
    def row(a, b="", style="item"):
        n = int(size*({"title":1.65, "meta":0.82, "label":0.82}.get(style,1)))
        gap = int(size*.36)
        if style=="meta":
            left, right = 278, 960
        elif b:
            right = min(520, int(font(n).getlength(b))+4)
            left = 1256-right
        else:
            left, right = 1264, 0
        names = wrap(a,n,left)
        doses = wrap(b,n,right) if b else []
        height = max(len(names),len(doses))*int(n*1.23) + gap
        rows.append((style,n,names,doses,height))
    row(r["name"],style="title")
    vol = r.get("yieldMl")
    row("Состав", f"Выход {vol:g} мл" if vol else "На 1 порцию", "label")
    for a,b in r["items"]:
        row(a,b or "Не указано")
    for key,label in (("method","Метод"),("glass","Посуда"),("garnish","Гарнир"),("note","Примечание"),("tags","Теги")):
        if r.get(key):
            row(label,r[key],"meta")
    return rows


def render(r):
    im = Image.new("RGB",(SIZE,SIZE),"#10100f")
    draw = ImageDraw.Draw(im)
    with Image.open(Path(__file__).with_name("wordmark.png")) as mark:
        im.paste(mark,(70,28))
    category = ("ПФ  /  " if r.get("prep") and r["cat"]!="ПФ" else "") + r["cat"]
    for n in range(38,12,-1):
        if font(n).getlength(category)<920:
            break
    draw.text((1370,60),category,font=font(n),fill=SUB,anchor="rt")
    draw.line((70,152,1370,152),fill=GOLD,width=4)
    y = 172
    for n in [74,68,62,58,54,50,46,42,38,34,30,26,23,20,17,14,12,10]:
        rows = layout(r,n)
        if sum(x[-1] for x in rows) <= 1210:
            break
    if sum(x[-1] for x in rows)>1210:
        raise Error("Для карточки нужно сократить текст",422)
    for i,(style,n,names,doses,height) in enumerate(rows):
        if style=="item" and i%2==0:
            draw.rounded_rectangle((66,y,1374,y+height-2), radius=12, fill="#222220")
        for side,lines in enumerate((names,doses)):
            for j,text in enumerate(lines):
                color = GOLD if style=="label" or (side and style=="item") else SUB if style=="meta" and not side else INK
                x = 386 if style=="meta" and side else 1352 if side else 88
                draw.text((x,y+int(n*.26)+j*int(n*1.23)),text,anchor="rt" if x==1352 else "lt",
                          fill=color,font=font(n))
        y += height
    out = BytesIO()
    im.save(out,"JPEG",quality=92,subsampling=0)
    return out.getvalue()


def preview(menu,rid):
    item = next((r for r in menu if r["id"]==rid),None)
    if not item:
        raise Error("Позиция не найдена",404)
    return {"image":"data:image/jpeg;base64,"+base64.b64encode(render(item)).decode()}

"""Read a single TTK sheet and associate exported drawings with column G."""
import base64
import hashlib
import io
import posixpath as path
import re
import zipfile
from urllib.parse import parse_qs, urlsplit

from defusedxml.ElementTree import fromstring

MAX_ARCHIVE = 24 * 1024 * 1024
MAX_IMAGE = 2800000
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def photo_url(value):
    value = value.strip()
    match = re.match(r'(?i)^=?(?:_xlfn\.)?(?:IMAGE|HYPERLINK)\s*\(\s*"([^"]+)"', value)
    if match:
        value = match[1]
    try:
        url = urlsplit(value)
        host = url.hostname
    except ValueError:
        return ""
    if (url.scheme != "https" or not host or url.username or url.password or len(value) > 2048
            or "\\" in value or any(ord(c) < 32 for c in value)):
        return ""
    if host in ("drive.google.com", "docs.google.com"):
        share = re.search(r"/file/d/([\w-]+)", url.path)
        file_id = share[1] if share else parse_qs(url.query).get("id", [""])[0]
        if re.fullmatch(r"[\w-]{10,128}", file_id):
            return "https://drive.google.com/thumbnail?sz=w1200&id=" + file_id
        return ""
    return value


def picture(data):
    if len(data) > MAX_IMAGE:
        return None
    if data.startswith(b"\xff\xd8\xff"):
        ext = "jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = "png"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        ext = "webp"
    else:
        return None
    return f"data:image/{ext};base64," + base64.b64encode(data).decode("ascii")


def relations(z, name):
    directory, base = path.split(name)
    rels = path.join(directory, "_rels", base + ".rels")
    if rels not in z.namelist():
        return {}
    def target(tag):
        loc = tag.get("Target", "")
        if tag.get("TargetMode") == "External":
            return photo_url(loc)
        return path.normpath(path.join(directory, loc)).lstrip("/")
    return {el.get("Id"): target(el) for el in fromstring(z.read(rels))}


def label(node):
    return "".join(t.text or "" for t in node.iter() if t.tag.rsplit("}",1)[-1]=="t")


def workbook(content):
    if len(content) > MAX_ARCHIVE:
        raise ValueError("Workbook too large")
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        if sum(p.file_size for p in z.infolist()) > 64*1024*1024:
            raise ValueError("Workbook too large")
        book = fromstring(z.read("xl/workbook.xml"))
        sheet = next((s for s in book.findall(".//{*}sheet") if s.get("name")=="ТТК"), None)
        if sheet is None:
            raise ValueError("Missing TTK")
        name = relations(z,"xl/workbook.xml")[sheet.get(REL+"id")]
        root = fromstring(z.read(name))
        rels = relations(z,name)
        strings = ([label(s) for s in fromstring(z.read("xl/sharedStrings.xml"))]
                   if "xl/sharedStrings.xml" in z.namelist() else [])
        rows, images = {}, {}
        for row in root.findall(".//{*}sheetData/{*}row"):
            number = int(row.get("r"))
            cells = [""] * 12
            for cell in row.findall("{*}c"):
                addr = cell.get("r","")
                if not re.fullmatch(r"[A-L]\d+",addr):
                    continue
                idx = ord(addr[0])-65
                text = cell.findtext("{*}v","") or ""
                if cell.get("t", "n") == "n" and re.fullmatch(r"-?\d+\.0+", text):
                    text = text.split(".")[0]
                if cell.get("t") == "s" and text:
                    text = strings[int(text)]
                if cell.get("t") == "inlineStr":
                    text = label(cell)
                if idx == 6 and number > 1:
                    text = photo_url(cell.findtext("{*}f","") or "") or photo_url(text)
                cells[idx] = text
            rows[number] = cells
        for link in root.findall(".//{*}hyperlink"):
            addr = link.get("ref","")
            if re.fullmatch(r"G[0-9]+",addr) and int(addr[1:]) in rows and addr!="G1":
                rows[int(addr[1:])][6] = photo_url(rels.get(link.get(REL+"id"), ""))
        for draw in root.findall("{*}drawing"):
            filename = rels.get(draw.get(REL+"id"))
            if not filename or not filename.startswith("xl/drawings/") or filename not in z.namelist():
                continue
            files = relations(z,filename)
            for anchor in fromstring(z.read(filename)):
                start = anchor.find("{*}from")
                image = anchor.find(".//{*}pic//{*}blip")
                if start is None or image is None or start.findtext("{*}col") != "6":
                    continue
                n = int(start.findtext("{*}row")) + 1
                src = files.get(image.get(REL+"embed"),"")
                if n <= 1 or n not in rows or not src.startswith("xl/media/") or src not in z.namelist():
                    continue
                if z.getinfo(src).file_size > MAX_IMAGE or rows[n][8].strip().lower() not in {"да","1","true"}:
                    continue
                raw = z.read(src)
                data = picture(raw)
                if data:
                    key = "embedded:" + hashlib.sha256(raw).hexdigest()
                    images[key] = data
                    rows[n][6] = key
        return [rows[i] for i in sorted(rows)], images

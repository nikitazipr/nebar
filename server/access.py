"""Device approvals and Telegram-wide moderation. Keep existing member rows intact."""
import re
import secrets
import time


class Error(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def init_access(sql):
    sql("""CREATE TABLE IF NOT EXISTS accounts (
        uid BIGINT PRIMARY KEY, username TEXT NOT NULL DEFAULT '',
        banned INTEGER NOT NULL DEFAULT 0, window_start BIGINT NOT NULL DEFAULT 0,
        submitted INTEGER NOT NULL DEFAULT 0)""")


def account(sql, lock, uid):
    # Serialize every change to this ID, including the first device and admin callbacks.
    if lock:
        sql("SELECT pg_advisory_xact_lock(?)", uid)
    return sql("SELECT * FROM accounts WHERE uid=?", uid).fetchone()


def member_name(name):
    if not isinstance(name, str):
        raise Error("Укажите имя и фамилию")
    name = " ".join(name.split())
    if not 2 <= len(name) <= 64 or any(ord(c) < 32 or c in "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069" for c in name):
        raise Error("Проверьте имя и фамилию")
    return name


def current(sql, lock, uid, device, username, action):
    acc = account(sql, lock, uid)
    if acc and acc["banned"]:
        return "banned", None
    row = sql("SELECT * FROM members WHERE uid=? AND device=?", uid, device).fetchone()
    if action == "open":
        invite = sql("SELECT * FROM members WHERE uid=? AND state='invited'", uid).fetchone()
        if invite:
            # Bind exactly one device. Replace an earlier denial or pending request on it.
            if row:
                sql("DELETE FROM members WHERE id=?", row["id"])
            sql("UPDATE members SET device=?,state='ok' WHERE id=?", device, invite["id"])
            row = sql("SELECT * FROM members WHERE id=?", invite["id"]).fetchone()
        if row and (not acc or acc["username"] != username):
            sql("""INSERT INTO accounts(uid,username) VALUES (?,?)
                ON CONFLICT(uid) DO UPDATE SET username=excluded.username""", uid, username)
    return (row["state"] if row else "new"), row


def request_access(sql, uid, device, name, username, row, now):
    if row and row["state"] == "waiting" and now - row["created"] < 60:
        return None
    name = member_name(name)
    acc = sql("SELECT * FROM accounts WHERE uid=?", uid).fetchone()
    start, count = now, 0
    if acc and now - acc["window_start"] < 86400:
        start, count = acc["window_start"], acc["submitted"]
    if count >= 5:
        raise Error("Лимит заявок на сегодня исчерпан. Повторите позже.", 429)
    sql("""INSERT INTO accounts(uid,username,window_start,submitted) VALUES (?,?,?,?)
        ON CONFLICT(uid) DO UPDATE SET username=excluded.username,
        window_start=excluded.window_start,submitted=excluded.submitted""", uid, username, start, count+1)
    mid = secrets.token_hex(10)
    # A new id makes old inline approval buttons harmless after resubmission.
    sql("""INSERT INTO members(id,uid,device,name,state,created) VALUES (?,?,?,?,'waiting',?)
        ON CONFLICT(uid,device) DO UPDATE SET id=excluded.id,name=excluded.name,
        state='waiting',created=excluded.created""", mid, uid, device, name, now)
    return dict(id=mid, uid=uid, name=name, username=username)


def add_member(sql, lock, owner, p):
    raw = str(p.get("telegramId", "")).strip()
    if not re.fullmatch(r"[1-9][0-9]{0,15}", raw) or int(raw) >= 2**52:
        raise Error("Введите числовой Telegram ID")
    uid = int(raw)
    if uid == owner:
        raise Error("У администратора уже есть доступ")
    name = member_name(p.get("name"))
    acc = account(sql, lock, uid)
    if acc and acc["banned"]:
        raise Error("Сначала снимите блокировку")
    if sql("SELECT 1 FROM members WHERE uid=? AND state IN ('ok','invited','waiting')", uid).fetchone():
        raise Error("У пользователя уже есть доступ или активная заявка", 409)
    sql("""INSERT INTO members(id,uid,device,name,state,created) VALUES (?,?,'invite',?,'invited',?)
        ON CONFLICT(uid,device) DO UPDATE SET id=excluded.id,name=excluded.name,
        state='invited',created=excluded.created""", secrets.token_hex(10), uid, name, int(time.time()))


def moderate(sql, lock, owner, mid, state, pending=False):
    first = sql("SELECT uid FROM members WHERE id=?", mid).fetchone()
    if not first or first["uid"] == owner:
        return False
    uid = first["uid"]
    acc = account(sql, lock, uid)
    row = sql("SELECT * FROM members WHERE id=?", mid).fetchone()
    if not row or (pending and row["state"] != "waiting"):
        return False
    if acc and acc["banned"]:
        if state != "unban":
            return False
        sql("UPDATE accounts SET banned=0,submitted=0 WHERE uid=?", uid)
        return True
    if state == "ban":
        sql("INSERT INTO accounts(uid,banned) VALUES (?,1) ON CONFLICT(uid) DO UPDATE SET banned=1", uid)
        sql("UPDATE members SET state='denied' WHERE uid=?", uid)
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND status='active'", uid)
        return True
    if state == "kick" and row["state"] in ("ok","invited"):
        state = "kicked"
    elif state not in ("ok", "denied") or row["state"] not in ("waiting","ok","denied","kicked"):
        return False
    if row["device"] == "invite" and state == "ok":
        return False
    sql("UPDATE members SET state=? WHERE id=?", state, mid)
    if state != "ok":
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND device=? AND status='active'", uid, row["device"])
    return True


def member_list(sql):
    rows = sql("""SELECT m.id,m.uid,m.name,m.state,m.created,m.device,a.username,a.banned
        FROM members m LEFT JOIN accounts a ON m.uid=a.uid
        ORDER BY CASE WHEN m.state='waiting' THEN 0 ELSE 1 END, m.created DESC,m.id""").fetchall()
    result, blocked = [], set()
    for row in rows:
        m = dict(row)
        invite = m.pop("device") == "invite"
        if m.pop("banned"):
            if m["uid"] in blocked:
                continue
            blocked.add(m["uid"])
            m["state"] = "banned"
        elif invite and m["state"] != "invited":
            continue
        result.append(m)
    return result


def chat_allowed(sql, uid):
    return bool(sql("""SELECT 1 FROM members m LEFT JOIN accounts a ON m.uid=a.uid
        WHERE m.uid=? AND m.state IN ('ok','invited') AND COALESCE(a.banned,0)=0""", uid).fetchone())

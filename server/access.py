"""Authorize Telegram accounts. Session records only support targeted sign-out."""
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
    sql("""CREATE TABLE IF NOT EXISTS memberships (
        uid BIGINT PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
        state TEXT NOT NULL, created BIGINT NOT NULL)""")
    sql("""CREATE TABLE IF NOT EXISTS app_sessions (
        session_key TEXT PRIMARY KEY, uid BIGINT NOT NULL, started BIGINT NOT NULL,
        expires BIGINT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)""")
    sql("CREATE INDEX IF NOT EXISTS sessions_by_user ON app_sessions(uid, expires)")
    # Retain the legacy table for rollback. Never re-import a superseded decision.
    migrate_members(sql)


def migrate_members(sql):
    sql("""INSERT INTO memberships(uid,id,name,state,created)
        SELECT uid,id,name,CASE WHEN state='kicked' THEN 'denied' ELSE state END,created
        FROM (
            SELECT m.*, ROW_NUMBER() OVER (
                PARTITION BY m.uid ORDER BY CASE m.state
                    WHEN 'ok' THEN 0 WHEN 'invited' THEN 1 WHEN 'waiting' THEN 2 ELSE 3 END,
                    m.created DESC,m.id) AS priority
            FROM members m WHERE NOT EXISTS (SELECT 1 FROM memberships g WHERE g.uid=m.uid)
        ) ranked WHERE priority=1 ON CONFLICT(uid) DO NOTHING""")


def account(sql, lock, uid):
    # Serialize every change to this ID, including requests and admin callbacks.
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


def current(sql, lock, uid, session_key, started, username, action):
    acc = account(sql, lock, uid)
    if acc and acc["banned"]:
        return "banned", None
    row = sql("SELECT * FROM memberships WHERE uid=?", uid).fetchone()
    if not row:
        return "new", None
    if action == "open" and (not acc or acc["username"] != username):
        sql("""INSERT INTO accounts(uid,username) VALUES (?,?)
            ON CONFLICT(uid) DO UPDATE SET username=excluded.username""", uid, username)
    if row["state"] not in ("ok", "invited"):
        return row["state"], row
    # A kick invalidates only this signed launch. It never changes membership.
    if sql("SELECT 1 FROM app_sessions WHERE uid=? AND session_key=? AND revoked=1",
           uid, session_key).fetchone():
        return "kicked", row
    if action in ("open", "request"):
        if row["state"] == "invited":
            sql("UPDATE memberships SET state='ok' WHERE uid=?", uid)
        sql("DELETE FROM app_sessions WHERE uid=? AND expires<?", uid, int(time.time()))
        sql("""INSERT INTO app_sessions(session_key,uid,started,expires)
            VALUES (?,?,?,?) ON CONFLICT(session_key) DO NOTHING""",
            session_key, uid, started, started + 3600)
    return "ok", row


def request_access(sql, uid, name, username, row, now):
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
    sql("""INSERT INTO memberships(id,uid,name,state,created) VALUES (?,?,?,'waiting',?)
        ON CONFLICT(uid) DO UPDATE SET id=excluded.id,name=excluded.name,
        state='waiting',created=excluded.created""", mid, uid, name, now)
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
    if sql("SELECT 1 FROM memberships WHERE uid=? AND state IN ('ok','invited','waiting')", uid).fetchone():
        raise Error("У пользователя уже есть доступ или активная заявка", 409)
    sql("""INSERT INTO memberships(id,uid,name,state,created) VALUES (?,?,?,'invited',?)
        ON CONFLICT(uid) DO UPDATE SET id=excluded.id,name=excluded.name,
        state='invited',created=excluded.created""", secrets.token_hex(10), uid, name, int(time.time()))


def moderate(sql, lock, owner, mid, state, pending=False, session_id=None):
    first = sql("SELECT uid FROM memberships WHERE id=?", mid).fetchone()
    if not first or first["uid"] == owner:
        return False
    uid = first["uid"]
    acc = account(sql, lock, uid)
    row = sql("SELECT * FROM memberships WHERE id=?", mid).fetchone()
    if not row or (pending and row["state"] != "waiting"):
        return False
    if acc and acc["banned"]:
        if state != "unban":
            return False
        sql("UPDATE accounts SET banned=0,submitted=0 WHERE uid=?", uid)
        return True
    if state == "kick" and row["state"] == "ok":
        live = sql("""SELECT session_key FROM app_sessions
            WHERE uid=? AND expires>=? AND revoked=0""", uid, int(time.time())).fetchall()
        keys = [r["session_key"] for r in live if session_id is None or r["session_key"] == session_id]
        if len(keys) != 1:
            return False
        sql("UPDATE app_sessions SET revoked=1 WHERE uid=? AND session_key=?", uid, keys[0])
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND device=? AND status='active'", uid, keys[0])
        return True
    if state == "ban":
        sql("INSERT INTO accounts(uid,banned) VALUES (?,1) ON CONFLICT(uid) DO UPDATE SET banned=1", uid)
        state = "denied"
    elif state == "cancel" and row["state"] == "invited":
        state = "denied"
    elif state not in ("ok", "denied") or row["state"] not in ("waiting", "ok", "denied"):
        return False
    sql("UPDATE memberships SET state=? WHERE uid=?", state, uid)
    if state != "ok":
        sql("UPDATE attempts SET status='interrupted' WHERE uid=? AND status='active'", uid)
    return True


def member_list(sql):
    now = int(time.time())
    sql("DELETE FROM app_sessions WHERE expires<?", now)
    live = {}
    for session in sql("""SELECT uid,session_key,started FROM app_sessions
            WHERE revoked=0 AND expires>=? ORDER BY started DESC,session_key""", now).fetchall():
        live.setdefault(session["uid"], []).append(dict(id=session["session_key"], started=session["started"]))
    rows = sql("""SELECT m.id,m.uid,m.name,m.state,m.created,a.username,a.banned
        FROM memberships m LEFT JOIN accounts a ON m.uid=a.uid
        ORDER BY CASE WHEN m.state='waiting' THEN 0 ELSE 1 END, m.created DESC,m.id""").fetchall()
    result = []
    for row in rows:
        m = dict(row)
        if m.pop("banned"):
            m["state"] = "banned"
        m["sessions"] = live.get(m["uid"], []) if m["state"] == "ok" else []
        result.append(m)
    return result


def chat_allowed(sql, uid):
    return bool(sql("""SELECT 1 FROM memberships m LEFT JOIN accounts a ON m.uid=a.uid
        WHERE m.uid=? AND m.state IN ('ok','invited') AND COALESCE(a.banned,0)=0""", uid).fetchone())

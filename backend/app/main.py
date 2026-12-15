import os, json, hmac, hashlib, secrets, sqlite3, time, uuid, base64
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

DATA = Path(os.getenv("DATA_DIR", "/app/data"))
UPLOADS = DATA / "uploads"
DB_PATH = DATA / "family_tasks.db"
DATA.mkdir(parents=True, exist_ok=True)
UPLOADS.mkdir(parents=True, exist_ok=True)

def now():
    return datetime.now(timezone.utc).isoformat()

def connect():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c

def secret():
    value = os.getenv("JWT_SECRET")
    if value: return value.encode()
    p = DATA / ".jwt_secret"
    if not p.exists():
        p.write_bytes(secrets.token_bytes(48))
        try: p.chmod(0o600)
        except OSError: pass
    return p.read_bytes()

KEY = secret()

def b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def token(uid):
    head = b64(b'{"alg":"HS256","typ":"JWT"}')
    body = b64(json.dumps({"sub": str(uid), "exp": int(time.time())+1209600}).encode())
    raw = head+"."+body
    return raw+"."+b64(hmac.new(KEY, raw.encode(), hashlib.sha256).digest())

def decode(t):
    try:
        h,p,s=t.split("."); raw=h+"."+p
        if not hmac.compare_digest(s,b64(hmac.new(KEY,raw.encode(),hashlib.sha256).digest())): raise ValueError()
        data=json.loads(base64.urlsafe_b64decode(p+"="*(-len(p)%4)))
        if data["exp"] < time.time(): raise ValueError()
        return int(data["sub"])
    except Exception:
        raise HTTPException(401,"Сессия истекла. Войдите снова.")

def password_hash(pw, salt=None):
    salt=salt or secrets.token_bytes(16)
    return salt.hex()+"$"+hashlib.pbkdf2_hmac("sha256",pw.encode(),salt,310000).hex()

def check_password(pw, stored):
    try:
        salt,digest=stored.split("$")
        actual=hashlib.pbkdf2_hmac("sha256",pw.encode(),bytes.fromhex(salt),310000)
        return hmac.compare_digest(actual,bytes.fromhex(digest))
    except Exception: return False

def seed(c, n):
    username=os.getenv(f"USER{n}_USERNAME")
    pw=os.getenv(f"USER{n}_PASSWORD")
    name=os.getenv(f"USER{n}_NAME") or f"Пользователь {n}"
    if not username and not pw: return
    if not username or not pw: raise RuntimeError(f"Задайте USER{n}_USERNAME и USER{n}_PASSWORD в Bothost")
    if len(pw)<10: raise RuntimeError(f"USER{n}_PASSWORD должен быть не короче 10 символов")
    row=c.execute("SELECT id FROM users WHERE username=?",(username,)).fetchone()
    if row:
        c.execute("UPDATE users SET display_name=?,password_hash=? WHERE username=?",(name,password_hash(pw),username))
    else:
        c.execute("INSERT INTO users(username,display_name,password_hash,created_at) VALUES(?,?,?,?)",(username,name,password_hash(pw),now()))

def initialize():
    with connect() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,display_name TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,title TEXT NOT NULL,description TEXT DEFAULT '',url TEXT DEFAULT '',due_date TEXT,status TEXT NOT NULL DEFAULT 'new',assignee_id INTEGER,created_by INTEGER NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,completed_at TEXT,FOREIGN KEY(assignee_id) REFERENCES users(id),FOREIGN KEY(created_by) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL,user_id INTEGER NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL,user_id INTEGER NOT NULL,action TEXT NOT NULL,details TEXT DEFAULT '',created_at TEXT NOT NULL,FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS photos(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL,file_name TEXT NOT NULL,original_name TEXT NOT NULL,kind TEXT NOT NULL,uploaded_by INTEGER NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,FOREIGN KEY(uploaded_by) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS push_subscriptions(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,endpoint TEXT NOT NULL UNIQUE,p256dh TEXT NOT NULL,auth TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
        """)
        seed(c,1); seed(c,2)

initialize()
app=FastAPI(title="Наши дела API",description="Закрытый семейный менеджер заданий",version="1.0.0")
origins=[x.strip() for x in os.getenv("CORS_ORIGINS","https://dev-canvas.github.io").split(",") if x.strip()]
app.add_middleware(CORSMiddleware,allow_origins=origins,allow_credentials=True,allow_methods=["GET","POST","PATCH","DELETE","OPTIONS"],allow_headers=["Authorization","Content-Type"])
bearer=HTTPBearer(auto_error=False)


def vapid_private_key_pem():
    """Возвращает исходный Base64URL VAPID-ключ в формате, ожидаемом pywebpush."""
    return os.getenv("VAPID_PRIVATE_KEY", "").strip() or None

def vapid_key_pair_status():
    """Проверяет формат и соответствие VAPID-ключей, не раскрывая их значения."""
    try:
        private_raw = os.getenv("VAPID_PRIVATE_KEY", "").strip()
        public_raw = os.getenv("VAPID_PUBLIC_KEY", "").strip()
        private_bytes = base64.urlsafe_b64decode(
            private_raw + "=" * ((4 - len(private_raw) % 4) % 4)
        )
        public_bytes = base64.urlsafe_b64decode(
            public_raw + "=" * ((4 - len(public_raw) % 4) % 4)
        )
        if len(private_bytes) != 32:
            return f"invalid_private_length:{len(private_bytes)}"
        if len(public_bytes) != 65:
            return f"invalid_public_length:{len(public_bytes)}"
        from cryptography.hazmat.primitives.asymmetric import ec
        derived_public = ec.derive_private_key(
            int.from_bytes(private_bytes, "big"), ec.SECP256R1()
        ).public_key().public_bytes(
            encoding=__import__("cryptography").hazmat.primitives.serialization.Encoding.X962,
            format=__import__("cryptography").hazmat.primitives.serialization.PublicFormat.UncompressedPoint
        )
        if not hmac.compare_digest(derived_public, public_bytes):
            return "key_pair_mismatch"
        return "valid"
    except Exception as exc:
        return f"validation_error:{type(exc).__name__}"

def push_configured():
    return bool(os.getenv("VAPID_PRIVATE_KEY") and os.getenv("VAPID_PUBLIC_KEY"))

def send_push_to_user(user_id: int, title: str, message: str, task_id: int):
    if not push_configured():
        return
    try:
        from pywebpush import webpush, WebPushException
    except ImportError:
        return

    with connect() as c:
        subscriptions = [dict(row) for row in c.execute(
            "SELECT id,endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?",
            (user_id,)
        ).fetchall()]

    print(f"[PUSH] user_id={user_id}, subscriptions={len(subscriptions)}", flush=True)
    print(f"[PUSH] VAPID key pair check: {vapid_key_pair_status()}", flush=True)
    if not subscriptions:
        return

    payload = json.dumps({
        "title": title,
        "body": message,
        "url": f"/family-tasks/?task={task_id}"
    }, ensure_ascii=False)

    for sub in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub["endpoint"],
                    "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}
                },
                data=payload,
                vapid_private_key=vapid_private_key_pem(),
                vapid_claims={
                    "sub": os.getenv("VAPID_CLAIMS_EMAIL", "mailto:admin@example.com")
                }
            )
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            print(f"[PUSH] WebPush error: status={status}, error={exc}", flush=True)
            if status in (404, 410):
                with connect() as c:
                    c.execute("DELETE FROM push_subscriptions WHERE id=?", (sub["id"],))
        except Exception as exc:
            print(f"[PUSH] Unexpected error: {type(exc).__name__}: {exc}", flush=True)
            continue

def auth(creds: HTTPAuthorizationCredentials=Depends(bearer)):
    if not creds: raise HTTPException(401,"Требуется вход")
    uid=decode(creds.credentials)
    with connect() as c:
        u=c.execute("SELECT id,username,display_name FROM users WHERE id=?",(uid,)).fetchone()
    if not u: raise HTTPException(401,"Пользователь не найден")
    return dict(u)

def get_task(c, tid):
    t=c.execute("SELECT * FROM tasks WHERE id=?",(tid,)).fetchone()
    if not t: raise HTTPException(404,"Задание не найдено")
    d=dict(t)
    d["assignee"]=dict(c.execute("SELECT id,username,display_name FROM users WHERE id=?",(d["assignee_id"],)).fetchone()) if d["assignee_id"] else None
    d["creator"]=dict(c.execute("SELECT id,username,display_name FROM users WHERE id=?",(d["created_by"],)).fetchone())
    d["photos"]=[dict(x) for x in c.execute("SELECT id,original_name,kind,created_at FROM photos WHERE task_id=? ORDER BY id",(tid,))]
    d["comments_count"]=c.execute("SELECT COUNT(*) FROM comments WHERE task_id=?",(tid,)).fetchone()[0]
    return d

class Login(BaseModel):
    username:str=Field(min_length=1,max_length=80)
    password:str=Field(min_length=1,max_length=200)
class TaskIn(BaseModel):
    title:str=Field(min_length=1,max_length=200)
    description:str=Field(default="",max_length=10000)
    url:str=Field(default="",max_length=2000)
    due_date:Optional[str]=None
    assignee_id:Optional[int]=None
    status:str="new"
class TaskPatch(BaseModel):
    title:Optional[str]=Field(default=None,min_length=1,max_length=200)
    description:Optional[str]=Field(default=None,max_length=10000)
    url:Optional[str]=Field(default=None,max_length=2000)
    due_date:Optional[str]=None
    assignee_id:Optional[int]=None
    status:Optional[str]=None
class CommentIn(BaseModel):
    body:str=Field(min_length=1,max_length=5000)

@app.get("/")
def root(): return {"service":"family-tasks-api","status":"ok"}
@app.get("/health")
def health(): return {"status":"healthy","database":"sqlite"}

@app.post("/api/auth/login")
def login(data:Login):
    with connect() as c:
        u=c.execute("SELECT * FROM users WHERE username=?",(data.username,)).fetchone()
        if not u or not check_password(data.password,u["password_hash"]): raise HTTPException(401,"Неверный логин или пароль")
        return {"access_token":token(u["id"]),"token_type":"bearer","user":{"id":u["id"],"username":u["username"],"display_name":u["display_name"]}}
@app.get("/api/auth/me")
def me(u=Depends(auth)): return u
@app.post("/api/auth/logout")
def logout(u=Depends(auth)): return {"status":"ok","message":"Удалите токен на устройстве"}


@app.get("/api/push/public-key")
def push_public_key():
    key = os.getenv("VAPID_PUBLIC_KEY")
    if not key:
        raise HTTPException(503, "Push-уведомления пока не настроены на сервере")
    return {"public_key": key}

@app.post("/api/push/subscribe")
def push_subscribe(data: dict = Body(...), u=Depends(auth)):
    endpoint = data.get("endpoint")
    keys = data.get("keys") or {}
    p256dh = keys.get("p256dh")
    auth_key = keys.get("auth")
    if not all(isinstance(x, str) and x for x in (endpoint, p256dh, auth_key)):
        raise HTTPException(400, "Некорректная push-подписка")
    if len(endpoint) > 4000 or len(p256dh) > 500 or len(auth_key) > 500:
        raise HTTPException(400, "Некорректная push-подписка")
    with connect() as c:
        c.execute(
            """INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth,created_at)
               VALUES(?,?,?,?,?)
               ON CONFLICT(endpoint) DO UPDATE SET
               user_id=excluded.user_id,p256dh=excluded.p256dh,
               auth=excluded.auth,created_at=excluded.created_at""",
            (u["id"], endpoint, p256dh, auth_key, now())
        )
    return {"status": "subscribed"}

@app.post("/api/push/unsubscribe")
def push_unsubscribe(data: dict = Body(...), u=Depends(auth)):
    endpoint = data.get("endpoint")
    if not isinstance(endpoint, str) or not endpoint:
        raise HTTPException(400, "Не указан endpoint подписки")
    with connect() as c:
        c.execute(
            "DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?",
            (endpoint, u["id"])
        )
    return {"status": "unsubscribed"}

@app.get("/api/users")
def users(u=Depends(auth)):
    with connect() as c: return [dict(x) for x in c.execute("SELECT id,username,display_name FROM users ORDER BY id")]

@app.get("/api/tasks")
def tasks(status:Optional[str]=None,assignee_id:Optional[int]=None,q:Optional[str]=None,u=Depends(auth)):
    sql="SELECT * FROM tasks WHERE 1=1"; args=[]
    if status: sql+=" AND status=?"; args.append(status)
    if assignee_id: sql+=" AND assignee_id=?"; args.append(assignee_id)
    if q: sql+=" AND (title LIKE ? OR description LIKE ?)"; args += [f"%{q}%",f"%{q}%"]
    sql+=" ORDER BY CASE status WHEN 'new' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END,due_date IS NULL,due_date,created_at DESC"
    with connect() as c: return [get_task(c,x["id"]) for x in c.execute(sql,args).fetchall()]

@app.post("/api/tasks")
def create_task(data:TaskIn,u=Depends(auth)):
    if data.status not in ("new","in_progress","completed"): raise HTTPException(400,"Недопустимый статус")
    with connect() as c:
        if data.assignee_id and not c.execute("SELECT id FROM users WHERE id=?",(data.assignee_id,)).fetchone(): raise HTTPException(400,"Исполнитель не найден")
        n=now()
        cur=c.execute("INSERT INTO tasks(title,description,url,due_date,status,assignee_id,created_by,created_at,updated_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?,?)",(data.title.strip(),data.description,data.url,data.due_date,data.status,data.assignee_id,u["id"],n,n,n if data.status=="completed" else None))
        tid=cur.lastrowid
        c.execute("INSERT INTO history(task_id,user_id,action,details,created_at) VALUES(?,?,?,?,?)",(tid,u["id"],"created","Задание создано",n))
        created = get_task(c,tid)
    if data.assignee_id:
        send_push_to_user(
            data.assignee_id,
            "Новое задание",
            f"{u['display_name']} назначил(а) вам: {data.title.strip()}",
            tid
        )
    return created
@app.get("/api/tasks/{tid}")
def task(tid:int,u=Depends(auth)):
    with connect() as c: return get_task(c,tid)
@app.patch("/api/tasks/{tid}")
def patch_task(tid:int,data:TaskPatch,u=Depends(auth)):
    changes=data.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] not in ("new","in_progress","completed"): raise HTTPException(400,"Недопустимый статус")
    with connect() as c:
        get_task(c,tid)
        if changes.get("assignee_id") and not c.execute("SELECT id FROM users WHERE id=?",(changes["assignee_id"],)).fetchone(): raise HTTPException(400,"Исполнитель не найден")
        sets=[]; vals=[]
        for k,v in changes.items(): sets.append(k+"=?"); vals.append(v)
        n=now()
        if changes.get("status")=="completed": sets.append("completed_at=?"); vals.append(n)
        elif changes.get("status"): sets.append("completed_at=NULL")
        if sets:
            sets.append("updated_at=?"); vals += [n,tid]
            c.execute("UPDATE tasks SET "+",".join(sets)+" WHERE id=?",vals)
            c.execute("INSERT INTO history(task_id,user_id,action,details,created_at) VALUES(?,?,?,?,?)",(tid,u["id"],"updated",json.dumps(changes,ensure_ascii=False),n))
        return get_task(c,tid)
@app.delete("/api/tasks/{tid}")
def delete_task(tid:int,u=Depends(auth)):
    with connect() as c:
        get_task(c,tid)
        photo_paths = [
            UPLOADS / row["file_name"]
            for row in c.execute(
                "SELECT file_name FROM photos WHERE task_id=?",
                (tid,)
            ).fetchall()
        ]
        c.execute("DELETE FROM tasks WHERE id=?",(tid,))

    # Удаляем сами файлы фотографий после удаления задания из базы.
    for path in photo_paths:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass

    return {"status":"deleted"}

@app.get("/api/tasks/{tid}/comments")
def comments(tid:int,u=Depends(auth)):
    with connect() as c:
        get_task(c,tid)
        return [dict(x) for x in c.execute("SELECT c.id,c.body,c.created_at,u.id user_id,u.display_name FROM comments c JOIN users u ON u.id=c.user_id WHERE c.task_id=? ORDER BY c.id",(tid,))]
@app.post("/api/tasks/{tid}/comments")
def add_comment(tid:int,data:CommentIn,u=Depends(auth)):
    with connect() as c:
        get_task(c,tid); n=now()
        cur=c.execute("INSERT INTO comments(task_id,user_id,body,created_at) VALUES(?,?,?,?)",(tid,u["id"],data.body.strip(),n))
        c.execute("INSERT INTO history(task_id,user_id,action,details,created_at) VALUES(?,?,?,?,?)",(tid,u["id"],"comment","Добавлен комментарий",n))
        return {"id":cur.lastrowid,"body":data.body.strip(),"created_at":n,"user":u}
@app.get("/api/tasks/{tid}/history")
def history(tid:int,u=Depends(auth)):
    with connect() as c:
        get_task(c,tid)
        return [dict(x) for x in c.execute("SELECT h.id,h.action,h.details,h.created_at,u.display_name FROM history h JOIN users u ON u.id=h.user_id WHERE h.task_id=? ORDER BY h.id DESC",(tid,))]

@app.post("/api/tasks/{tid}/photos")
async def upload_photo(tid:int,kind:str="task",photo:UploadFile=File(...),u=Depends(auth)):
    if kind not in ("task","completion"): raise HTTPException(400,"kind должен быть task или completion")
    if not (photo.content_type or "").startswith("image/"): raise HTTPException(400,"Разрешены только изображения")
    content=await photo.read(10*1024*1024+1)
    if len(content)>10*1024*1024: raise HTTPException(413,"Максимальный размер — 10 МБ")
    ext=Path(photo.filename or "").suffix.lower()
    if ext not in (".jpg",".jpeg",".png",".webp",".gif"): ext=".img"
    stored=uuid.uuid4().hex+ext
    with connect() as c:
        get_task(c,tid); (UPLOADS/stored).write_bytes(content); n=now()
        cur=c.execute("INSERT INTO photos(task_id,file_name,original_name,kind,uploaded_by,created_at) VALUES(?,?,?,?,?,?)",(tid,stored,photo.filename or "image",kind,u["id"],n))
        c.execute("INSERT INTO history(task_id,user_id,action,details,created_at) VALUES(?,?,?,?,?)",(tid,u["id"],"photo","Загружено фото",n))
        return {"id":cur.lastrowid,"original_name":photo.filename,"kind":kind,"url":f"/api/photos/{cur.lastrowid}"}
@app.get("/api/photos/{pid}")
def photo(pid:int,u=Depends(auth)):
    with connect() as c:
        row=c.execute("SELECT file_name,original_name FROM photos WHERE id=?",(pid,)).fetchone()
        if not row: raise HTTPException(404,"Фото не найдено")
        path=UPLOADS/row["file_name"]
        if not path.exists(): raise HTTPException(404,"Файл не найден")
        return FileResponse(path,filename=row["original_name"])
@app.delete("/api/photos/{pid}")
def delete_photo(pid:int,u=Depends(auth)):
    with connect() as c:
        row=c.execute("SELECT file_name FROM photos WHERE id=?",(pid,)).fetchone()
        if not row: raise HTTPException(404,"Фото не найдено")
        p=UPLOADS/row["file_name"]
        if p.exists(): p.unlink()
        c.execute("DELETE FROM photos WHERE id=?",(pid,))
    return {"status":"deleted"}

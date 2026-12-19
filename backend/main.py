import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Depends, HTTPException, Header, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import User, LicenseKey
from .security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
    generate_rpd_id,
    generate_license_key,
)

Base.metadata.create_all(bind=engine)

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
STATIC_DIR = BASE_DIR / "static"
RELEASES_DIR = STATIC_DIR / "releases"
RELEASES_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Rapidas Client API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

PLANS = {
    "7d": {"name": "Starter 7 Дней", "days": 7, "price_rub": 149},
    "30d": {"name": "Pro 30 Дней", "days": 30, "price_rub": 349},
    "90d": {"name": "Legend 90 Дней", "days": 90, "price_rub": 790},
}


# --- Pydantic схемы ---
class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=24, pattern=r"^[a-zA-Z0-9_]+$")
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=64)


class LoginRequest(BaseModel):
    login: str = Field(..., min_length=3, max_length=120)
    password: str = Field(..., min_length=6, max_length=64)


class BuyRequest(BaseModel):
    plan_id: str
    payment_method: str = "demo_instant"  # Задел под yookassa / cryptobot / freekassa


class VerifyKeyRequest(BaseModel):
    key: str = Field(..., min_length=10, max_length=40)
    hwid: Optional[str] = Field(default=None, max_length=128)


# --- Вспомогательные функции ---
def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db)
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Требуется авторизация")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Недействительный или истёкший токен")
    user = db.query(User).filter(User.id == int(payload["sub"])).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Пользователь не найден")
    return user


def get_active_key(user: User) -> Optional[LicenseKey]:
    now = datetime.now(timezone.utc)
    valid_keys = [
        k for k in user.keys
        if k.is_active and ensure_utc(k.expires_at) > now
    ]
    if not valid_keys:
        return None
    valid_keys.sort(key=lambda k: ensure_utc(k.expires_at), reverse=True)
    return valid_keys[0]
@app.get("/", response_class=HTMLResponse)
def serve_index():
    index_file = FRONTEND_DIR / "index.html"
    if not index_file.exists():
        return HTMLResponse("<h1>Rapidas Backend Ready</h1><p>Создайте frontend/index.html</p>")
    return HTMLResponse(index_file.read_text(encoding="utf-8"))


@app.get("/dashboard", response_class=HTMLResponse)
@app.get("/dashboard.html", response_class=HTMLResponse)
def serve_dashboard():
    dash_file = FRONTEND_DIR / "dashboard.html"
    if not dash_file.exists():
        return HTMLResponse("<h1>Dashboard</h1><p>Создайте frontend/dashboard.html</p>")
    return HTMLResponse(dash_file.read_text(encoding="utf-8"))


@app.post("/api/auth/register")
def register_user(req: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.username.ilike(req.username)).first():
        raise HTTPException(status_code=400, detail="Этот никнейм уже занят")
    if db.query(User).filter(User.email.ilike(req.email)).first():
        raise HTTPException(status_code=400, detail="Эта почта уже зарегистрирована")

    rpd_id = generate_rpd_id()
    while db.query(User).filter(User.rpd_id == rpd_id).first():
        rpd_id = generate_rpd_id()

    user = User(
        username=req.username.strip(),
        email=req.email.strip().lower(),
        hashed_password=hash_password(req.password),
        rpd_id=rpd_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "rpd_id": user.rpd_id,
        }
    }


@app.post("/api/auth/login")
def login_user(req: LoginRequest, db: Session = Depends(get_db)):
    login_val = req.login.strip()
    user = db.query(User).filter(
        (User.username.ilike(login_val)) | (User.email.ilike(login_val))
    ).first()

    if not user or not verify_password(req.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Неверный логин/почта или пароль")

    token = create_access_token(user.id, user.username)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "rpd_id": user.rpd_id,
        }
    }


@app.get("/api/user/me")
def get_me(user: User = Depends(get_current_user)):
    active_key = get_active_key(user)
    now = datetime.now(timezone.utc)

    sub_data = {
        "active": False,
        "plan_name": None,
        "key_string": None,
        "expires_at": None,
        "seconds_left": 0,
        "days_left": 0,
        "hwid_bound": False,
    }

    if active_key:
        exp = ensure_utc(active_key.expires_at)
        sec_left = max(0, int((exp - now).total_seconds()))
        sub_data = {
            "active": True,
            "plan_name": active_key.plan_name,
            "key_string": active_key.key_string,
            "expires_at": exp.isoformat(),
            "seconds_left": sec_left,
            "days_left": max(1, math.ceil(sec_left / 86400)),
            "hwid_bound": bool(active_key.hwid),
        }

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "rpd_id": user.rpd_id,
        "created_at": ensure_utc(user.created_at).isoformat(),
        "subscription": sub_data,
        "plans": PLANS,
    }


@app.post("/api/shop/buy")
def buy_subscription(
    req: BuyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    plan = PLANS.get(req.plan_id)
    if not plan:
        raise HTTPException(status_code=400, detail="Выбран несуществующий тариф")

    # Задел под интеграцию ЮKassa / CryptoBot / FreeKassa:
    # if req.payment_method != "demo_instant": return {"payment_url": create_invoice(...)}

    now = datetime.now(timezone.utc)
    existing = get_active_key(user)

    if existing:
        # Продлеваем текущий активный ключ и сохраняем его строку
        base_time = max(now, ensure_utc(existing.expires_at))
        existing.expires_at = base_time + timedelta(days=plan["days"])
        existing.plan_name = plan["name"]
        db.commit()
        db.refresh(existing)
        target_key = existing
    else:
        key_str = generate_license_key()
        while db.query(LicenseKey).filter(LicenseKey.key_string == key_str).first():
            key_str = generate_license_key()

        target_key = LicenseKey(
            key_string=key_str,
            user_id=user.id,
            plan_name=plan["name"],
            expires_at=now + timedelta(days=plan["days"]),
            is_active=True,
        )
        db.add(target_key)
        db.commit()
        db.refresh(target_key)

    return {
        "success": True,
        "message": f"Тариф «{plan['name']}» успешно активирован!",
        "key_string": target_key.key_string,
        "expires_at": ensure_utc(target_key.expires_at).isoformat(),
    }
@app.post("/api/user/regenerate-key")
def regenerate_key(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    existing = get_active_key(user)
    if not existing:
        raise HTTPException(status_code=400, detail="Нет активной подписки для перевыпуска ключа")

    new_key = generate_license_key()
    while db.query(LicenseKey).filter(LicenseKey.key_string == new_key).first():
        new_key = generate_license_key()

    existing.key_string = new_key
    existing.hwid = None  # Сбрасываем старый HWID, чтобы войти с новым ключом
    db.commit()
    db.refresh(existing)

    return {
        "success": True,
        "message": "Ключ доступа перевыпущен! Старый ключ больше недействителен.",
        "key_string": existing.key_string,
        "expires_at": ensure_utc(existing.expires_at).isoformat(),
    }


@app.post("/api/launcher/verify")
def verify_launcher_key(req: VerifyKeyRequest, db: Session = Depends(get_db)):
    clean_key = req.key.strip().upper()
    lic = db.query(LicenseKey).filter(LicenseKey.key_string == clean_key).first()

    if not lic:
        return {"valid": False, "reason": "Ключ не найден"}

    if not lic.is_active:
        return {"valid": False, "reason": "Ключ заблокирован администратором"}

    now = datetime.now(timezone.utc)
    exp = ensure_utc(lic.expires_at)
    if exp <= now:
        return {"valid": False, "reason": "Срок подписки истёк"}

    incoming_hwid = (req.hwid or "").strip()
    if incoming_hwid:
        if not lic.hwid:
            lic.hwid = incoming_hwid
            db.commit()
        elif lic.hwid != incoming_hwid:
            return {"valid": False, "reason": "Ключ привязан к другому ПК"}

    sec_left = int((exp - now).total_seconds())
    days_left = max(1, math.ceil(sec_left / 86400))

    return {
        "valid": True,
        "username": lic.owner.username,
        "rpd_id": lic.owner.rpd_id,
        "plan_name": lic.plan_name,
        "expires_at": exp.isoformat(),
        "days_left": days_left,
    }


@app.get("/api/download/launcher")
def download_launcher():
    jar_path = RELEASES_DIR / "RapidasLauncher.jar"
    if not jar_path.exists():
        # Если файл ещё не скопирован в static/releases, пробуем взять напрямую из C:\RapidasClient
        fallback = Path("C:/RapidasClient/RapidasLauncher.jar")
        if fallback.exists():
            jar_path = fallback
        else:
            raise HTTPException(
                status_code=404,
                detail="Файл RapidasLauncher.jar пока не загружен на сервер"
            )
    return FileResponse(
        path=str(jar_path),
        filename="RapidasLauncher.jar",
        media_type="application/java-archive"
    )

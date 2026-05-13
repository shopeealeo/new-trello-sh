"""
New Trello - FastAPI Backend (Phase 2)
Kanban with workspaces, roles, custom labels, members, comments, attachments,
list reorder, card move, board background, list colors, automations, activity log.
AI Summary via Gemini 3 Flash.
"""
import os
import re
import uuid
import asyncio
import base64
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Any, Dict

import httpx
from dotenv import load_dotenv
from fastapi import (
    FastAPI, HTTPException, Request, Response, Depends, Cookie, Header,
    APIRouter, UploadFile, File, Form, BackgroundTasks,
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorClient

from emergentintegrations.llm.chat import LlmChat, UserMessage

load_dotenv()

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME")
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")
IMGBB_API_KEY = os.environ.get("IMGBB_API_KEY")
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID")

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="New Trello API")
api = APIRouter(prefix="/api")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================================
# MODELS
# ============================================================================

ROLE_MASTER = "master"
ROLE_SPV = "spv"
ROLE_MEMBER = "member"
ROLE_VIEWER = "viewer"
ROLES_ORDER = {ROLE_VIEWER: 0, ROLE_MEMBER: 1, ROLE_SPV: 2, ROLE_MASTER: 3}


def now_utc():
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: datetime


class WorkspaceCreate(BaseModel):
    name: str


class BoardCreate(BaseModel):
    title: str
    description: Optional[str] = ""
    cover: str = "blue"
    workspace_id: str


class BoardUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    cover: Optional[str] = None
    background_type: Optional[str] = None  # color | gradient | image | null
    background_value: Optional[str] = None


class ListCreate(BaseModel):
    title: str


class ListUpdate(BaseModel):
    title: Optional[str] = None
    color: Optional[str] = None
    position: Optional[float] = None


class CardCreate(BaseModel):
    title: str
    list_id: str
    on_behalf_of: Optional[str] = None  # user_id for "create on behalf"


class CardUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None  # HTML from TipTap
    due_date: Optional[str] = None
    cover_attachment_id: Optional[str] = None


class CardMove(BaseModel):
    card_id: str
    target_list_id: str
    new_position: int
    target_board_id: Optional[str] = None  # for cross-board moves


class LabelCreate(BaseModel):
    name: str
    color: str  # hex


class LabelUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None


class ToggleLabel(BaseModel):
    label_id: str


class AssignUser(BaseModel):
    user_id: str


class CommentCreate(BaseModel):
    body: str  # HTML


class CommentUpdate(BaseModel):
    body: str


class ListReorder(BaseModel):
    list_id: str
    new_position: float


class WorkspaceInvite(BaseModel):
    email: str


class BoardInvite(BaseModel):
    email: str
    role: str  # spv | member | viewer


class MemberRoleUpdate(BaseModel):
    role: str


class AutomationCreate(BaseModel):
    name: str
    enabled: bool = True
    trigger_type: str  # card.moved_to_list | card.created_in_list | label.added_to_card | comment.created
    trigger_config: Dict[str, Any] = {}
    action_type: str  # move_card_to_list | add_label | archive_card | move_card_to_board
    action_config: Dict[str, Any] = {}


class SignupRequest(BaseModel):
    email: str


class SignupVerify(BaseModel):
    email: str
    otp: str


# ============================================================================
# TELEGRAM
# ============================================================================

async def send_telegram(text: str):
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as hc:
            await hc.post(
                f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage",
                json={"chat_id": TELEGRAM_CHAT_ID, "text": text, "parse_mode": "HTML"},
            )
    except Exception:
        pass


# ============================================================================
# AUTH HELPERS
# ============================================================================

async def get_current_user(
    request: Request,
    session_token: Optional[str] = Cookie(None),
    authorization: Optional[str] = Header(None),
) -> User:
    token = session_token
    if not token and authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now_utc():
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)


# ============================================================================
# PERMISSION HELPERS
# ============================================================================

async def get_board_role(user_id: str, board_id: str) -> Optional[str]:
    """Returns user's effective role for a board (board-level OR workspace-level).
    None if no access."""
    board = await db.boards.find_one({"board_id": board_id}, {"_id": 0})
    if not board:
        return None
    # Board owner = MASTER for that board
    if board.get("created_by") == user_id:
        return ROLE_MASTER
    # Check direct board membership
    bm = await db.board_members.find_one(
        {"board_id": board_id, "user_id": user_id}, {"_id": 0}
    )
    if bm:
        return bm["role"]
    # Check workspace membership
    workspace_id = board.get("workspace_id")
    if workspace_id:
        wm = await db.workspace_members.find_one(
            {"workspace_id": workspace_id, "user_id": user_id}, {"_id": 0}
        )
        if wm:
            return wm["role"]
        ws = await db.workspaces.find_one({"workspace_id": workspace_id}, {"_id": 0})
        if ws and ws.get("owner_id") == user_id:
            return ROLE_MASTER
    return None


async def require_board_role(user_id: str, board_id: str, min_role: str) -> str:
    role = await get_board_role(user_id, board_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Board not found")
    if ROLES_ORDER[role] < ROLES_ORDER[min_role]:
        raise HTTPException(status_code=403, detail=f"Akses ditolak (perlu {min_role}+)")
    return role


async def get_card_with_board(card_id: str):
    card = await db.cards.find_one({"card_id": card_id}, {"_id": 0})
    if not card:
        raise HTTPException(status_code=404, detail="Kartu tidak ditemukan")
    return card


# ============================================================================
# ACTIVITY LOG
# ============================================================================

async def log_activity(
    board_id: str,
    actor_id: str,
    action: str,
    entity_type: str = "card",
    entity_id: str = "",
    summary: str = "",
    meta: Optional[Dict[str, Any]] = None,
):
    await db.activity_logs.insert_one({
        "log_id": new_id("log"),
        "board_id": board_id,
        "actor_id": actor_id,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "summary": summary,
        "meta": meta or {},
        "created_at": now_utc(),
    })


# ============================================================================
# AUTH ENDPOINTS
# ============================================================================

# ============================================================================
# SIGNUP / OTP (Master account creation)
# ============================================================================

import random


def gen_otp() -> str:
    return f"{random.randint(0, 999999):06d}"


@api.post("/auth/signup-request")
async def signup_request(payload: SignupRequest):
    email = payload.email.lower().strip()
    if not email.endswith("@gmail.com"):
        raise HTTPException(status_code=400, detail="Wajib email @gmail.com")
    # Already a master?
    existing = await db.master_approvals.find_one({"email": email, "status": "approved"}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Email sudah disetujui. Silakan langsung login dengan Google.")
    otp = gen_otp()
    # invalidate older pending
    await db.master_approvals.update_many(
        {"email": email, "status": "pending"}, {"$set": {"status": "expired"}}
    )
    await db.master_approvals.insert_one({
        "approval_id": new_id("ap"),
        "email": email,
        "otp": otp,
        "status": "pending",
        "created_at": now_utc(),
        "expires_at": now_utc() + timedelta(minutes=30),
    })
    msg = (
        f"<b>🆕 PENDAFTARAN MASTER BARU</b>\n\n"
        f"Email: <code>{email}</code>\n"
        f"Kode OTP: <code>{otp}</code>\n"
        f"Berlaku 30 menit.\n\n"
        f"Bagikan kode ini ke calon master untuk aktivasi akunnya."
    )
    await send_telegram(msg)
    return {"status": "sent", "message": "Kode OTP dikirim ke admin via Telegram. Mohon hubungi admin untuk mendapatkan kode."}


@api.post("/auth/signup-verify")
async def signup_verify(payload: SignupVerify):
    email = payload.email.lower().strip()
    approval = await db.master_approvals.find_one(
        {"email": email, "otp": payload.otp.strip(), "status": "pending"}, {"_id": 0}
    )
    if not approval:
        raise HTTPException(status_code=400, detail="Kode OTP tidak valid")
    expires_at = approval["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now_utc():
        raise HTTPException(status_code=400, detail="Kode OTP kedaluwarsa")
    await db.master_approvals.update_one(
        {"approval_id": approval["approval_id"]},
        {"$set": {"status": "approved", "approved_at": now_utc()}},
    )
    await send_telegram(f"✅ <b>OTP DIKONFIRMASI</b>\nEmail <code>{email}</code> sekarang dapat login sebagai MASTER.")
    return {"status": "approved", "message": "Email disetujui. Silakan login dengan Google."}


async def is_master_allowed(email: str) -> bool:
    """User can login as MASTER if they have approved signup OR have been invited."""
    if await db.master_approvals.find_one({"email": email, "status": "approved"}):
        return True
    return False


async def has_pending_invite(email: str) -> bool:
    if await db.workspace_invites.find_one({"email": email, "status": "pending"}):
        return True
    if await db.board_invites.find_one({"email": email, "status": "pending"}):
        return True
    return False


@api.get("/my/accessible-lists")
async def my_accessible_lists(user: User = Depends(get_current_user)):
    """Returns all lists across all boards user has access to (for cross-board card move)."""
    ws_memberships = await db.workspace_members.find({"user_id": user.user_id}, {"_id": 0}).to_list(200)
    ws_ids = [m["workspace_id"] for m in ws_memberships]
    board_memberships = await db.board_members.find({"user_id": user.user_id}, {"_id": 0}).to_list(500)
    direct_board_ids = [m["board_id"] for m in board_memberships]
    boards = await db.boards.find(
        {"$or": [{"workspace_id": {"$in": ws_ids}}, {"board_id": {"$in": direct_board_ids}}]},
        {"_id": 0},
    ).to_list(500)
    board_ids = [b["board_id"] for b in boards]
    lists = await db.lists.find({"board_id": {"$in": board_ids}}, {"_id": 0}).sort("position", 1).to_list(2000)
    board_map = {b["board_id"]: b for b in boards}
    result = []
    for b in boards:
        result.append({
            "board_id": b["board_id"],
            "board_title": b["title"],
            "lists": [{"list_id": l["list_id"], "title": l["title"]} for l in lists if l["board_id"] == b["board_id"]],
        })
    return result


@api.post("/auth/session")
async def create_session(request: Request, response: Response):
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")

    async with httpx.AsyncClient(timeout=10) as hc:
        r = await hc.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id},
        )
        if r.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session_id")
        data = r.json()

    email = data["email"]
    name = data["name"]
    picture = data.get("picture", "")
    session_token = data["session_token"]

    # Gate: only allow login if email is approved as master OR has pending invite OR is already a user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if not existing:
        master_ok = await is_master_allowed(email)
        invited = await has_pending_invite(email)
        if not master_ok and not invited:
            raise HTTPException(status_code=403, detail="Email tidak terdaftar. Mohon mendaftar sebagai master melalui halaman Daftar, atau minta undangan dari admin.")
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one({"user_id": user_id}, {"$set": {"name": name, "picture": picture}})
        is_new = False
    else:
        user_id = new_id("user")
        is_master = await is_master_allowed(email)
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "is_master": is_master,
            "created_at": now_utc(),
        })
        is_new = True
        await send_telegram(
            f"👤 <b>USER BARU LOGIN</b>\n"
            f"Email: <code>{email}</code>\n"
            f"Nama: {name}\n"
            f"Tipe: {'MASTER' if is_master else 'INVITED'}"
        )

    # auto-create default workspace + accept pending invites (only for masters)
    if is_new and await is_master_allowed(email):
        ws_id = new_id("ws")
        await db.workspaces.insert_one({
            "workspace_id": ws_id,
            "owner_id": user_id,
            "name": f"Ruang Kerja {name.split(' ')[0]}",
            "created_at": now_utc(),
        })
        await db.workspace_members.insert_one({
            "workspace_id": ws_id,
            "user_id": user_id,
            "role": ROLE_MASTER,
            "joined_at": now_utc(),
        })

    # Accept pending workspace invites for this email
    pending_ws = await db.workspace_invites.find({"email": email, "status": "pending"}, {"_id": 0}).to_list(100)
    for inv in pending_ws:
        exists = await db.workspace_members.find_one({"workspace_id": inv["workspace_id"], "user_id": user_id})
        if not exists:
            await db.workspace_members.insert_one({
                "workspace_id": inv["workspace_id"],
                "user_id": user_id,
                "role": inv["role"],
                "joined_at": now_utc(),
            })
        await db.workspace_invites.update_one(
            {"invite_id": inv["invite_id"]},
            {"$set": {"status": "accepted", "accepted_at": now_utc(), "accepted_by": user_id}},
        )

    # Accept pending board invites
    pending_b = await db.board_invites.find({"email": email, "status": "pending"}, {"_id": 0}).to_list(100)
    for inv in pending_b:
        exists = await db.board_members.find_one({"board_id": inv["board_id"], "user_id": user_id})
        if not exists:
            await db.board_members.insert_one({
                "board_id": inv["board_id"],
                "user_id": user_id,
                "role": inv["role"],
                "joined_at": now_utc(),
            })
        await db.board_invites.update_one(
            {"invite_id": inv["invite_id"]},
            {"$set": {"status": "accepted", "accepted_at": now_utc(), "accepted_by": user_id}},
        )

    expires_at = now_utc() + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": now_utc(),
    })

    response.set_cookie(
        key="session_token",
        value=session_token,
        max_age=7 * 24 * 60 * 60,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )

    user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    # Also return session_token for Bearer fallback (ingress overrides CORS, breaking cookies)
    return {"user": user_doc, "session_token": session_token}


@api.get("/auth/me")
async def me(user: User = Depends(get_current_user)):
    return user


@api.post("/auth/logout")
async def logout(response: Response, session_token: Optional[str] = Cookie(None)):
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ============================================================================
# USERS (search by email for invites)
# ============================================================================

@api.get("/users/search")
async def search_users(q: str, user: User = Depends(get_current_user)):
    if not q or len(q) < 2:
        return []
    docs = await db.users.find(
        {"$or": [{"email": {"$regex": q, "$options": "i"}}, {"name": {"$regex": q, "$options": "i"}}]},
        {"_id": 0, "user_id": 1, "email": 1, "name": 1, "picture": 1},
    ).limit(10).to_list(10)
    return docs


# ============================================================================
# WORKSPACES
# ============================================================================

@api.get("/workspaces")
async def list_workspaces(user: User = Depends(get_current_user)):
    memberships = await db.workspace_members.find({"user_id": user.user_id}, {"_id": 0}).to_list(200)
    ws_ids = [m["workspace_id"] for m in memberships]
    workspaces = await db.workspaces.find({"workspace_id": {"$in": ws_ids}}, {"_id": 0}).to_list(200)
    role_map = {m["workspace_id"]: m["role"] for m in memberships}
    for w in workspaces:
        w["my_role"] = role_map.get(w["workspace_id"], ROLE_VIEWER)
    return workspaces


@api.post("/workspaces")
async def create_workspace(payload: WorkspaceCreate, user: User = Depends(get_current_user)):
    if not await is_master_allowed(user.email):
        raise HTTPException(status_code=403, detail="Hanya akun MASTER yang dapat membuat workspace. Daftar sebagai master terlebih dahulu.")
    ws_id = new_id("ws")
    doc = {
        "workspace_id": ws_id,
        "owner_id": user.user_id,
        "name": payload.name,
        "created_at": now_utc(),
    }
    await db.workspaces.insert_one(doc)
    await db.workspace_members.insert_one({
        "workspace_id": ws_id,
        "user_id": user.user_id,
        "role": ROLE_MASTER,
        "joined_at": now_utc(),
    })
    doc.pop("_id", None)
    doc["my_role"] = ROLE_MASTER
    await send_telegram(
        f"🏢 <b>WORKSPACE BARU</b>\nNama: <b>{payload.name}</b>\nPemilik: {user.name} (<code>{user.email}</code>)"
    )
    return doc


@api.get("/workspaces/{workspace_id}/members")
async def list_workspace_members(workspace_id: str, user: User = Depends(get_current_user)):
    me_m = await db.workspace_members.find_one({"workspace_id": workspace_id, "user_id": user.user_id}, {"_id": 0})
    if not me_m:
        raise HTTPException(status_code=403, detail="Bukan anggota workspace")
    members = await db.workspace_members.find({"workspace_id": workspace_id}, {"_id": 0}).to_list(200)
    user_ids = [m["user_id"] for m in members]
    users = await db.users.find({"user_id": {"$in": user_ids}}, {"_id": 0}).to_list(200)
    umap = {u["user_id"]: u for u in users}
    invites = await db.workspace_invites.find(
        {"workspace_id": workspace_id, "status": "pending"}, {"_id": 0}
    ).to_list(100)
    return {
        "members": [{**m, "user": umap.get(m["user_id"])} for m in members],
        "pending_invites": invites,
    }


@api.post("/workspaces/{workspace_id}/invite")
async def invite_workspace_member(workspace_id: str, payload: WorkspaceInvite, user: User = Depends(get_current_user)):
    me_m = await db.workspace_members.find_one({"workspace_id": workspace_id, "user_id": user.user_id}, {"_id": 0})
    if not me_m or me_m["role"] != ROLE_MASTER:
        raise HTTPException(status_code=403, detail="Hanya MASTER yang bisa undang ke workspace")
    email = payload.email.lower().strip()
    existing_user = await db.users.find_one({"email": email}, {"_id": 0})
    if existing_user:
        # auto-add
        existing_member = await db.workspace_members.find_one({"workspace_id": workspace_id, "user_id": existing_user["user_id"]})
        if existing_member:
            return {"status": "already_member"}
        await db.workspace_members.insert_one({
            "workspace_id": workspace_id,
            "user_id": existing_user["user_id"],
            "role": ROLE_MEMBER,
            "joined_at": now_utc(),
        })
        return {"status": "added", "user": existing_user}
    # else create pending invite
    invite_id = new_id("winv")
    await db.workspace_invites.insert_one({
        "invite_id": invite_id,
        "workspace_id": workspace_id,
        "email": email,
        "role": ROLE_MEMBER,
        "invited_by": user.user_id,
        "status": "pending",
        "created_at": now_utc(),
    })
    return {"status": "pending"}


@api.delete("/workspaces/{workspace_id}/members/{member_user_id}")
async def remove_workspace_member(workspace_id: str, member_user_id: str, user: User = Depends(get_current_user)):
    me_m = await db.workspace_members.find_one({"workspace_id": workspace_id, "user_id": user.user_id}, {"_id": 0})
    if not me_m or me_m["role"] != ROLE_MASTER:
        raise HTTPException(status_code=403, detail="Hanya MASTER bisa hapus anggota")
    if member_user_id == user.user_id:
        raise HTTPException(status_code=400, detail="Tidak bisa hapus diri sendiri")
    await db.workspace_members.delete_one({"workspace_id": workspace_id, "user_id": member_user_id})
    return {"ok": True}


# ============================================================================
# BOARDS
# ============================================================================

@api.get("/boards")
async def list_boards(user: User = Depends(get_current_user)):
    # Boards = all boards where user has workspace membership OR direct board membership
    ws_memberships = await db.workspace_members.find({"user_id": user.user_id}, {"_id": 0}).to_list(200)
    ws_ids = [m["workspace_id"] for m in ws_memberships]

    board_memberships = await db.board_members.find({"user_id": user.user_id}, {"_id": 0}).to_list(500)
    direct_board_ids = [m["board_id"] for m in board_memberships]

    docs = await db.boards.find(
        {"$or": [
            {"workspace_id": {"$in": ws_ids}},
            {"board_id": {"$in": direct_board_ids}},
        ]},
        {"_id": 0},
    ).sort("updated_at", -1).to_list(500)
    return docs


@api.post("/boards")
async def create_board(payload: BoardCreate, user: User = Depends(get_current_user)):
    # Verify workspace member
    me_m = await db.workspace_members.find_one({"workspace_id": payload.workspace_id, "user_id": user.user_id}, {"_id": 0})
    if not me_m:
        raise HTTPException(status_code=403, detail="Bukan anggota workspace ini")

    now = now_utc()
    board = {
        "board_id": new_id("board"),
        "user_id": user.user_id,  # legacy
        "workspace_id": payload.workspace_id,
        "created_by": user.user_id,
        "title": payload.title,
        "description": payload.description or "",
        "cover": payload.cover,
        "background_type": None,
        "background_value": None,
        "created_at": now,
        "updated_at": now,
    }
    await db.boards.insert_one(board)
    # send notification
    ws = await db.workspaces.find_one({"workspace_id": payload.workspace_id}, {"_id": 0})
    await send_telegram(
        f"📋 <b>PAPAN BARU</b>\n"
        f"Judul: <b>{payload.title}</b>\n"
        f"Workspace: {ws.get('name') if ws else '-'}\n"
        f"Dibuat oleh: {user.name} (<code>{user.email}</code>)"
    )
    # default lists with float positions
    default_lists = [("TO DO", 1024.0), ("DIKERJAKAN", 2048.0), ("SELESAI", 3072.0)]
    for title, pos in default_lists:
        await db.lists.insert_one({
            "list_id": new_id("list"),
            "board_id": board["board_id"],
            "title": title,
            "color": None,
            "position": pos,
            "created_at": now,
        })
    # default labels
    default_labels = [
        ("Urgent", "#FF2A2A"),
        ("Feature", "#002FA7"),
        ("Bug", "#FFD700"),
        ("Design", "#FF6BEB"),
    ]
    for name, color in default_labels:
        await db.labels.insert_one({
            "label_id": new_id("lbl"),
            "board_id": board["board_id"],
            "name": name,
            "color": color,
            "created_at": now,
        })
    board.pop("_id", None)
    return board


@api.get("/boards/{board_id}")
async def get_board(board_id: str, user: User = Depends(get_current_user)):
    role = await get_board_role(user.user_id, board_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Papan tidak ditemukan")
    board = await db.boards.find_one({"board_id": board_id}, {"_id": 0})
    lists = await db.lists.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(500)
    cards = await db.cards.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(5000)
    labels = await db.labels.find({"board_id": board_id}, {"_id": 0}).to_list(200)
    # enrich cards with labels, members, attachments preview
    card_ids = [c["card_id"] for c in cards]
    card_labels = await db.card_labels.find({"card_id": {"$in": card_ids}}, {"_id": 0}).to_list(5000)
    card_members = await db.card_members.find({"card_id": {"$in": card_ids}}, {"_id": 0}).to_list(5000)
    attachments = await db.attachments.find({"card_id": {"$in": card_ids}}, {"_id": 0}).to_list(5000)
    # group
    cl_map = {}
    for cl in card_labels:
        cl_map.setdefault(cl["card_id"], []).append(cl["label_id"])
    cm_map = {}
    for cm in card_members:
        cm_map.setdefault(cm["card_id"], []).append(cm["user_id"])
    att_map = {}
    for a in attachments:
        att_map.setdefault(a["card_id"], []).append(a)
    # all member user_ids -> users
    all_user_ids = list({u for ids in cm_map.values() for u in ids})
    all_users = await db.users.find({"user_id": {"$in": all_user_ids}}, {"_id": 0}).to_list(500)
    user_map = {u["user_id"]: u for u in all_users}

    for c in cards:
        c["label_ids"] = cl_map.get(c["card_id"], [])
        c["member_ids"] = cm_map.get(c["card_id"], [])
        c["members"] = [user_map[uid] for uid in c["member_ids"] if uid in user_map]
        atts = sorted(att_map.get(c["card_id"], []), key=lambda x: x.get("created_at") or datetime.min)
        c["attachments"] = atts
        # auto-cover from first attachment if not set
        if not c.get("cover_attachment_id") and atts:
            c["cover_url"] = atts[0].get("url")
            c["cover_attachment_id"] = atts[0].get("attachment_id")
        elif c.get("cover_attachment_id"):
            for a in atts:
                if a.get("attachment_id") == c["cover_attachment_id"]:
                    c["cover_url"] = a.get("url")
                    break

    # board members
    bm = await db.board_members.find({"board_id": board_id}, {"_id": 0}).to_list(200)
    bm_user_ids = [m["user_id"] for m in bm] + [board.get("created_by")]
    bm_users = await db.users.find({"user_id": {"$in": bm_user_ids}}, {"_id": 0}).to_list(200)
    bm_user_map = {u["user_id"]: u for u in bm_users}
    members = []
    if board.get("created_by") in bm_user_map:
        members.append({"user_id": board["created_by"], "role": ROLE_MASTER, "user": bm_user_map[board["created_by"]]})
    for m in bm:
        if m["user_id"] != board.get("created_by"):
            members.append({**m, "user": bm_user_map.get(m["user_id"])})

    return {
        "board": board,
        "lists": lists,
        "cards": cards,
        "labels": labels,
        "members": members,
        "my_role": role,
    }


@api.patch("/boards/{board_id}")
async def update_board(board_id: str, payload: BoardUpdate, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_SPV)
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    update["updated_at"] = now_utc()
    await db.boards.update_one({"board_id": board_id}, {"$set": update})
    await log_activity(board_id, user.user_id, "board.updated", "board", board_id, "Memperbarui papan")
    return await db.boards.find_one({"board_id": board_id}, {"_id": 0})


@api.delete("/boards/{board_id}")
async def delete_board(board_id: str, user: User = Depends(get_current_user)):
    role = await require_board_role(user.user_id, board_id, ROLE_MASTER)
    # cascade
    card_ids = [c["card_id"] for c in await db.cards.find({"board_id": board_id}, {"_id": 0, "card_id": 1}).to_list(5000)]
    await db.attachments.delete_many({"board_id": board_id})
    await db.card_labels.delete_many({"card_id": {"$in": card_ids}})
    await db.card_members.delete_many({"card_id": {"$in": card_ids}})
    await db.comments.delete_many({"board_id": board_id})
    await db.cards.delete_many({"board_id": board_id})
    await db.lists.delete_many({"board_id": board_id})
    await db.labels.delete_many({"board_id": board_id})
    await db.board_members.delete_many({"board_id": board_id})
    await db.board_invites.delete_many({"board_id": board_id})
    await db.automations.delete_many({"board_id": board_id})
    await db.activity_logs.delete_many({"board_id": board_id})
    await db.boards.delete_one({"board_id": board_id})
    return {"ok": True}


# ============================================================================
# BOARD MEMBERS
# ============================================================================

@api.post("/boards/{board_id}/invite")
async def invite_to_board(board_id: str, payload: BoardInvite, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_SPV)
    if payload.role not in (ROLE_SPV, ROLE_MEMBER, ROLE_VIEWER):
        raise HTTPException(status_code=400, detail="Role tidak valid")
    email = payload.email.lower().strip()
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        # already board member?
        if await db.board_members.find_one({"board_id": board_id, "user_id": existing["user_id"]}):
            return {"status": "already_member"}
        await db.board_members.insert_one({
            "board_id": board_id,
            "user_id": existing["user_id"],
            "role": payload.role,
            "joined_at": now_utc(),
        })
        await log_activity(board_id, user.user_id, "member.added", "user", existing["user_id"],
                            f"Menambahkan {existing['name']} sebagai {payload.role}")
        return {"status": "added", "user": existing}
    inv_id = new_id("binv")
    await db.board_invites.insert_one({
        "invite_id": inv_id,
        "board_id": board_id,
        "email": email,
        "role": payload.role,
        "invited_by": user.user_id,
        "status": "pending",
        "created_at": now_utc(),
    })
    return {"status": "pending"}


@api.patch("/boards/{board_id}/members/{member_user_id}")
async def update_board_member_role(board_id: str, member_user_id: str, payload: MemberRoleUpdate, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_MASTER)
    if payload.role not in (ROLE_SPV, ROLE_MEMBER, ROLE_VIEWER):
        raise HTTPException(status_code=400, detail="Role tidak valid")
    await db.board_members.update_one(
        {"board_id": board_id, "user_id": member_user_id},
        {"$set": {"role": payload.role}},
    )
    return {"ok": True}


@api.delete("/boards/{board_id}/members/{member_user_id}")
async def remove_board_member(board_id: str, member_user_id: str, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_SPV)
    await db.board_members.delete_one({"board_id": board_id, "user_id": member_user_id})
    return {"ok": True}


# ============================================================================
# LABELS (per board)
# ============================================================================

@api.get("/boards/{board_id}/labels")
async def list_labels(board_id: str, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_VIEWER)
    return await db.labels.find({"board_id": board_id}, {"_id": 0}).to_list(200)


@api.post("/boards/{board_id}/labels")
async def create_label(board_id: str, payload: LabelCreate, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_MEMBER)
    lbl = {
        "label_id": new_id("lbl"),
        "board_id": board_id,
        "name": payload.name,
        "color": payload.color,
        "created_at": now_utc(),
    }
    await db.labels.insert_one(lbl)
    lbl.pop("_id", None)
    return lbl


@api.patch("/labels/{label_id}")
async def update_label(label_id: str, payload: LabelUpdate, user: User = Depends(get_current_user)):
    lbl = await db.labels.find_one({"label_id": label_id}, {"_id": 0})
    if not lbl:
        raise HTTPException(status_code=404, detail="Label tidak ditemukan")
    await require_board_role(user.user_id, lbl["board_id"], ROLE_MEMBER)
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if update:
        await db.labels.update_one({"label_id": label_id}, {"$set": update})
    return await db.labels.find_one({"label_id": label_id}, {"_id": 0})


@api.delete("/labels/{label_id}")
async def delete_label(label_id: str, user: User = Depends(get_current_user)):
    lbl = await db.labels.find_one({"label_id": label_id}, {"_id": 0})
    if not lbl:
        raise HTTPException(status_code=404, detail="Label tidak ditemukan")
    await require_board_role(user.user_id, lbl["board_id"], ROLE_SPV)
    await db.card_labels.delete_many({"label_id": label_id})
    await db.labels.delete_one({"label_id": label_id})
    return {"ok": True}


# ============================================================================
# LISTS
# ============================================================================

@api.post("/boards/{board_id}/lists")
async def create_list(board_id: str, payload: ListCreate, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_MEMBER)
    # Position = max + 1024
    last = await db.lists.find({"board_id": board_id}, {"_id": 0}).sort("position", -1).limit(1).to_list(1)
    pos = (last[0]["position"] + 1024.0) if last else 1024.0
    lst = {
        "list_id": new_id("list"),
        "board_id": board_id,
        "title": payload.title,
        "color": None,
        "position": pos,
        "created_at": now_utc(),
    }
    await db.lists.insert_one(lst)
    lst.pop("_id", None)
    return lst


@api.patch("/lists/{list_id}")
async def update_list(list_id: str, payload: ListUpdate, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="Daftar tidak ditemukan")
    # Only SPV+ can rename or recolor; reorder (position) allowed for MEMBER+
    is_position_only = payload.title is None and payload.color is None and payload.position is not None
    min_role = ROLE_MEMBER if is_position_only else ROLE_SPV
    await require_board_role(user.user_id, lst["board_id"], min_role)
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if update:
        await db.lists.update_one({"list_id": list_id}, {"$set": update})
    return await db.lists.find_one({"list_id": list_id}, {"_id": 0})


@api.delete("/lists/{list_id}")
async def delete_list(list_id: str, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="Daftar tidak ditemukan")
    await require_board_role(user.user_id, lst["board_id"], ROLE_SPV)
    await db.cards.delete_many({"list_id": list_id})
    await db.lists.delete_one({"list_id": list_id})
    return {"ok": True}


@api.post("/lists/reorder")
async def reorder_list(payload: ListReorder, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": payload.list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="Daftar tidak ditemukan")
    await require_board_role(user.user_id, lst["board_id"], ROLE_MEMBER)
    await db.lists.update_one({"list_id": payload.list_id}, {"$set": {"position": payload.new_position}})
    return {"ok": True}


# ============================================================================
# CARDS
# ============================================================================

@api.post("/cards")
async def create_card(payload: CardCreate, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": payload.list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="Daftar tidak ditemukan")
    role = await require_board_role(user.user_id, lst["board_id"], ROLE_MEMBER)

    created_for = user.user_id
    on_behalf_note = None
    if payload.on_behalf_of and payload.on_behalf_of != user.user_id:
        if role not in (ROLE_SPV, ROLE_MASTER):
            raise HTTPException(status_code=403, detail="Hanya SPV+ yang bisa buat kartu atas nama orang lain")
        target = await db.users.find_one({"user_id": payload.on_behalf_of}, {"_id": 0})
        if not target:
            raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
        created_for = target["user_id"]
        on_behalf_note = {"actor": user.user_id, "for": target["user_id"], "for_name": target["name"]}

    last = await db.cards.find({"list_id": payload.list_id}, {"_id": 0}).sort("position", -1).limit(1).to_list(1)
    pos = (last[0]["position"] + 1024.0) if last else 1024.0

    card = {
        "card_id": new_id("card"),
        "list_id": payload.list_id,
        "board_id": lst["board_id"],
        "title": payload.title,
        "description": "",
        "due_date": None,
        "position": pos,
        "created_by": created_for,
        "created_by_actor": user.user_id,
        "on_behalf_of": on_behalf_note,
        "cover_attachment_id": None,
        "created_at": now_utc(),
    }
    await db.cards.insert_one(card)
    summary = f"Membuat kartu \"{payload.title}\""
    if on_behalf_note:
        summary = f"Membuat kartu \"{payload.title}\" atas nama {on_behalf_note['for_name']}"
    await log_activity(lst["board_id"], user.user_id, "card.created", "card", card["card_id"], summary, on_behalf_note or {})

    # Trigger automations: card.created_in_list
    await run_automations(lst["board_id"], "card.created_in_list", card)

    card.pop("_id", None)
    card["label_ids"] = []
    card["members"] = []
    card["attachments"] = []
    return card


@api.patch("/cards/{card_id}")
async def update_card(card_id: str, payload: CardUpdate, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    role = await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    # Members can only edit their own cards' content if they are not SPV+
    if role == ROLE_MEMBER and card.get("created_by") != user.user_id and not await is_card_member(card_id, user.user_id):
        raise HTTPException(status_code=403, detail="Tidak bisa edit kartu user lain")
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if update:
        await db.cards.update_one({"card_id": card_id}, {"$set": update})
    return await db.cards.find_one({"card_id": card_id}, {"_id": 0})


async def is_card_member(card_id: str, user_id: str) -> bool:
    return bool(await db.card_members.find_one({"card_id": card_id, "user_id": user_id}))


@api.delete("/cards/{card_id}")
async def delete_card(card_id: str, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    role = await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    if role == ROLE_MEMBER and card.get("created_by") != user.user_id:
        raise HTTPException(status_code=403, detail="MEMBER tidak bisa hapus kartu orang lain. Hubungi SPV.")
    await db.cards.delete_one({"card_id": card_id})
    await db.card_labels.delete_many({"card_id": card_id})
    await db.card_members.delete_many({"card_id": card_id})
    await db.comments.delete_many({"card_id": card_id})
    await db.attachments.delete_many({"card_id": card_id})
    await log_activity(card["board_id"], user.user_id, "card.deleted", "card", card_id, f"Menghapus kartu \"{card['title']}\"")
    return {"ok": True}


@api.post("/cards/move")
async def move_card(payload: CardMove, user: User = Depends(get_current_user)):
    card = await get_card_with_board(payload.card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    target_list = await db.lists.find_one({"list_id": payload.target_list_id}, {"_id": 0})
    if not target_list:
        raise HTTPException(status_code=404, detail="Daftar tujuan tidak ditemukan")
    # cross-board check
    if target_list["board_id"] != card["board_id"]:
        # need access to target board
        await require_board_role(user.user_id, target_list["board_id"], ROLE_MEMBER)

    # Compute fractional position
    cards_target = await db.cards.find(
        {"list_id": payload.target_list_id, "card_id": {"$ne": payload.card_id}},
        {"_id": 0},
    ).sort("position", 1).to_list(2000)
    insert_idx = max(0, min(payload.new_position, len(cards_target)))
    if not cards_target:
        new_pos = 1024.0
    elif insert_idx == 0:
        new_pos = cards_target[0]["position"] - 1024.0
    elif insert_idx >= len(cards_target):
        new_pos = cards_target[-1]["position"] + 1024.0
    else:
        prev_p = cards_target[insert_idx - 1]["position"]
        next_p = cards_target[insert_idx]["position"]
        new_pos = (prev_p + next_p) / 2.0
        # if too close, normalize
        if abs(next_p - prev_p) < 0.001:
            for i, c in enumerate(cards_target):
                await db.cards.update_one({"card_id": c["card_id"]}, {"$set": {"position": (i + 1) * 1024.0}})
            new_pos = (insert_idx + 0.5) * 1024.0

    old_list = card["list_id"]
    update = {"list_id": payload.target_list_id, "position": new_pos}
    if target_list["board_id"] != card["board_id"]:
        update["board_id"] = target_list["board_id"]
    await db.cards.update_one({"card_id": payload.card_id}, {"$set": update})

    if old_list != payload.target_list_id:
        await log_activity(target_list["board_id"], user.user_id, "card.moved", "card", payload.card_id,
                           f"Memindahkan kartu \"{card['title']}\"",
                           {"from_list_id": old_list, "to_list_id": payload.target_list_id})
        # Trigger automations
        updated_card = await db.cards.find_one({"card_id": payload.card_id}, {"_id": 0})
        await run_automations(target_list["board_id"], "card.moved_to_list", updated_card)

    return {"ok": True}


# ============================================================================
# CARD LABELS
# ============================================================================

@api.post("/cards/{card_id}/labels")
async def toggle_card_label(card_id: str, payload: ToggleLabel, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    existing = await db.card_labels.find_one({"card_id": card_id, "label_id": payload.label_id})
    if existing:
        await db.card_labels.delete_one({"card_id": card_id, "label_id": payload.label_id})
        return {"attached": False}
    await db.card_labels.insert_one({
        "card_id": card_id,
        "label_id": payload.label_id,
        "attached_at": now_utc(),
    })
    # Trigger automations: label.added_to_card
    await run_automations(card["board_id"], "label.added_to_card", card, actor_id=user.user_id, label_id=payload.label_id)
    return {"attached": True}


# ============================================================================
# CARD MEMBERS
# ============================================================================

@api.post("/cards/{card_id}/members")
async def assign_card_member(card_id: str, payload: AssignUser, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    existing = await db.card_members.find_one({"card_id": card_id, "user_id": payload.user_id})
    if existing:
        await db.card_members.delete_one({"card_id": card_id, "user_id": payload.user_id})
        return {"assigned": False}
    target = await db.users.find_one({"user_id": payload.user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
    await db.card_members.insert_one({
        "card_id": card_id,
        "user_id": payload.user_id,
        "assigned_by": user.user_id,
        "assigned_at": now_utc(),
    })
    return {"assigned": True, "user": target}


# ============================================================================
# COMMENTS
# ============================================================================

@api.get("/cards/{card_id}/comments")
async def list_comments(card_id: str, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_VIEWER)
    comments = await db.comments.find({"card_id": card_id}, {"_id": 0}).sort("created_at", 1).to_list(500)
    user_ids = list({c["user_id"] for c in comments})
    users = await db.users.find({"user_id": {"$in": user_ids}}, {"_id": 0}).to_list(500)
    umap = {u["user_id"]: u for u in users}
    for c in comments:
        c["user"] = umap.get(c["user_id"])
    return comments


@api.post("/cards/{card_id}/comments")
async def create_comment(card_id: str, payload: CommentCreate, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    # member+ can comment on any card
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    com = {
        "comment_id": new_id("cmt"),
        "card_id": card_id,
        "board_id": card["board_id"],
        "user_id": user.user_id,
        "body": payload.body,
        "created_at": now_utc(),
    }
    await db.comments.insert_one(com)
    com.pop("_id", None)
    com["user"] = {"user_id": user.user_id, "name": user.name, "picture": user.picture, "email": user.email}
    # Trigger automations: comment.created
    await run_automations(card["board_id"], "comment.created", card, actor_id=user.user_id)
    return com


@api.delete("/comments/{comment_id}")
async def delete_comment(comment_id: str, user: User = Depends(get_current_user)):
    com = await db.comments.find_one({"comment_id": comment_id}, {"_id": 0})
    if not com:
        raise HTTPException(status_code=404, detail="Komentar tidak ditemukan")
    role = await require_board_role(user.user_id, com["board_id"], ROLE_MEMBER)
    if role == ROLE_MEMBER and com["user_id"] != user.user_id:
        raise HTTPException(status_code=403, detail="MEMBER hanya bisa hapus komentar sendiri")
    await db.comments.delete_one({"comment_id": comment_id})
    return {"ok": True}


# ============================================================================
# ATTACHMENTS (ImgBB)
# ============================================================================

async def upload_to_imgbb(file_bytes: bytes, filename: str) -> Dict[str, str]:
    """Upload bytes to ImgBB. Retry 3x. Returns dict with url, delete_url, thumb."""
    b64 = base64.b64encode(file_bytes).decode("ascii")
    last_err = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=30) as hc:
                r = await hc.post(
                    "https://api.imgbb.com/1/upload",
                    data={"key": IMGBB_API_KEY, "image": b64, "name": filename},
                )
                if r.status_code == 200:
                    j = r.json()
                    d = j.get("data", {})
                    return {
                        "url": d.get("url"),
                        "thumb": (d.get("thumb") or {}).get("url") or d.get("url"),
                        "delete_url": d.get("delete_url"),
                        "imgbb_id": d.get("id"),
                    }
                last_err = f"HTTP {r.status_code}: {r.text[:200]}"
        except Exception as e:
            last_err = str(e)
        await asyncio.sleep(1 + attempt)
    raise HTTPException(status_code=502, detail=f"ImgBB upload gagal setelah 3 percobaan: {last_err}")


@api.post("/cards/{card_id}/attachments")
async def upload_attachment(card_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    contents = await file.read()
    if len(contents) > 32 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File terlalu besar (maks 32MB)")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Hanya gambar yang didukung saat ini")

    up = await upload_to_imgbb(contents, file.filename or "upload")
    att = {
        "attachment_id": new_id("att"),
        "card_id": card_id,
        "board_id": card["board_id"],
        "url": up["url"],
        "thumb_url": up["thumb"],
        "delete_url": up.get("delete_url"),
        "imgbb_id": up.get("imgbb_id"),
        "filename": file.filename,
        "mime": file.content_type,
        "size": len(contents),
        "uploaded_by": user.user_id,
        "created_at": now_utc(),
    }
    await db.attachments.insert_one(att)
    # auto-set as cover if no cover yet
    if not card.get("cover_attachment_id"):
        await db.cards.update_one({"card_id": card_id}, {"$set": {"cover_attachment_id": att["attachment_id"]}})
    att.pop("_id", None)
    return att


@api.delete("/attachments/{attachment_id}")
async def delete_attachment(attachment_id: str, user: User = Depends(get_current_user)):
    att = await db.attachments.find_one({"attachment_id": attachment_id}, {"_id": 0})
    if not att:
        raise HTTPException(status_code=404, detail="Lampiran tidak ditemukan")
    await require_board_role(user.user_id, att["board_id"], ROLE_MEMBER)
    await db.attachments.delete_one({"attachment_id": attachment_id})
    # if this was the cover, clear it
    await db.cards.update_one(
        {"card_id": att["card_id"], "cover_attachment_id": attachment_id},
        {"$set": {"cover_attachment_id": None}},
    )
    return {"ok": True}


@api.post("/boards/{board_id}/background-upload")
async def upload_board_background(board_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_SPV)
    contents = await file.read()
    if len(contents) > 32 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File terlalu besar")
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Hanya gambar")
    up = await upload_to_imgbb(contents, file.filename or "bg")
    return {"url": up["url"]}


@api.post("/cards/{card_id}/cover/{attachment_id}")
async def set_cover(card_id: str, attachment_id: str, user: User = Depends(get_current_user)):
    card = await get_card_with_board(card_id)
    await require_board_role(user.user_id, card["board_id"], ROLE_MEMBER)
    if attachment_id == "none":
        await db.cards.update_one({"card_id": card_id}, {"$set": {"cover_attachment_id": None}})
        return {"ok": True}
    att = await db.attachments.find_one({"attachment_id": attachment_id, "card_id": card_id}, {"_id": 0})
    if not att:
        raise HTTPException(status_code=404, detail="Lampiran tidak ditemukan")
    await db.cards.update_one({"card_id": card_id}, {"$set": {"cover_attachment_id": attachment_id}})
    return {"ok": True}


# ============================================================================
# ACTIVITY LOG
# ============================================================================

@api.get("/boards/{board_id}/activity")
async def board_activity(board_id: str, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_VIEWER)
    logs = await db.activity_logs.find({"board_id": board_id}, {"_id": 0}).sort("created_at", -1).limit(100).to_list(100)
    user_ids = list({l["actor_id"] for l in logs if l.get("actor_id")})
    users = await db.users.find({"user_id": {"$in": user_ids}}, {"_id": 0}).to_list(200)
    umap = {u["user_id"]: u for u in users}
    for l in logs:
        l["actor"] = umap.get(l.get("actor_id"))
    return logs


# ============================================================================
# AUTOMATIONS (Butler-style)
# ============================================================================

@api.get("/boards/{board_id}/automations")
async def list_automations(board_id: str, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_VIEWER)
    return await db.automations.find({"board_id": board_id}, {"_id": 0}).to_list(200)


@api.post("/boards/{board_id}/automations")
async def create_automation(board_id: str, payload: AutomationCreate, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_SPV)
    auto = {
        "automation_id": new_id("aut"),
        "board_id": board_id,
        "name": payload.name,
        "enabled": payload.enabled,
        "trigger_type": payload.trigger_type,
        "trigger_config": payload.trigger_config,
        "action_type": payload.action_type,
        "action_config": payload.action_config,
        "created_by": user.user_id,
        "created_at": now_utc(),
    }
    await db.automations.insert_one(auto)
    auto.pop("_id", None)
    return auto


@api.delete("/automations/{automation_id}")
async def delete_automation(automation_id: str, user: User = Depends(get_current_user)):
    auto = await db.automations.find_one({"automation_id": automation_id}, {"_id": 0})
    if not auto:
        raise HTTPException(status_code=404, detail="Otomasi tidak ditemukan")
    await require_board_role(user.user_id, auto["board_id"], ROLE_SPV)
    await db.automations.delete_one({"automation_id": automation_id})
    return {"ok": True}


async def run_automations(board_id: str, trigger_type: str, card: Dict[str, Any], actor_id: Optional[str] = None, label_id: Optional[str] = None):
    autos = await db.automations.find(
        {"board_id": board_id, "trigger_type": trigger_type, "enabled": True}, {"_id": 0}
    ).to_list(100)
    for a in autos:
        try:
            tc = a.get("trigger_config", {})
            # Match conditions
            if trigger_type in ("card.moved_to_list", "card.created_in_list"):
                if tc.get("list_id") and tc["list_id"] != card.get("list_id"):
                    continue
            elif trigger_type == "comment.created":
                # any-or-specific actor
                actors = tc.get("actor_user_ids") or []
                if actors and actor_id not in actors:
                    continue
            elif trigger_type == "label.added_to_card":
                if tc.get("label_id") and tc["label_id"] != label_id:
                    continue
                actors = tc.get("actor_user_ids") or []
                if actors and actor_id not in actors:
                    continue
            # Run action
            action = a["action_type"]
            ac = a.get("action_config", {})
            if action in ("move_card_to_list", "move_card_to_board"):
                target = ac.get("target_list_id")
                target_board = ac.get("target_board_id")
                if target:
                    target_list = await db.lists.find_one({"list_id": target}, {"_id": 0})
                    if not target_list:
                        continue
                    last = await db.cards.find({"list_id": target}, {"_id": 0}).sort("position", -1).limit(1).to_list(1)
                    pos = (last[0]["position"] + 1024.0) if last else 1024.0
                    update = {"list_id": target, "position": pos}
                    if target_list["board_id"] != card.get("board_id"):
                        update["board_id"] = target_list["board_id"]
                    await db.cards.update_one({"card_id": card["card_id"]}, {"$set": update})
                    await log_activity(board_id, "automation", "automation.move", "card", card["card_id"],
                                       f"Otomasi \"{a['name']}\" memindahkan kartu", {"automation_id": a["automation_id"]})
            elif action == "add_label":
                lid = ac.get("label_id")
                if lid:
                    exists = await db.card_labels.find_one({"card_id": card["card_id"], "label_id": lid})
                    if not exists:
                        await db.card_labels.insert_one({"card_id": card["card_id"], "label_id": lid, "attached_at": now_utc()})
            elif action == "archive_card":
                await db.cards.update_one({"card_id": card["card_id"]}, {"$set": {"archived": True}})
        except Exception:
            pass


# ============================================================================
# AI SUMMARY
# ============================================================================

@api.post("/boards/{board_id}/ai-summary")
async def ai_summary(board_id: str, user: User = Depends(get_current_user)):
    await require_board_role(user.user_id, board_id, ROLE_VIEWER)
    board = await db.boards.find_one({"board_id": board_id}, {"_id": 0})
    lists = await db.lists.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(500)
    cards = await db.cards.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(2000)
    if not cards:
        return {"summary": "Belum ada kartu di papan ini. Tambahkan tugas terlebih dahulu."}

    lines = [f"Papan: {board['title']}"]
    if board.get("description"):
        lines.append(f"Deskripsi: {board['description']}")
    lines.append("")
    for l in lists:
        lines.append(f"## {l['title']}")
        items = [c for c in cards if c["list_id"] == l["list_id"]]
        if not items:
            lines.append("- (kosong)")
        for c in items:
            desc = f" — {strip_html(c['description'])[:120]}" if c.get("description") else ""
            lines.append(f"- {c['title']}{desc}")
        lines.append("")

    context = "\n".join(lines)
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"summary_{board_id}_{uuid.uuid4().hex[:8]}",
        system_message=(
            "Kamu asisten manajemen proyek tajam dan ringkas. Bahasa Indonesia. "
            "Berikan markdown dengan: **Status Umum** (1-2 kalimat), **Sorotan** (3-5 bullet), **Rekomendasi Aksi** (2-3 bullet)."
        ),
    ).with_model("gemini", "gemini-3-flash-preview")
    msg = UserMessage(text=f"Ringkas papan Kanban berikut:\n\n{context}")
    try:
        result = await chat.send_message(msg)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI error: {str(e)[:200]}")
    return {"summary": result if isinstance(result, str) else str(result), "generated_at": now_utc().isoformat()}


def strip_html(s: Optional[str]) -> str:
    if not s:
        return ""
    return re.sub(r"<[^>]+>", " ", s)


# ============================================================================
# HEALTH
# ============================================================================

@api.get("/health")
async def health():
    return {"ok": True, "time": now_utc().isoformat()}


app.include_router(api)

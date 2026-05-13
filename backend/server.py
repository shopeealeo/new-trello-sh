"""
New Trello - FastAPI Backend
Kanban app with Google OAuth (Emergent) + AI Summarize (Gemini via Emergent LLM key)
"""
import os
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional, List

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response, Depends, Cookie, Header, APIRouter
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorClient

from emergentintegrations.llm.chat import LlmChat, UserMessage

load_dotenv()

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME")
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="New Trello API")
api = APIRouter(prefix="/api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============ Models ============
class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: datetime

class Board(BaseModel):
    board_id: str
    user_id: str
    title: str
    description: Optional[str] = ""
    cover: str = "blue"  # blue | red | yellow | pink | black | grid
    created_at: datetime
    updated_at: datetime

class BoardCreate(BaseModel):
    title: str
    description: Optional[str] = ""
    cover: str = "blue"

class BoardUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    cover: Optional[str] = None

class ListModel(BaseModel):
    list_id: str
    board_id: str
    title: str
    position: int
    created_at: datetime

class ListCreate(BaseModel):
    title: str

class ListUpdate(BaseModel):
    title: Optional[str] = None
    position: Optional[int] = None

class Card(BaseModel):
    card_id: str
    list_id: str
    board_id: str
    title: str
    description: Optional[str] = ""
    labels: List[str] = []   # label names matching design palette
    due_date: Optional[str] = None
    position: int
    created_at: datetime

class CardCreate(BaseModel):
    title: str
    list_id: str

class CardUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    labels: Optional[List[str]] = None
    due_date: Optional[str] = None
    list_id: Optional[str] = None
    position: Optional[int] = None

class CardMove(BaseModel):
    card_id: str
    target_list_id: str
    new_position: int


# ============ Auth helpers ============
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
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)


# ============ Auth endpoints ============
@api.post("/auth/session")
async def create_session(request: Request, response: Response):
    """Exchange Emergent session_id for our session_token + cookie."""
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

    # upsert user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": datetime.now(timezone.utc),
        })

    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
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
    return {"user": user_doc}


@api.get("/auth/me")
async def me(user: User = Depends(get_current_user)):
    return user


@api.post("/auth/logout")
async def logout(response: Response, session_token: Optional[str] = Cookie(None)):
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ============ Boards ============
@api.get("/boards")
async def list_boards(user: User = Depends(get_current_user)):
    docs = await db.boards.find({"user_id": user.user_id}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return docs


@api.post("/boards")
async def create_board(payload: BoardCreate, user: User = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    board = {
        "board_id": f"board_{uuid.uuid4().hex[:12]}",
        "user_id": user.user_id,
        "title": payload.title,
        "description": payload.description or "",
        "cover": payload.cover,
        "created_at": now,
        "updated_at": now,
    }
    await db.boards.insert_one(board)
    # seed 3 default lists
    default_lists = ["TO DO", "DIKERJAKAN", "SELESAI"]
    for idx, t in enumerate(default_lists):
        await db.lists.insert_one({
            "list_id": f"list_{uuid.uuid4().hex[:12]}",
            "board_id": board["board_id"],
            "title": t,
            "position": idx,
            "created_at": now,
        })
    board.pop("_id", None)
    return board


@api.get("/boards/{board_id}")
async def get_board(board_id: str, user: User = Depends(get_current_user)):
    board = await db.boards.find_one({"board_id": board_id, "user_id": user.user_id}, {"_id": 0})
    if not board:
        raise HTTPException(status_code=404, detail="Board not found")
    lists = await db.lists.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(500)
    cards = await db.cards.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(2000)
    return {"board": board, "lists": lists, "cards": cards}


@api.patch("/boards/{board_id}")
async def update_board(board_id: str, payload: BoardUpdate, user: User = Depends(get_current_user)):
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    update["updated_at"] = datetime.now(timezone.utc)
    res = await db.boards.update_one(
        {"board_id": board_id, "user_id": user.user_id},
        {"$set": update},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Board not found")
    return await db.boards.find_one({"board_id": board_id}, {"_id": 0})


@api.delete("/boards/{board_id}")
async def delete_board(board_id: str, user: User = Depends(get_current_user)):
    board = await db.boards.find_one({"board_id": board_id, "user_id": user.user_id}, {"_id": 0})
    if not board:
        raise HTTPException(status_code=404, detail="Board not found")
    await db.cards.delete_many({"board_id": board_id})
    await db.lists.delete_many({"board_id": board_id})
    await db.boards.delete_one({"board_id": board_id})
    return {"ok": True}


# ============ Lists ============
async def ensure_board_owner(board_id: str, user_id: str):
    board = await db.boards.find_one({"board_id": board_id, "user_id": user_id}, {"_id": 0})
    if not board:
        raise HTTPException(status_code=404, detail="Board not found")
    return board


@api.post("/boards/{board_id}/lists")
async def create_list(board_id: str, payload: ListCreate, user: User = Depends(get_current_user)):
    await ensure_board_owner(board_id, user.user_id)
    count = await db.lists.count_documents({"board_id": board_id})
    new_list = {
        "list_id": f"list_{uuid.uuid4().hex[:12]}",
        "board_id": board_id,
        "title": payload.title,
        "position": count,
        "created_at": datetime.now(timezone.utc),
    }
    await db.lists.insert_one(new_list)
    new_list.pop("_id", None)
    return new_list


@api.patch("/lists/{list_id}")
async def update_list(list_id: str, payload: ListUpdate, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="List not found")
    await ensure_board_owner(lst["board_id"], user.user_id)
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if update:
        await db.lists.update_one({"list_id": list_id}, {"$set": update})
    return await db.lists.find_one({"list_id": list_id}, {"_id": 0})


@api.delete("/lists/{list_id}")
async def delete_list(list_id: str, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="List not found")
    await ensure_board_owner(lst["board_id"], user.user_id)
    await db.cards.delete_many({"list_id": list_id})
    await db.lists.delete_one({"list_id": list_id})
    return {"ok": True}


# ============ Cards ============
@api.post("/cards")
async def create_card(payload: CardCreate, user: User = Depends(get_current_user)):
    lst = await db.lists.find_one({"list_id": payload.list_id}, {"_id": 0})
    if not lst:
        raise HTTPException(status_code=404, detail="List not found")
    await ensure_board_owner(lst["board_id"], user.user_id)
    count = await db.cards.count_documents({"list_id": payload.list_id})
    card = {
        "card_id": f"card_{uuid.uuid4().hex[:12]}",
        "list_id": payload.list_id,
        "board_id": lst["board_id"],
        "title": payload.title,
        "description": "",
        "labels": [],
        "due_date": None,
        "position": count,
        "created_at": datetime.now(timezone.utc),
    }
    await db.cards.insert_one(card)
    card.pop("_id", None)
    return card


@api.patch("/cards/{card_id}")
async def update_card(card_id: str, payload: CardUpdate, user: User = Depends(get_current_user)):
    card = await db.cards.find_one({"card_id": card_id}, {"_id": 0})
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    await ensure_board_owner(card["board_id"], user.user_id)
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if update:
        await db.cards.update_one({"card_id": card_id}, {"$set": update})
    return await db.cards.find_one({"card_id": card_id}, {"_id": 0})


@api.delete("/cards/{card_id}")
async def delete_card(card_id: str, user: User = Depends(get_current_user)):
    card = await db.cards.find_one({"card_id": card_id}, {"_id": 0})
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    await ensure_board_owner(card["board_id"], user.user_id)
    await db.cards.delete_one({"card_id": card_id})
    return {"ok": True}


@api.post("/cards/move")
async def move_card(payload: CardMove, user: User = Depends(get_current_user)):
    card = await db.cards.find_one({"card_id": payload.card_id}, {"_id": 0})
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    await ensure_board_owner(card["board_id"], user.user_id)
    target_list = await db.lists.find_one({"list_id": payload.target_list_id}, {"_id": 0})
    if not target_list or target_list["board_id"] != card["board_id"]:
        raise HTTPException(status_code=400, detail="Invalid target list")

    await db.cards.update_one(
        {"card_id": payload.card_id},
        {"$set": {"list_id": payload.target_list_id, "position": payload.new_position}},
    )
    # Re-normalize positions in target list
    cards_target = await db.cards.find({"list_id": payload.target_list_id}, {"_id": 0}).sort("position", 1).to_list(2000)
    # Place moved card at the desired index
    cards_target = [c for c in cards_target if c["card_id"] != payload.card_id]
    moved = await db.cards.find_one({"card_id": payload.card_id}, {"_id": 0})
    insert_at = max(0, min(payload.new_position, len(cards_target)))
    cards_target.insert(insert_at, moved)
    for idx, c in enumerate(cards_target):
        await db.cards.update_one({"card_id": c["card_id"]}, {"$set": {"position": idx}})
    return {"ok": True}


# ============ AI Summarize ============
@api.post("/boards/{board_id}/ai-summary")
async def ai_summary(board_id: str, user: User = Depends(get_current_user)):
    board = await db.boards.find_one({"board_id": board_id, "user_id": user.user_id}, {"_id": 0})
    if not board:
        raise HTTPException(status_code=404, detail="Board not found")
    lists = await db.lists.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(500)
    cards = await db.cards.find({"board_id": board_id}, {"_id": 0}).sort("position", 1).to_list(2000)

    if not cards:
        return {"summary": "Belum ada kartu di papan ini. Tambahkan tugas terlebih dahulu untuk mendapatkan ringkasan."}

    # Build context
    list_map = {l["list_id"]: l["title"] for l in lists}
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
            label_str = f" [{', '.join(c.get('labels', []))}]" if c.get("labels") else ""
            desc = f" — {c['description']}" if c.get("description") else ""
            lines.append(f"- {c['title']}{label_str}{desc}")
        lines.append("")

    context = "\n".join(lines)

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"summary_{board_id}_{uuid.uuid4().hex[:8]}",
        system_message=(
            "Kamu adalah asisten manajemen proyek yang ringkas dan tajam. "
            "Bahasa: Bahasa Indonesia. Gaya: profesional, tegas, to the point. "
            "Berikan ringkasan progres papan Kanban dalam format markdown dengan bagian: "
            "1) **Status Umum** (1-2 kalimat), "
            "2) **Sorotan** (3-5 bullet poin progres/blocker), "
            "3) **Rekomendasi Aksi** (2-3 bullet poin langkah berikutnya). "
            "Jangan ulangi isi mentah, sintesiskan."
        ),
    ).with_model("gemini", "gemini-3-flash-preview")

    msg = UserMessage(text=f"Ringkas papan Kanban berikut:\n\n{context}")
    try:
        result = await chat.send_message(msg)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI error: {str(e)}")

    summary_text = result if isinstance(result, str) else str(result)
    return {"summary": summary_text, "generated_at": datetime.now(timezone.utc).isoformat()}


@api.get("/health")
async def health():
    return {"ok": True, "time": datetime.now(timezone.utc).isoformat()}


app.include_router(api)

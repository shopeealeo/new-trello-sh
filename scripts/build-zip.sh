#!/bin/bash
# Bundle the New Trello codebase for download
set -e
OUT="/app/new-trello-export.zip"
TMP="/tmp/new-trello-pkg"

rm -rf "$TMP" "$OUT"
mkdir -p "$TMP/new-trello"

# Copy backend
mkdir -p "$TMP/new-trello/backend"
cp /app/backend/server.py "$TMP/new-trello/backend/"
cp /app/backend/requirements.txt "$TMP/new-trello/backend/"
cp /app/backend/.env "$TMP/new-trello/backend/.env.example"

# Copy frontend (without node_modules and build artefacts)
mkdir -p "$TMP/new-trello/frontend"
rsync -a --exclude='node_modules' --exclude='build' --exclude='.cache' --exclude='yarn.lock' /app/frontend/ "$TMP/new-trello/frontend/"

# Copy memory + design docs
mkdir -p "$TMP/new-trello/docs"
cp /app/design_guidelines.json "$TMP/new-trello/docs/" 2>/dev/null || true
cp /app/memory/PRD.md "$TMP/new-trello/docs/" 2>/dev/null || true
cp /app/auth_testing.md "$TMP/new-trello/docs/" 2>/dev/null || true

# README
cat > "$TMP/new-trello/README.md" << 'EOF'
# New Trello — Kanban Brutalist (React + FastAPI + MongoDB)

Trello-like Kanban app dengan workspaces, role-based permissions, custom labels, card members,
TipTap rich text comments, ImgBB attachments, list reorder/collapse, board background,
move card lintas board, Butler-style automations, OTP signup, Telegram notifications,
dan AI Summary (Gemini 3 Flash).

## Quick Start

### 1. Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # edit nilai MONGO_URL, IMGBB_API_KEY, TELEGRAM_*, EMERGENT_LLM_KEY
uvicorn server:app --host 0.0.0.0 --port 8001
```

### 2. Frontend
```bash
cd frontend
yarn install
# edit .env -> set REACT_APP_BACKEND_URL=http://localhost:8001
yarn start
```

### 3. MongoDB
Pastikan MongoDB lokal running di `mongodb://localhost:27017` (atau ubah di backend/.env).

## Roles
- **MASTER**: workspace owner, dapat buat workspace, hapus papan, undang anggota.
- **SPV**: supervisor papan, dapat hapus kartu siapa saja, buat kartu atas nama org lain.
- **MEMBER**: hanya edit/hapus kartu sendiri, bisa komen semua kartu.
- **VIEWER**: read-only.

## Signup (Master only)
1. Klik "Daftar Sebagai Master" di halaman login.
2. Input email Gmail.
3. OTP dikirim ke admin Telegram (yang dikonfigurasi di backend/.env).
4. Admin share OTP ke user.
5. User input OTP → akun disetujui → klik "Masuk dengan Google".

## Integrations
- **Google OAuth**: via Emergent Auth (`auth.emergentagent.com`)
- **ImgBB**: gambar upload (API key di .env)
- **Telegram Bot**: notifikasi signup/workspace/board (token & chat_id di .env)
- **Gemini 3 Flash**: AI Summary papan (via Emergent Universal LLM Key)

## Stack
- Frontend: React 18 + Tailwind + @hello-pangea/dnd + TipTap + sonner + lucide-react
- Backend: FastAPI + Motor (async MongoDB) + httpx + emergentintegrations
- DB: MongoDB (collections: users, workspaces, boards, lists, cards, labels, attachments, comments, automations, etc.)

## License
Proprietary - internal use only.
EOF

cd "$TMP"
zip -rq "$OUT" new-trello
rm -rf "$TMP"
echo "Created: $OUT"
ls -lh "$OUT"

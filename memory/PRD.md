# PRD — New Trello (React + FastAPI + MongoDB)

## Problem Statement
User: "saya mau buat aplikasi seperti di github saya itu tapi dengan desain lebih keren bisa ?"  
A Trello-like Kanban app, in Bahasa Indonesia, rebuilt from a SvelteKit/Cloudflare reference repo with a much cooler, distinctive visual identity. Includes AI-powered board summarization. Uses Google Sign-In.

## Architecture
- **Frontend**: React 18 + Tailwind CSS + @hello-pangea/dnd + react-router-dom + sonner + lucide-react
- **Backend**: FastAPI + Motor (async MongoDB) + httpx + emergentintegrations (Gemini 3 Flash)
- **Database**: MongoDB (collections: `users`, `user_sessions`, `boards`, `lists`, `cards`)
- **Auth**: Emergent-managed Google OAuth — `session_token` cookie (httpOnly, secure, 7-day) + Bearer fallback
- **AI**: Gemini 3 Flash via Emergent Universal LLM Key

## Design System (by design_agent)
- Vibe: **Brutalist Minimalist / Architectural Drafting** (Swiss high-contrast)
- Fonts: Cabinet Grotesk (heading) + IBM Plex Sans (body) + IBM Plex Mono (UI labels)
- Palette: white + black borders + Klein Blue (#002FA7) + Signal Red / Canary / Bubble accents
- Shadows: solid offsets `[4px_4px_0_0_#000]` and `[8px_8px_0_0_#000]`
- No rounded corners, sharp 1-2px black borders, custom drag rotation + scale

## Core Features Implemented (2026-01)
- [x] Google OAuth via Emergent Auth (split-screen login, redirect URL not hardcoded)
- [x] Boards dashboard with cover colors (blue/red/yellow/pink/black/grid)
- [x] Create/edit/delete boards (auto-seeds 3 default lists: TO DO, DIKERJAKAN, SELESAI)
- [x] Kanban board view with drag-and-drop cards between lists (@hello-pangea/dnd, optimistic UI)
- [x] Add/edit/delete lists and cards
- [x] Card detail modal: title, description, labels (Urgent/Feature/Bug/Design), due date
- [x] AI Summarize Board — Gemini 3 Flash output in Bahasa Indonesia (Status / Sorotan / Rekomendasi)
- [x] Logout + session expiry handling
- [x] Toast notifications (sonner)
- [x] Empty states + entry animations + brutalist hover micro-interactions
- [x] data-testid on every interactive element

## Test Results
- Backend: **22/22 pytest cases pass** (auth, boards, lists, cards CRUD + move + cascade + AI summary)
- Frontend: **100% critical flows pass** via Playwright (login render, session inject, board create, card add, drag, modal, AI summary)

## What's NOT Implemented (Backlog)
### P1 (next session)
- Multi-user workspaces & member invites by email
- Realtime sync (WebSocket) across collaborators
- Activity log per board
- Custom brutalist date picker (currently uses native `<input type="date">`)

### P2 (later)
- Card comments + checklist
- Card attachments (image upload)
- Search / command palette
- Card move ordering optimization (single-transaction)
- Split server.py into routers (auth/boards/lists/cards) once it grows beyond 500 lines

## Tech Notes
- DB_NAME: `test_database` (set in /app/backend/.env)
- All API routes under `/api` prefix
- Frontend uses `REACT_APP_BACKEND_URL` env var
- Old SvelteKit codebase preserved under `/app/apps`, `/app/packages` (not in use)
- Root `package.json` moved to `package.json.svelte-backup` to avoid yarn workspace conflict

## Files
- `/app/backend/server.py` — single-file FastAPI app
- `/app/frontend/src/App.js` — AuthProvider + Router
- `/app/frontend/src/pages/{Login,AuthCallback,Dashboard,BoardView}.jsx`
- `/app/frontend/src/components/{Header,CardModal,AISummaryModal}.jsx`
- `/app/frontend/src/lib/api.js` — axios instance
- `/app/frontend/tailwind.config.js` — custom theme tokens
- `/app/design_guidelines.json`
- `/app/auth_testing.md`
- `/app/memory/test_credentials.md`
- `/app/backend/tests/{conftest,backend_test}.py` (created by testing agent)

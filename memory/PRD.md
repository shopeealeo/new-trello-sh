# PRD — New Trello (Kanban Brutalist) — Phase 2

## Problem Statement
Trello-like Kanban app, Bahasa Indonesia, brutalist design. Phase 2 adds workspaces, role-based permissions, custom labels, card members, rich-text comments, ImgBB attachments (drag-drop + camera + auto-cover + gallery), list reorder, list colors, board background, cross-board card move, and Butler-style automations. Original reference: SvelteKit+Cloudflare codebase at /app/{apps,packages,docs,migrations}.

## Architecture
- **Frontend**: React 18 + Tailwind + @hello-pangea/dnd + TipTap (rich text) + sonner + lucide-react
- **Backend**: FastAPI + Motor + httpx + emergentintegrations (Gemini 3 Flash)
- **DB**: MongoDB (test_database)
- **Auth**: Emergent Google OAuth (cookie + Bearer fallback)
- **Storage**: ImgBB API (3x retry) — key in /app/backend/.env
- **AI**: Gemini 3 Flash via Emergent Universal LLM Key

## Roles
| Role | Buat papan | Edit papan | Hapus papan | Buat kartu | Edit kartu org lain | Hapus kartu org lain | Komen | Undang | Buat atas nama org |
|------|---|---|---|---|---|---|---|---|---|
| MASTER (workspace owner) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| SPV (board supervisor) | – | ✓ (sebagian) | – | ✓ | ✓ | ✓ | ✓ | ✓ (ke board) | ✓ |
| MEMBER | – | – | – | ✓ | – | – (hanya sendiri) | ✓ | – | – |
| VIEWER | – | – | – | – | – | – | – | – | – |

## Workspace vs Board scope
- Workspace member → otomatis akses semua board di workspace
- Board-only invitee → hanya board yang di-invite, **tidak lihat board lain**

## Features Implemented (Phase 1 + 2)
- [x] Google Sign-In via Emergent OAuth + auto-create default workspace per new user
- [x] Workspaces: create, list, members (invite/remove), pending invite resolution on login
- [x] Boards: cover, **background (color/gradient/image upload via ImgBB)**, CRUD with cascade delete
- [x] Lists: CRUD, **drag-reorder horizontal**, **10 color presets**
- [x] Cards: CRUD with **fractional positioning** (smooth DnD), priority/due_date, on-behalf-of (with activity log)
- [x] **Move card to any list** (cross-board allowed if user has access)
- [x] **Custom labels** per board: name + color picker + manage in settings
- [x] **Card members** (assignees with avatars on card + multi-pick)
- [x] **Rich text editor** (TipTap: bold/italic/h1/h2/bullet/numbered/quote/code/link) for description + comments
- [x] **Comments** per card with delete-own (member) or any (spv+)
- [x] **Attachments** via ImgBB: drag-drop, click-upload, mobile camera capture, gallery, auto-set-as-cover, manual cover toggle, delete
- [x] **Automations** (Butler-style): trigger=card.moved_to_list/card.created_in_list; action=add_label/move_card_to_list/archive_card
- [x] **Activity log** per board (cards/members/automations actions logged)
- [x] **AI Ringkasan Papan** via Gemini 3 Flash (Bahasa Indonesia, markdown format)
- [x] Permission enforcement: every endpoint role-gated, 403 with clear Bahasa Indonesia message
- [x] Cascade delete fixed (board → all children)

## Test Results
- **Backend**: 37/37 pytest pass (workspaces, roles, ImgBB upload real, AI summary real, cross-user permissions)
- **Frontend**: 95% critical flows pass (login render, dashboard, create board, kanban view, board settings tabs, list add). Card-modal full UI flow not exercised by Playwright but visually verified via screenshot.
- **Bug fixed during testing**: workspace creation 500 (ObjectId leak)

## Files
- `/app/backend/server.py` — 1350 lines, single-file FastAPI
- `/app/backend/.env` — has IMGBB_API_KEY, EMERGENT_LLM_KEY, MONGO_URL
- `/app/frontend/src/App.js` — AuthProvider + Router (toast bottom-right)
- `/app/frontend/src/pages/{Login,AuthCallback,Dashboard,BoardView}.jsx`
- `/app/frontend/src/components/{Header,CardModal,AISummaryModal,BoardSettings,RichTextEditor}.jsx`
- `/app/frontend/src/lib/{api,colors}.js`
- `/app/frontend/tailwind.config.js` — extended palette
- `/app/design_guidelines.json`
- `/app/auth_testing.md`
- `/app/memory/test_credentials.md`

## Backlog (P1 next session)
- Realtime sync via WebSocket (live updates across users on same board)
- Activity log full UI (currently fetchable via API but no dedicated panel)
- Notifications: in-app + email when assigned/mentioned
- Drag-reorder labels in board settings
- Card archive (soft-delete) + restore
- Member name display on activity log line ("X membuat kartu atas nama Y")
- Mobile responsiveness pass on Kanban (currently desktop-first)
- Modular server.py → split into routers (auth/workspaces/boards/cards/attachments/automations)
- Email uniqueness DB index
- CORS hardening (specific origin instead of *)

## Backlog (P2)
- File attachments (non-image): PDF, docs
- Checklists per card
- Card priority field UI
- Calendar view (cards by due_date)
- Search across boards
- Audit log archive to Google Sheets (per original spec)
- Telegram notification integration (per original spec)

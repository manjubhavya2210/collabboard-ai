# CollabBoard AI

**CollabBoard AI** is a real-time collaborative digital whiteboard and task workspace built with React, HTML5 Canvas, Node.js, Express, Socket.io, Prisma, and SQLite.

Now in **Version 2**, it supports multi-user JWT authentication, role-based board sharing (`OWNER`, `EDITOR`, `VIEWER`), live operation-based canvas and sticky-note collaboration, live cursors, presence indicators, and real-time task synchronization.

---

## Table of Contents

- [Features (Version 1 & Version 2)](#features-version-1--version-2)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
  - [System Architecture Diagram](#system-architecture-diagram)
  - [Authentication & Authorization Flow](#authentication--authorization-flow)
  - [Folder Structure](#folder-structure)
  - [Single-Server Limitation & Persistence Design](#single-server-limitation--persistence-design)
- [Setup & Run Steps](#setup--run-steps)
- [Demoing Real-Time Collaboration with Two Browsers](#demoing-real-time-collaboration-with-two-browsers)
- [How to Run Tests](#how-to-run-tests)
- [REST API Reference](#rest-api-reference)
- [Socket.io Event Contract](#socketio-event-contract)
- [Roadmap](#roadmap)

---

## Features (Version 1 & Version 2)

### 🎨 Whiteboard & Canvas Engine
- **Pure HTML5 Canvas 2D API**: Lightweight rendering with zero third-party drawing libraries.
- **Drawing Tools**: Freehand pen, line, rectangle, ellipse, and eraser with single-click dot rendering.
- **Styling Controls**: Preset palette swatches, custom HTML5 color picker, and 4-tier stroke widths (2px, 4px, 8px, 14px).
- **High-DPI & Responsive Resizing**: `window.devicePixelRatio` scaling + `ResizeObserver` keep strokes crisp on resize.
- **PNG Export**: Exports canvas strokes and sticky notes (with multi-line word wrapping) into a single high-resolution PNG via `canvas.toDataURL`.

### 📝 Sticky Notes & Task Side Panel
- **Draggable Sticky Notes**: Create, drag to move, edit text inline, pick pastel colors, and delete. Stored alongside shapes in the board state.
- **Task Management Sidebar**: Create, edit title inline, delete, update status (`TODO`, `IN_PROGRESS`, `DONE`) and priority (`LOW`, `MEDIUM`, `HIGH`), and filter by status with live counts.

### 🔐 Authentication & Role-Based Board Sharing (Version 2)
- **JWT Authentication**: Register and Login endpoints hashing passwords with `bcrypt` (cost 10) and issuing 7-day JWTs.
- **Protected Frontend Routing**: In-memory + `localStorage` token storage, automatic `Authorization: Bearer` header injection, and automatic logout + redirect to Login on `401`.
- **Legacy Board Preservation**: First registered user atomically inherits any unowned Version 1 boards as `OWNER` inside a Prisma transaction.
- **Board Sharing & RBAC**:
  - `OWNER`: Full control (edit canvas/tasks, rename, delete board, invite/update/remove members).
  - `EDITOR`: Modify canvas, sticky notes, and tasks; cannot delete the board or manage memberships.
  - `VIEWER`: Strictly read-only access (UI tools disabled; backend rejects write REST requests with `403` and rejects socket edits).
- **Boards Dashboard**: Separates **My Boards** and **Shared with Me** with role badges and owner attribution.

### ⚡ Real-Time Collaboration with Socket.io (Version 2)
- **Authenticated Socket Handshake**: Every Socket.io connection verifies the JWT and checks live board membership on `board:join`.
- **Operation-Based Sync & Echo Prevention**: Clients emit small operations (`shape:add`, `note:update`, etc.) stamped with unique `op.id` and `timestamp`; echoed operations are ignored and duplicate IDs are deduplicated on the server.
- **Local-Only Undo/Redo**: Remote collaborators' edits update the canvas directly without entering your local `history.js` undo stack — undoing/redoing affects only your own actions.
- **Last-Write-Wins (LWW) Conflict Resolution**: Concurrent updates to the same shape or sticky note resolve by operation `timestamp`, ignoring stale out-of-order updates.
- **Live Presence & Cursors**: Shows online user avatars/names and throttled (~30ms) remote cursors with user name labels.
- **Reconnection Sync**: Displays a `"Reconnecting..."` banner on disconnect and automatically re-joins and resyncs full board state on reconnect.
- **Live Task Sync**: REST task mutations (`POST`/`PUT`/`DELETE`) broadcast server-authoritative `task:created`, `task:updated`, and `task:deleted` events to the room; client-emitted task events are blocked.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite, Plain CSS, HTML5 Canvas API, `socket.io-client` |
| **Frontend Testing** | Vitest, React Testing Library, `jsdom` |
| **Backend** | Node.js, Express.js (CommonJS), Socket.io, Prisma ORM, SQLite, `bcrypt`, `jsonwebtoken` |
| **Backend Testing** | Jest, Supertest, `socket.io-client`, Isolated Test SQLite Databases |

---

## Architecture

### System Architecture Diagram

```mermaid
flowchart LR
    subgraph Clients["Browser Clients (React + Vite)"]
        C1["User A (OWNER / EDITOR)"]
        C2["User B (EDITOR / VIEWER)"]
    end

    subgraph Backend["Node.js Backend Server (Port 5000)"]
        REST["Express REST API<br/>(/api/auth, /api/boards, /tasks)"]
        IO["Socket.io Server<br/>(authMiddleware + board:&lt;id&gt; rooms)"]
        STORE["In-Memory BoardStateStore<br/>(applyOperation + 2s Debounce + Write Lock)"]
        SVC["Prisma Services<br/>(authService, boardService, taskService)"]
    end

    DB[("SQLite Database<br/>(User, Board, BoardMember, Task)")]

    C1 -- "HTTP + Bearer JWT" --> REST
    C2 -- "HTTP + Bearer JWT" --> REST
    C1 <-- "WebSocket + JWT<br/>(ops, cursors, presence)" --> IO
    C2 <-- "WebSocket + JWT<br/>(ops, cursors, presence)" --> IO

    REST --> SVC
    REST -- "task:created/updated/deleted" --> IO
    IO --> STORE
    STORE -- "Debounced / On-Leave / Shutdown" --> SVC
    SVC --> DB
```

### Authentication & Authorization Flow

```
1. Register / Login (POST /api/auth/register or /api/auth/login)
   └─> Server hashes/verifies password with bcrypt & returns 7-day JWT + safe user (no passwordHash).
2. Frontend AuthContext & apiFetch
   └─> Stores JWT in memory + localStorage; attaches `Authorization: Bearer <token>` to all REST requests.
   └─> Any 401 response clears token and redirects to LoginPage.
3. Socket.io Handshake & Room Join
   └─> Client connects with `auth: { token, boardId }`.
   └─> `socketAuthMiddleware` verifies JWT signature/expiry and attaches server-verified `socket.user`.
   └─> On `board:join`, server checks `BoardMember` in SQLite; non-members are rejected.
   └─> On every edit operation, server re-verifies role (`OWNER` or `EDITOR`); `VIEWER` edits are rejected.
```

### Folder Structure

```
collabboard-ai/
├── README.md
├── .gitignore
├── backend/
│   ├── .env.example                       # PORT, DATABASE_URL, JWT_SECRET, CORS_ORIGIN
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma                  # User, Board, BoardMember, Task
│   │   └── migrations/                    # Versioned SQLite migrations
│   ├── scripts/
│   │   └── simulate-collab.js             # Two-user Socket.io CLI verification script
│   ├── src/
│   │   ├── app.js                         # Express app, CORS allowlist, JSON limits, routes
│   │   ├── server.js                      # HTTP + Socket.io server, JWT_SECRET check, graceful flush
│   │   ├── prisma.js                      # Shared PrismaClient
│   │   ├── controllers/                   # authController, boardController, taskController
│   │   ├── middleware/                    # auth.js, validation.js, errorHandler.js
│   │   ├── routes/                        # authRoutes.js, boardRoutes.js, taskRoutes.js
│   │   ├── services/                      # authService.js, boardService.js, taskService.js
│   │   └── socket/
│   │       ├── index.js                   # Socket.io server setup & CORS
│   │       ├── authMiddleware.js          # JWT handshake verification
│   │       ├── applyOperation.js          # Pure state reducer, sanitizer & LWW resolver
│   │       ├── boardStateStore.js         # Room cache, dedup, write mutex, retries, debounce
│   │       └── handlers.js                # Room lifecycle, presence, ops, cursor & security guards
│   └── tests/
│       ├── api.test.js                    # REST, Auth, RBAC & Sharing tests
│       ├── applyOperation.test.js         # Pure reducer, LWW & duplicate op tests
│       └── socket.test.js                 # Socket.io auth, sync, cursor & persistence tests
└── frontend/
    ├── vite.config.js                     # /api and /socket.io WebSocket proxy + Vitest config
    ├── package.json
    └── src/
        ├── App.jsx                        # Protected route gating & AuthProvider
        ├── App.css                        # Plain CSS styling
        ├── context/
        │   └── AuthContext.jsx            # Token & user session state
        ├── components/                    # Canvas, Toolbar, ColorPicker, StickyNote, TaskPanel,
        │                                  # TaskItem, StatusBadge, Header, ShareDialog
        ├── hooks/                         # useBoard, useBoardSocket, useTasks
        ├── pages/                         # LoginPage, RegisterPage, BoardsPage, Whiteboard
        └── utils/                         # api.js, socket.js, history.js, canvasRenderer.js, exportUtils.js
```

### Single-Server Limitation & Persistence Design
- **In-Memory Synchronization**: Active board states, online presence maps, and operation deduplication sets live inside single-process memory (`BoardStateStore`). Scaling horizontally across multiple Node.js instances requires sticky sessions plus a shared pub/sub and state backend (e.g., `@socket.io/redis-adapter` + Redis).
- **Debounced Persistence & Crash Behavior**: Edits persist to SQLite after a 2-second debounce, when the last user leaves a room, or on `SIGINT`/`SIGTERM` graceful shutdown. Writes are serialized per board via an in-flight write lock so older snapshots cannot overwrite newer edits, failed writes retry with exponential backoff, and `board:persisted` is emitted **only after** SQLite confirms the write. Ungraceful process kills (`SIGKILL`) inside the 2-second debounce window prior to `board:persisted` can lose unpersisted in-memory edits.

---

## Setup & Run Steps

### Prerequisites
- **Node.js** v18+
- **npm**

### 1. Backend Setup
```bash
cd backend
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npx prisma migrate dev
npm run dev                   # Starts HTTP + Socket.io server on http://localhost:5000
```
> **Note:** Set a strong `JWT_SECRET` (at least 16 characters) in `backend/.env`. Never commit `.env`.

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev                   # Starts Vite dev server on http://localhost:3000
```
Open **`http://localhost:3000`** in your browser.

---

## Demoing Real-Time Collaboration with Two Browsers

1. Start both the backend (`cd backend && npm run dev`) and frontend (`cd frontend && npm run dev`).
2. **Browser 1 (e.g., Chrome normal window)** at `http://localhost:3000`:
   - Click **Create one** to register **Alice** (`alice@demo.com`).
   - Create a board (e.g., `"Design Sprint"`). You are automatically its `OWNER`.
3. **Browser 2 (e.g., Chrome Incognito window or Firefox)** at `http://localhost:3000`:
   - Register **Bob** (`bob@demo.com`). Bob's dashboard shows zero boards initially.
4. **Share the Board from Browser 1**:
   - Inside Alice's board, click **`👥 Share`** in the header.
   - Enter `bob@demo.com`, choose **`EDITOR`** (or **`VIEWER`** to test read-only mode), and click **`Invite`**.
5. **Collaborate in Real Time**:
   - In Browser 2, click **`🔄 Refresh`** on Bob's dashboard and open the board under **Shared with Me**.
   - Draw shapes, add/drag/edit sticky notes, move your mouse cursor, and create/update tasks — both browsers synchronize immediately, show online user badges, and reflect live cursors.
   - Test **Local-Only Undo**: Draw a shape as Alice, draw a shape as Bob, then press `Ctrl+Z` in Alice's window — Alice's shape disappears without affecting Bob's shape.
   - Test **VIEWER Mode**: Change Bob's role to `VIEWER` in Alice's Share dialog and reload Bob's board — Bob's drawing tools, note editing, and task controls are disabled while still receiving Alice's live updates.

---

## How to Run Tests

### Backend Tests (Jest, Supertest & `socket.io-client`)
```bash
cd backend
npm test
```
Runs 3 test suites against isolated SQLite test databases:
- `tests/api.test.js`: Auth, JWT expiry, RBAC, board sharing, and REST CRUD.
- `tests/applyOperation.test.js`: Pure reducer operations, invalid op handling, LWW conflict resolution, and duplicate ID checks.
- `tests/socket.test.js`: Socket JWT handshake, `OWNER`/`EDITOR`/`VIEWER` enforcement, live sync, cursor spoofing guard, reconnection sync, and DB retries.

### Two-User Socket Simulation Script
```bash
cd backend
node scripts/simulate-collab.js
```

### Frontend Tests (Vitest & React Testing Library)
```bash
cd frontend
npm test
```

### Frontend Production Build
```bash
cd frontend
npm run build
```

---

## REST API Reference

All `/api/boards` and `/api/boards/:boardId/tasks` routes require `Authorization: Bearer <token>`.

### Auth (`/api/auth`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register user (`name`, `email`, `password`), issue 7d JWT; first user inherits legacy boards |
| `POST` | `/api/auth/login` | Public | Authenticate user (`email`, `password`), issue 7d JWT |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile (without `passwordHash`) |

### Boards & Sharing (`/api/boards`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/boards` | Authenticated | List all boards the user is a member of |
| `GET` | `/api/boards/shared` | Authenticated | List boards shared with the user (`EDITOR` / `VIEWER`) |
| `POST` | `/api/boards` | Authenticated | Create a new board (creator becomes `OWNER`) |
| `GET` | `/api/boards/:boardId` | `OWNER`, `EDITOR`, `VIEWER` | Get board details, canvas data, tasks, and members |
| `PUT` | `/api/boards/:boardId` | `OWNER`, `EDITOR` | Update board `name` or serialized `data` |
| `DELETE` | `/api/boards/:boardId` | `OWNER` | Delete board and cascade delete tasks/members |
| `GET` | `/api/boards/:boardId/members` | `OWNER`, `EDITOR`, `VIEWER` | List board members |
| `POST` | `/api/boards/:boardId/members` | `OWNER` | Invite existing user by `email` with `EDITOR` or `VIEWER` role |
| `PUT` | `/api/boards/:boardId/members/:userId` | `OWNER` | Update member role (`EDITOR` / `VIEWER`) |
| `DELETE` | `/api/boards/:boardId/members/:userId` | `OWNER` | Remove member by `userId` |

### Tasks (`/api/boards/:boardId/tasks`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/boards/:boardId/tasks` | `OWNER`, `EDITOR`, `VIEWER` | List all tasks on the board |
| `POST` | `/api/boards/:boardId/tasks` | `OWNER`, `EDITOR` | Create task and emit `task:created` to room |
| `GET` | `/api/boards/:boardId/tasks/:taskId` | `OWNER`, `EDITOR`, `VIEWER` | Get specific task |
| `PUT` | `/api/boards/:boardId/tasks/:taskId` | `OWNER`, `EDITOR` | Update task and emit `task:updated` to room |
| `DELETE` | `/api/boards/:boardId/tasks/:taskId` | `OWNER`, `EDITOR` | Delete task and emit `task:deleted` to room |

---

## Socket.io Event Contract

Connect with JWT in `handshake.auth.token` (or `Authorization: Bearer <token>`). Rooms follow `board:<id>`.

| Event | Direction | Required Role | Payload | Behavior |
|---|---|---|---|---|
| `board:join` | Client $\rightarrow$ Server | Member (`OWNER`/`EDITOR`/`VIEWER`) | `{ boardId }` | Verifies membership, joins `board:<id>`, returns/emits full `board:state` & broadcasts `presence:update`. |
| `board:leave` | Client $\rightarrow$ Server | Member | `{ boardId }` | Leaves room, updates `presence:update`, flushes DB if last user leaves. |
| `board:state` | Server $\rightarrow$ Client | — | `{ boardId, role, state, revision, users }` | Full in-memory board state sent on join or reconnect. |
| `presence:update` | Server $\rightarrow$ Room | — | `{ boardId, users }` | Deduplicated list of online members (`id`, `name`, `email`, `role`). |
| `shape:add` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, shape }` | Adds shape (`pen`, `line`, `rectangle`, `ellipse`, `eraser`). |
| `shape:update` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, shapeId, updates }` | Updates shape fields (LWW by `timestamp`). |
| `shape:remove` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, shapeId }` | Deletes shape by `shapeId`. |
| `note:add` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, note }` | Adds sticky note. |
| `note:update` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, noteId, updates }` | Updates note text, color, or coordinates (LWW by `timestamp`). |
| `note:remove` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp, noteId }` | Deletes sticky note by `noteId`. |
| `board:clear` | Client $\leftrightarrow$ Room | `OWNER`, `EDITOR` | `{ id, boardId, timestamp }` | Clears all shapes while preserving sticky notes. |
| `cursor:move` | Client $\leftrightarrow$ Room | Member | `{ boardId, x, y }` | Ephemeral cursor broadcast; server stamps verified `userId` & `name`. |
| `board:persisted` | Server $\rightarrow$ Room | — | `{ boardId, revision, persistedAt }` | Sent **only after** SQLite confirms write. |
| `board:persist_error` | Server $\rightarrow$ Room | — | `{ boardId, error, attempt }` | Sent on DB error while exponential backoff retry runs. |
| `task:created` | Server $\rightarrow$ Room | *(Server-only)* | `{ boardId, task }` | Emitted after REST `POST` succeeds (client socket emits rejected). |
| `task:updated` | Server $\rightarrow$ Room | *(Server-only)* | `{ boardId, task }` | Emitted after REST `PUT` succeeds (client socket emits rejected). |
| `task:deleted` | Server $\rightarrow$ Room | *(Server-only)* | `{ boardId, taskId }` | Emitted after REST `DELETE` succeeds (client socket emits rejected). |

---

## Roadmap

### Version 3: AI-Powered Workspace & Production Deployment
- **AI Features**:
  - **Whiteboard-to-Tasks Extraction**: Analyze sticky notes and diagram text on a board to auto-generate prioritized tasks in the Task Side Panel.
  - **AI Brainstorming & Note Clustering**: Generate grouped sticky notes from a prompt and summarize sprawling boards into structured action items.
  - **Natural Language Diagramming & Shape Cleanup**: Prompt-to-flowchart generation and automatic conversion of rough freehand strokes into clean geometric shapes.
- **Production Deployment & Scaling**:
  - Migrate database provider from SQLite to managed **PostgreSQL** via Prisma.
  - Add **`@socket.io/redis-adapter`** and Redis state synchronization for multi-instance horizontal scaling.
  - Containerize with **Docker / Docker Compose**, serve frontend static assets behind HTTPS/reverse proxy (Nginx / Caddy), and configure CI/CD pipelines running Jest, Vitest, and build checks on pull requests.

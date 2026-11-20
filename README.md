# CollabBoard AI

CollabBoard AI is a fast, interactive digital whiteboard and task workspace designed for brainstorming, visual planning, and agile task tracking.

Built as **Version 1 (Single User)**, it provides an offline-friendly, high-performance canvas engine built directly on the **HTML5 Canvas API** (no heavy third-party drawing libraries), combined with draggable rich sticky notes, a structured task side panel, debounced autosaving, and full undo/redo history.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture & Data Flow](#architecture--data-flow)
  - [Folder Structure](#folder-structure)
  - [Data Flow](#data-flow)
- [Setup & Run Steps](#setup--run-steps)
  - [Prerequisites](#prerequisites)
  - [Backend Setup](#1-backend-setup)
  - [Frontend Setup](#2-frontend-setup)
- [How to Run Tests](#how-to-run-tests)
  - [Backend Test Suite](#backend-test-suite)
  - [Frontend Test Suite](#frontend-test-suite)
- [REST API Reference](#rest-api-reference)
  - [Boards Endpoints (`/api/boards`)](#boards-endpoints-apiboards)
  - [Tasks Endpoints (`/api/boards/:boardId/tasks`)](#tasks-endpoints-apiboardsboardidtasks)
- [Roadmap](#roadmap)
  - [Version 2: Real-Time Collaboration & Auth](#version-2-real-time-collaboration--authentication)
  - [Version 3: AI-Powered Workspace](#version-3-ai-powered-workspace)

---

## Features

### 🎨 Whiteboard & Canvas Engine
- **Pure HTML5 Canvas 2D API**: Fast, lightweight drawing without canvas frameworks (no Fabric.js, Konva, or Paper.js).
- **Drawing Tools**: Freehand pen, line, rectangle, ellipse, and eraser.
- **Single-Click Dot Support**: Clicking without dragging renders precision dots and points.
- **Customization**:
  - Palette color picker with preset swatches and custom HTML5 color picker.
  - Variable stroke widths (2px, 4px, 8px, 14px).
  - Clear canvas with undo protection.
- **High-DPI / Retina Crispness**: Handles `window.devicePixelRatio` scaling so strokes remain tack-sharp.
- **Window Resizing**: Integrated `ResizeObserver` automatically recalibrates dimensions without distorting or blurring vector strokes.

### 📝 Draggable Sticky Notes
- Rendered on a responsive DOM overlay positioned above the canvas.
- **Drag-to-Move**: Intuitive pointer drag tracking across the whiteboard surface.
- **Inline Editing**: Live editable `<textarea>` synced into the board state.
- **Color Swatches**: Pastel Yellow, Pink, Blue, Green, and Orange themes.
- **Integrated State**: Notes are versioned and stored in the exact same state array as drawing strokes.

### 📋 Task Side Panel
- Dedicated collapsible workspace side panel for agile task management.
- **Task CRUD**: Add tasks with priority (`LOW`, `MEDIUM`, `HIGH`) and title, inline title editing, and deletion.
- **Quick Status Transitions**: Dropdown to shift tasks between `TODO`, `IN_PROGRESS`, and `DONE`.
- **Status Filter Tabs**: Filter tasks with real-time counters (`ALL`, `TODO`, `IN_PROGRESS`, `DONE`).
- **Status & Priority Badges**: Reusable, color-coded visual badges.

### ⏱️ Dual-Stack History & Debounced Autosave
- **Pure Logic History (`src/utils/history.js`)**: Isolated two-stack (`undoStack`, `redoStack`) manager with zero React dependencies.
- **Keyboard Shortcuts**: `Ctrl+Z` (or `Cmd+Z`) for undo, `Ctrl+Y` / `Ctrl+Shift+Z` for redo.
- **2-Second Debounced Autosave**: Changes to shapes or notes trigger an automatic background save with visual status cues (`✓ Saved`, `⏳ Saving...`, `● Unsaved`, `⚠️ Error`).
- **Unmount Protection**: Automatically flushes pending unsaved changes when navigating back to the dashboard.
- **PNG Export**: Exports the entire board as a high-resolution PNG image, automatically rendering vector shapes and sticky notes with multi-line word wrapping.

### 🗂️ Board Management Dashboard
- Create, rename, delete, and switch between multiple whiteboards with dedicated loading and error states.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite, Plain CSS (zero CSS framework overhead) |
| **Frontend Testing** | Vitest, React Testing Library, jsdom |
| **Backend** | Node.js, Express.js (CommonJS), Prisma ORM, SQLite |
| **Backend Testing** | Jest, Supertest, Isolated Test SQLite Database |

---

## Architecture & Data Flow

### Folder Structure

```
collabboard-ai/
├── README.md                          # Root project documentation
├── .gitignore                         # Project-wide ignore rules
│
├── backend/                           # Express + Prisma + SQLite Backend
│   ├── .env                           # Local environment config (gitignored)
│   ├── .env.example                   # Sample environment configuration
│   ├── package.json                   # Dependencies and scripts
│   ├── README.md                      # Backend setup and API guide
│   ├── prisma/
│   │   ├── schema.prisma              # Database schema (Board & Task models)
│   │   └── migrations/                # Versioned SQL migrations
│   ├── src/
│   │   ├── app.js                     # Express app setup, CORS, route registration
│   │   ├── server.js                  # Server entry point with graceful shutdown
│   │   ├── prisma.js                  # Shared PrismaClient singleton
│   │   ├── routes/
│   │   │   ├── boardRoutes.js         # Routes for /api/boards
│   │   │   └── taskRoutes.js          # Nested routes for /api/boards/:boardId/tasks
│   │   ├── controllers/
│   │   │   ├── boardController.js     # Request/response handling for boards
│   │   │   └── taskController.js      # Request/response handling for tasks
│   │   ├── services/
│   │   │   ├── boardService.js        # Prisma DB queries for boards (isolated)
│   │   │   └── taskService.js         # Prisma DB queries for tasks (isolated)
│   │   └── middleware/
│   │       ├── validation.js          # Input validation & integer param checks
│   │       └── errorHandler.js        # Centralized HTTP error handler
│   └── tests/
│       └── api.test.js                # Jest + Supertest suite (11 integration tests)
│
└── frontend/                          # React + Vite + Plain CSS Frontend
    ├── index.html                     # HTML entry point
    ├── vite.config.js                 # Vite & Vitest configuration
    ├── package.json                   # Dependencies and test scripts
    ├── src/
    │   ├── main.jsx                   # React root mount
    │   ├── App.jsx                    # Root view controller (Boards vs Whiteboard)
    │   ├── App.css                    # Plain CSS styling for entire application
    │   ├── index.css                  # Base layout resets
    │   ├── pages/
    │   │   ├── BoardsPage.jsx         # Board list dashboard (create, rename, delete)
    │   │   └── Whiteboard.jsx         # Main canvas & task workspace container
    │   ├── components/
    │   │   ├── Canvas.jsx             # HTML5 Canvas with pointer events & DPI scaling
    │   │   ├── Toolbar.jsx            # Tool selector, stroke widths, undo/redo
    │   │   ├── ColorPicker.jsx        # Palette swatches + custom color picker
    │   │   ├── StickyNote.jsx         # Draggable sticky note with inline text edit
    │   │   ├── TaskPanel.jsx          # Task sidebar with filter tabs and add form
    │   │   ├── TaskItem.jsx           # Individual task card with status/priority
    │   │   ├── StatusBadge.jsx        # Semantic color-coded badges
    │   │   ├── Header.jsx             # Navigation bar, title rename, autosave indicator
    │   │   └── __tests__/             # Component tests (Toolbar, Note, Task, Badge)
    │   ├── hooks/
    │   │   ├── useBoard.js            # Board loader, history, debounced autosave
    │   │   └── useTasks.js            # Task CRUD operations & status filtering
    │   ├── utils/
    │   │   ├── history.js             # Pure JS dual-stack undo/redo logic
    │   │   ├── canvasRenderer.js      # 2D canvas drawing routines (shapes & notes)
    │   │   ├── exportUtils.js         # High-resolution PNG generator
    │   │   └── __tests__/             # Pure logic tests for history.js
    │   └── test/
    │       └── setup.js               # Jest DOM setup for Vitest
```

### Data Flow

```
+------------------------------------------------------------------------------------+
|                                    FRONTEND                                        |
|                                                                                    |
|  [ User Drawing / Sticky Notes ]                                                   |
|                │                                                                   |
|                ▼                                                                   |
|       [ Canvas.jsx / PointerEvents ]                                               |
|                │ (commits completed shape)                                         |
|                ▼                                                                   |
|         [ useBoard.js ] <───────> [ history.js ] (Pure dual-stack undo/redo)       |
|                │                                                                   |
|                │ (2-second debounce timer)                                         |
|                ▼                                                                   |
|       PUT /api/boards/:id { data: JSON.stringify({ shapes, notes }) }              |
+----------------┼-------------------------------------------------------------------+
                 │ HTTP REST (JSON)
+----------------┼-------------------------------------------------------------------+
|                ▼                   BACKEND                                         |
|    [ routes/boardRoutes.js ]                                                       |
|                │ (validation.js middleware)                                        |
|                ▼                                                                   |
|  [ controllers/boardController.js ]                                                |
|                │ (parses request & handles HTTP responses)                         |
|                ▼                                                                   |
|    [ services/boardService.js ]                                                    |
|                │ (isolated database queries)                                       |
|                ▼                                                                   |
|    [ prisma.js (Prisma Client) ] ─────────> [ SQLite Database (dev.db) ]           |
+------------------------------------------------------------------------------------+
```

---

## Setup & Run Steps

### Prerequisites
- **Node.js** (v18.x or later recommended)
- **npm** (bundled with Node.js)

---

### 1. Backend Setup

1. Open a terminal and navigate to `backend/`:
   ```bash
   cd backend
   ```
2. Create your `.env` configuration:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*
3. Install dependencies:
   ```bash
   npm install
   ```
4. Run Prisma database migrations to create the local SQLite database:
   ```bash
   npx prisma migrate dev --name init
   ```
5. Start the backend development server:
   ```bash
   npm run dev
   ```
   *The backend will start on **`http://localhost:5000`**.*

---

### 2. Frontend Setup

1. Open a new terminal window and navigate to `frontend/`:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
4. Open your browser and navigate to **`http://localhost:3000`**.

---

## How to Run Tests

### Backend Test Suite
The backend test suite uses **Jest** and **Supertest** running against an isolated SQLite test database (`test.db`) to verify board and task CRUD, validation rules, 404s, and cascading deletions:

```bash
cd backend
npm test
```

### Frontend Test Suite
The frontend test suite uses **Vitest** and **React Testing Library** in a `jsdom` environment to verify pure history logic and all individual UI components:

```bash
cd frontend
npm test
```

### Production Build Verification
To ensure all frontend modules bundle cleanly for production:

```bash
cd frontend
npm run build
```

---

## REST API Reference

All requests and responses use `Content-Type: application/json`.

### Boards Endpoints (`/api/boards`)

| Method | Endpoint | Description | Request Body | Success Response |
|---|---|---|---|---|
| `GET` | `/api/boards` | List all boards with child tasks | *None* | `200 OK` (Array of Board objects) |
| `POST` | `/api/boards` | Create a new board | `{ "name": "Sprint 1", "data": "{...}" }` | `201 Created` (Created Board object) |
| `GET` | `/api/boards/:boardId` | Get board by ID with tasks | *None* | `200 OK` (Board object) / `404 Not Found` |
| `PUT` | `/api/boards/:boardId` | Update board name or canvas data | `{ "name"?: string, "data"?: string }` | `200 OK` (Updated Board object) |
| `DELETE` | `/api/boards/:boardId` | Delete board & cascade delete tasks | *None* | `204 No Content` |

### Tasks Endpoints (`/api/boards/:boardId/tasks`)

| Method | Endpoint | Description | Request Body | Success Response |
|---|---|---|---|---|
| `GET` | `/api/boards/:boardId/tasks` | List all tasks on a board | *None* | `200 OK` (Array of Task objects) |
| `POST` | `/api/boards/:boardId/tasks` | Create task on board | `{ "title": "Setup", "priority": "HIGH", "status": "TODO" }` | `201 Created` (Created Task object) |
| `GET` | `/api/boards/:boardId/tasks/:taskId` | Get specific task | *None* | `200 OK` (Task object) / `404 Not Found` |
| `PUT` | `/api/boards/:boardId/tasks/:taskId` | Update title, priority, or status | `{ "title"?: string, "status"?: string, "priority"?: string }` | `200 OK` (Updated Task object) |
| `DELETE` | `/api/boards/:boardId/tasks/:taskId` | Delete task | *None* | `204 No Content` |

---

## Roadmap

### Version 2: Real-Time Collaboration & Authentication
- **User Authentication & Authorization**:
  - Secure session/JWT-based authentication (Sign up, Login, OAuth2 via Google/GitHub).
  - Multi-tenant workspaces with role-based access control (Viewer, Editor, Owner).
- **Real-Time Collaboration with Socket.io**:
  - Live multi-user cursor tracking with personalized color avatars.
  - Conflict-free collaborative drawing using Operational Transformation (OT) or CRDTs (Yjs / Automerge).
  - Broadcast room events for instantaneous shape placement, sticky note edits, and task updates.
  - Real-time presence indicators ("Alice is drawing...", "Bob is editing Task 3").

### Version 3: AI-Powered Workspace
- **Smart Shape Recognition**:
  - Convert hand-drawn rough strokes into geometric shapes (perfect circles, rectangles, straight arrows).
- **AI Brainstorming & Sticky Note Expansion**:
  - "Generate ideas": Prompt an AI assistant to cluster sticky notes or populate mind-maps from a topic.
  - Automatic note summarization and categorization into themes or Kanban columns.
- **Natural Language Diagram Generation**:
  - Prompt-to-diagram (e.g., *"Generate a microservices architecture diagram with an API Gateway, Auth Service, and Payment DB"*).
- **Whiteboard-to-Tasks Extraction**:
  - One-click analysis of sticky notes on the canvas to auto-generate actionable items in the Task Side Panel.

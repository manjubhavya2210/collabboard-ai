# CollabBoard AI

**A collaborative workspace for visual planning, brainstorming, and task management.**

CollabBoard AI is a full-stack web application that gives teams a shared space to organize ideas and work together. Users can create whiteboards, draw diagrams, add sticky notes, manage tasks, and see changes made by other collaborators in real time.

Version 2 introduced user authentication, board sharing, role-based permissions, and real-time collaboration. **Version 3** added Google Gemini Free Tier AI workflows (`@google/genai` — Summary, Sticky-Note Grouping, Task Generation, Natural-Language Diagrams, and Brainstorming Assistant) plus My Profile & Account Management and the SaaS Workspace UI. **Version 4.0 (Final Edition)** upgrades CollabBoard AI into a complete collaborative project workspace with real-time notifications, persistent board activity tracking, starter board templates, advanced task management (assignees, due dates, overdue flags, search/filters, and drag-and-drop Kanban board), and a live database-backed analytics dashboard.

## Features

### Interactive Whiteboard
- Draw using freehand, line, rectangle, ellipse, and eraser tools.
- Customize drawing colors and stroke widths.
- Move around and resize the canvas with responsive, high-resolution rendering.
- Undo and redo drawing actions.
- Export the whiteboard as a PNG image.

### Sticky Notes
- Create, edit, move, and delete sticky notes.
- Choose different colors to organize ideas.
- See changes made by other collaborators without refreshing the page.

### Task Management & Kanban Board (V4.0)
- Create, update, and delete tasks with statuses (`TODO`, `IN_PROGRESS`, `DONE`) and priorities (`LOW`, `MEDIUM`, `HIGH`).
- Assign tasks strictly to valid board members (`assigneeId`), attach due dates (`dueDate`), and automatically highlight overdue open tasks.
- Switch seamlessly between the task sidebar and a full drag-and-drop **Kanban Board** (`To Do`, `In Progress`, `Done`) with completion percentage tracking.
- Search tasks by title, filter by status/priority/assignee, and sort by newest, due date, or priority.
- Keep task updates synchronized in real time across collaborators via Socket.io.

### Smart Notifications & `@mentions` (V4.0)
- Persistent notifications stored in SQLite and delivered instantaneously via Socket.io (`notification:new`).
- Automatically notifies users on board sharing (`BOARD_SHARED`), role updates (`ROLE_CHANGED`), task assignment (`TASK_ASSIGNED`), assigned task edits (`TASK_UPDATED`), and `@name`/`@email` mentions in tasks or sticky notes (`MENTION`).
- Header notification bell with live unread badge, All/Unread filter tabs, single/bulk mark-as-read actions, deduplication, and click-through board navigation.

### Persistent Board Activity Tracking (V4.0)
- Chronological per-board timeline recording board creation, sharing/role updates, sticky-note edits, drawing insertions, AI content insertions, and task lifecycle changes.
- Accessible directly inside the **Activity** tab of the whiteboard sidebar with member-only RBAC, pagination (`limit`/`offset`), and live `board:activity` streaming.

### Board Templates (V4.0)
- Launch ready-made workspaces with pre-populated canvas diagrams, sticky notes, and starter tasks across 6 categories: **Project Planning**, **Software Development**, **Agile Sprint Planning**, **Brainstorming**, **Study Planner**, and **Personal Task Management**.
- Includes live template preview and editable board naming while leaving blank-board creation and existing boards untouched.

### Workspace Analytics Dashboard (V4.0)
- Live SQLite metrics strictly scoped to the authenticated user's authorized boards: Total Boards (owned/shared), Total Tasks, Completed, Pending, Overdue, Completion Percentage, 7-day Activity Over Time chart, Per-Board Activity stats, and Member Contributions.

### Authentication and Board Sharing
- Register and log in securely.
- Passwords are protected using bcrypt hashing.
- JWT-based authentication for protected resources.
- Share boards with existing registered users.
- Assign permissions based on three roles:

| Role | Permissions |
|---|---|
| OWNER | Manage the board, edit content, delete the board, and manage members. |
| EDITOR | Create and modify drawings, notes, and tasks. |
| VIEWER | View board content and receive live updates without making changes. |

Permissions are checked on the backend as well as in the frontend, so restricted users cannot bypass access controls through direct API or socket requests.

### Real-Time Collaboration
- Multiple users can work on the same board simultaneously.
- Drawing and sticky-note changes appear across connected browsers.
- Live cursors display collaborator names.
- Online presence shows who is currently viewing a board.
- Reconnection automatically restores the board session and synchronizes state.
- Duplicate operations are prevented, and supported concurrent updates use timestamp-based conflict resolution.
- Task changes are broadcast to other collaborators.

### Account Management & My Profile (V3.5)
- Initials avatar dropdown menu displaying only the logged-in user's name, **Account Settings** (`/profile`), and **Log Out** (without exposing email addresses inside the dropdown).
- Dedicated **My Profile & Account** page (`/profile`) to update your display name, view your read-only registered email, change your password (requiring current password verification), and permanently delete your account (`DELETE` + password confirmation).
- Changing your password increments `User.tokenVersion` so older JWT sessions and active Socket.io connections are invalidated immediately while refreshing the current browser session.
- Account deletion executes transactionally in Prisma, disconnecting active Socket.io sessions and cleaning up owned boards, tasks, and memberships.
- Login and registration forms include show/hide password controls and consistent frontend/backend validation.

### AI Board Summarization (V3.1)
- Analyze real board content: board name, canvas shapes, sticky notes, and database tasks (including `TODO`, `IN_PROGRESS`, `DONE` statuses and `LOW`, `MEDIUM`, `HIGH` priorities).
- Accessible from the **✨ AI Assistant ▾** dropdown (**✨ AI Summary**) in the whiteboard header for `OWNER`, `EDITOR`, and `VIEWER` roles.
- Produces a structured overview with `summary`, `keyIdeas`, `completedTasks`, `pendingTasks`, and `suggestedNextSteps`.
- Supports one-click regeneration, loading indicators, and clear error states when the API is unconfigured or unavailable.

### AI Sticky-Note Grouping (V3.2)
- Analyzes non-blank sticky notes on the current board (including live Socket.io edits) and suggests thematic groups with a group name, short description, and matching notes.
- Accessible from the **✨ AI Assistant ▾** dropdown (**🗂️ Group Sticky Notes**) in the whiteboard header for `OWNER`, `EDITOR`, and `VIEWER` roles.
- **Suggestion-only behavior:** Generating groups never moves, edits, deletes, persists, or broadcasts board sticky notes.
- Places any ungrouped valid notes under **Ungrouped** so every non-blank sticky note is accounted for cleanly.
- Detects edits or deletions made to sticky notes while results are open and prompts the user to regenerate stale suggestions.

#### Example Grouping Input and Output
- **Notes on board:** `"Improve login security"`, `"Add password reset"`, `"Implement two-factor authentication"`, `"Design dashboard"`, `"Improve dashboard navigation"`, `"Add dashboard analytics"`, `"Buy snacks"`.
- **Suggested groups:**
  - *Authentication and Security*: `"Improve login security"`, `"Add password reset"`, `"Implement two-factor authentication"`
  - *Dashboard Improvements*: `"Design dashboard"`, `"Improve dashboard navigation"`, `"Add dashboard analytics"`
  - *Ungrouped*: `"Buy snacks"`

### AI Task Generation (V3.3)
- Generates actionable task suggestions (`title`, `priority`, `reason`) from board shapes, sticky notes, and existing tasks via **✅ Generate Tasks** inside the **✨ AI Assistant ▾** header menu.
- **Suggestion-only preview:** `OWNER`, `EDITOR`, and `VIEWER` can generate and review task suggestions without writing anything to SQLite automatically.
- **Role-enforced saving:** `OWNER` and `EDITOR` can adjust priority and add individual tasks directly via the existing `POST /api/boards/:boardId/tasks` endpoint (with Socket.io `task:created` sync); `VIEWER` add controls remain disabled.
- Deduplicates generated suggestions against existing board tasks and detects sticky-note or drawing changes while suggestions are open.

### Natural-Language Diagram Generation (V3.4)
- Converts plain-English prompts into Flowchart or Architecture diagrams with Horizontal or Vertical layouts via the **✨ AI Assistant ▾** header menu.
- Enforces diagram safety bounds (up to 12 nodes and 18 connections, validated endpoints, and safe canvas coordinates).
- **Preview before insertion:** Renders a miniature `<canvas>` preview first without altering the board; users can edit their prompt or regenerate before clicking **Insert onto Board**.
- **Atomic Undo & Live Collaboration:** For `OWNER` and `EDITOR`, inserting renders labeled rectangles, ellipses, and arrowed connectors natively on the canvas, syncs over Socket.io (`shape:add`), exports cleanly to PNG, and reverts as a single Undo/Redo batch (`VIEWER` can preview only).

### AI Brainstorming Assistant & SaaS Workspace UI (V3.5)
- Accessible from the unified **✨ AI Assistant ▾** dropdown menu inside the streamlined whiteboard header alongside Summary, Grouping, Task Generation, and Diagram Generation.
- Generates categorized **Creative Ideas**, **Suggested Improvements**, and **Potential Solutions** based on live board content and an optional follow-up brainstorming prompt (`focusPrompt`).
- Lets `OWNER` and `EDITOR` select useful suggestions with checkboxes and add them directly onto the whiteboard as color-coded sticky notes (synced via Socket.io `note:add`); `VIEWER` users can brainstorm and review ideas read-only.
- **SaaS Dashboard & Whiteboard Redesign:** Modern Navy/Indigo/Blue/Teal palette with sticky navbar, hero stats strip, instant board search/filtering, uniform board cards, compact grouped toolbar, and responsive layouts.

---

## Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React 18.3.1, Vite 6.4.6, CSS |
| Backend | Node.js, Express 4.21.1 |
| Database | SQLite |
| ORM | Prisma 5.22.0 |
| Real-Time Communication | Socket.io 4.8.4 |
| Authentication | JWT, bcrypt |
| AI Integration | Google Gen AI SDK (`@google/genai`) |
| Drawing | HTML5 Canvas API |
| Backend Testing | Jest, Supertest |
| Frontend Testing | Vitest, React Testing Library, jsdom |

---

## Application Architecture

CollabBoard AI uses a client-server architecture. The frontend communicates with the backend through REST APIs for regular operations and Socket.io for real-time collaboration.

```mermaid
flowchart TD
    A["React Frontend"] --> B["Express REST API"]
    A <-->|"Socket.io"| C["Socket.io Server"]
    B --> D["Prisma ORM"]
    C --> E["Board State Store"]
    E --> D
    D --> F[("SQLite Database")]
```

### How It Works

1. **Frontend:** React handles the interface, whiteboard, sticky notes, tasks, and user sessions.
2. **Backend:** Express manages API requests, authentication, validation, and access permissions.
3. **Database:** Prisma handles communication with SQLite and stores users, boards, memberships, and tasks.
4. **Real-time layer:** Socket.io manages board updates, cursor movements, online presence, and collaboration between users.

### Authentication and Access Control

1. Users register or log in through the authentication API.
2. Passwords are hashed or verified using bcrypt.
3. The backend issues a JWT after successful authentication.
4. The frontend uses the token for protected API requests and socket connections.
5. The backend verifies board membership before allowing users to access shared boards.
6. Each write operation is checked against the user's role.

---

## Project Structure

```text
collabboard-ai/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── scripts/
│   ├── src/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   └── socket/
│   └── tests/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── pages/
│   │   └── utils/
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

---

## Data Persistence and Scalability

To support real-time collaboration, active board data is maintained in server memory while changes are saved to SQLite.

The application includes:

- Automatic database updates after a two-second debounce.
- Persistence when the last user leaves a board.
- Database flushing during graceful server shutdown.
- Serialized writes to prevent older board states from overwriting newer ones.
- Retry handling for failed database writes.

**Current limitation:** The synchronization system is designed for a single backend instance. If the server stops unexpectedly before pending changes are saved, those in-memory changes may be lost.

Supporting multiple backend instances would require shared state and communication, such as Redis and the Socket.io Redis adapter.

---

## Getting Started

### Prerequisites

- Node.js 18 or later
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/manjubhavya2210/collabboard-ai.git
cd collabboard-ai
```

### 2. Set up the backend

```bash
cd backend
npm install
```

Create a `.env` file from the example:

**PowerShell:**

```powershell
Copy-Item .env.example .env
```

Add the following configuration to `backend/.env`:

```env
PORT=5000
DATABASE_URL="file:./dev.db"
JWT_SECRET="your-strong-secret"
CORS_ORIGIN="http://localhost:3000"
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-3.5-flash-lite"
```

Replace the JWT secret and `GEMINI_API_KEY` with your private values from Google AI Studio (`GEMINI_MODEL` defaults to `gemini-3.5-flash-lite` if omitted, and can also be switched to another free-tier Flash model such as `gemini-3.8-flash`). Do not commit your `.env` file or expose `GEMINI_API_KEY` to the frontend.

Initialize the database:

```bash
npx prisma migrate dev
```

Start the backend:

```bash
npm run dev
```

Backend URL: `http://localhost:5000`

### 3. Set up the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:3000`

Open the frontend URL in your browser to use the application.

---

## Trying Real-Time Collaboration

You can test collaboration using two browser sessions.

1. Start the backend and frontend.
2. Open the application in a normal browser window.
3. Register the first user and create a board. This user becomes the OWNER.
4. Open another browser or an incognito window.
5. Register a second user.
6. From the owner's board, open the Share dialog.
7. Invite the second user using their registered email address.
8. Assign the EDITOR or VIEWER role.
9. Open the shared board from the second user's dashboard.

Try drawing shapes, editing sticky notes, moving cursors, and updating tasks. Changes should appear in both browser sessions.

You can also test VIEWER access to confirm that users with this role can see live updates but cannot modify the board.

---

## Authentication and Security

The application includes validation and access controls at both the frontend and backend levels.

### Registration Validation

| Field | Requirements |
|---|---|
| Name | 3–30 characters; letters, spaces, hyphens, and apostrophes |
| Email | Valid email format, normalized to lowercase |
| Password | 8–64 characters, with at least one letter and one number |
| Confirm Password | Must match the password |

Duplicate email addresses are rejected.

### Login Protection

- Password verification using bcrypt.
- JWT authentication.
- Generic invalid-credentials responses.
- Login rate limiting of 15 attempts per 15-minute window per IP address.
- HTTP `429` responses when the rate limit is exceeded.

The current rate limiter uses in-memory storage. Its counters reset when the backend restarts and are not shared across multiple server instances.

Other protections include authenticated socket connections, board membership verification, role-based write permissions, and protected API routes.

### AI Security and Guardrails

- **Server-only API key:** `GEMINI_API_KEY` is read exclusively in the backend and is never returned to the frontend or logged.
- **Free-tier privacy notice:** The UI displays a clear privacy notice near the AI buttons and inside the AI modals explaining that board content is sent to Google Gemini and free-tier content may be used to improve Google's products, advising users not to enter private or sensitive information.
- **Membership & RBAC:** Only authenticated board members (`OWNER`, `EDITOR`, or `VIEWER`) can generate AI summaries, sticky-note grouping suggestions, task previews, or diagram previews; non-members receive `403 Forbidden`, and only `OWNER` / `EDITOR` can save generated tasks or insert diagrams onto the board.
- **Prompt injection & response validation:** User-authored content is wrapped inside `<BOARD_DATA>` (V3.1, V3.3 & V3.5), `<STICKY_NOTES_DATA>` (V3.2), `<USER_DIAGRAM_PROMPT>` (V3.4), or `<BRAINSTORM_PROMPT>` (V3.5) delimiters and treated strictly as untrusted data. All returned sticky-note IDs, task enums/lengths, diagram nodes/edges/coordinates, and brainstorming titles/details are validated on the backend, and AI output is rendered strictly as plain text (or safely clipped canvas text).
- **Payload bounds & rate limiting:** Board payloads sent to Gemini are bounded (capped at 50 non-blank sticky notes, 400 chars per note, and 12,000 serialized characters; V3.2 & V3.3 reject oversized requests instead of silently dropping notes). All V3 AI endpoints share a per-user AI rate limiter (10 requests per 15-minute window) and an application-wide AI rate limiter (15 requests per 1-minute window). Both rate limiters use **in-memory storage**, meaning their counters reset on server restart and apply **only to a single server instance**.
- **Resilient error handling:** Missing `GEMINI_API_KEY` returns `503`, timeouts return `504`, invalid/empty board content returns `400`, and quota exhaustion / upstream overload returns user-friendly messages such as `"AI is busy. Please try again later."`.

---

## Testing

Automated tests are included for both the backend and frontend.

### Backend Tests

```bash
cd backend
npm test
```

These tests cover authentication, API operations, profile/account security (`tests/profileAccount.test.js`), V4.0 notifications/activity/templates/tasks/analytics (`tests/v4Features.test.js`), board sharing, permissions, socket communication, operation handling, persistence behavior, AI board summarization (`tests/aiSummary.test.js`), AI sticky-note grouping (`tests/aiGrouping.test.js`), AI task generation (`tests/aiTaskGeneration.test.js`), AI diagram generation (`tests/aiDiagram.test.js`), and AI brainstorming (`tests/aiBrainstorm.test.js`, with `@google/genai` mocked so no external or paid API calls are made).

### Frontend Tests

```bash
cd frontend
npm test
```

These tests cover authentication forms, user sessions, `/profile` account management (`ProfilePage.test.jsx`), V4.0 notifications/templates/analytics/Kanban/activity (`V4Features.test.jsx`), URL routing, dashboard search/cards (`BoardsPage.test.jsx`), socket behavior, real-time updates, presence, cursors, viewer permissions, and the AI modals (`AISummaryModal.test.jsx`, `AIGroupNotesModal.test.jsx`, `AIGenerateTasksModal.test.jsx`, `AIDiagramModal.test.jsx`, and `AIBrainstormModal.test.jsx`).

### Production Build

```bash
cd frontend
npm run build
```

This generates the optimized production files in the `frontend/dist` directory.

### Latest Verified Results

| Verification | Result |
|---|---|
| Backend test suites | 10 passed |
| Backend tests | 65 passed |
| Frontend test files | 22 passed |
| Frontend tests | 73 passed |
| Production build | Successful |
| Two-browser collaboration | Verified (V2/V3 baseline) |

---

## REST API Reference

Protected endpoints require a valid JWT:

```http
Authorization: Bearer <token>
```

### Authentication

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register a new user |
| POST | `/api/auth/login` | Public | Log in |
| GET | `/api/auth/me` | Authenticated | Get current user information |

### User Profile & Account (V3.5)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/users/me` | Authenticated | Get current user's profile (`id`, `name`, `email`, `createdAt`) |
| PATCH | `/api/users/me` | Authenticated | Update display name (email remains read-only; emits live name update) |
| PUT | `/api/users/me/password` | Authenticated | Change password with current password check; increments `tokenVersion` and revokes old sessions |
| DELETE | `/api/users/me` | Authenticated | Permanently delete account (`password` + `DELETE` confirmation) and owned boards/tasks |

### Boards

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/boards` | Authenticated | List accessible boards |
| GET | `/api/boards/shared` | Authenticated | List shared boards |
| POST | `/api/boards` | Authenticated | Create a board |
| GET | `/api/boards/:boardId` | Board member | Get board details |
| PUT | `/api/boards/:boardId` | OWNER, EDITOR | Update board |
| DELETE | `/api/boards/:boardId` | OWNER | Delete board |

### Board Members

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/boards/:boardId/members` | Board member | List members |
| POST | `/api/boards/:boardId/members` | OWNER | Invite a member |
| PUT | `/api/boards/:boardId/members/:userId` | OWNER | Change member role |
| DELETE | `/api/boards/:boardId/members/:userId` | OWNER | Remove a member |

### Notifications, Templates, Analytics & Activity (V4.0)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/notifications` | Authenticated | List current user's notifications (`limit`, `offset`, `unreadOnly`) and unread count |
| PATCH | `/api/notifications/:notificationId/read` | Notification recipient | Mark a single notification as read |
| PATCH | `/api/notifications/read-all` | Authenticated | Mark all unread notifications for the user as read |
| GET | `/api/templates` | Authenticated | List all 6 ready-made board templates with preview data |
| POST | `/api/boards/from-template` | Authenticated | Create an owned board pre-populated with template shapes, notes, and tasks |
| GET | `/api/boards/:boardId/activity` | Board member | Fetch paginated chronological board activity (`limit`, `offset`) |
| GET | `/api/analytics` | Authenticated | Fetch real database analytics scoped to user's authorized boards |

### Tasks (with Assignees & Due Dates)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/boards/:boardId/tasks` | Board member | List tasks |
| POST | `/api/boards/:boardId/tasks` | OWNER, EDITOR | Create a task |
| GET | `/api/boards/:boardId/tasks/:taskId` | Board member | Get a task |
| PUT | `/api/boards/:boardId/tasks/:taskId` | OWNER, EDITOR | Update a task |
| DELETE | `/api/boards/:boardId/tasks/:taskId` | OWNER, EDITOR | Delete a task |

### AI Features

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/boards/:boardId/ai/summary` | OWNER, EDITOR, VIEWER | Generate a structured AI summary of the board and its tasks |
| POST | `/api/boards/:boardId/ai/group-sticky-notes` | OWNER, EDITOR, VIEWER | Suggest thematic sticky-note groups without modifying the board |
| POST | `/api/boards/:boardId/ai/generate-tasks` | OWNER, EDITOR, VIEWER | Generate deduplicated AI task suggestions for preview before saving |
| POST | `/api/boards/:boardId/ai/generate-diagram` | OWNER, EDITOR, VIEWER | Generate a validated diagram preview (`rectangle`, `ellipse`, arrowed `line` shapes) from a natural-language prompt |
| POST | `/api/boards/:boardId/ai/brainstorm` | OWNER, EDITOR, VIEWER | Brainstorm categorized ideas, improvements, and solutions with optional `focusPrompt` |

Summary response format (`200 OK`):

```json
{
  "summary": "A concise summary of the board",
  "keyIdeas": ["..."],
  "completedTasks": ["..."],
  "pendingTasks": ["..."],
  "suggestedNextSteps": ["..."]
}
```

Sticky-note grouping response format (`200 OK`):

```json
{
  "groups": [
    {
      "id": "group-1",
      "name": "Authentication and Security",
      "description": "Notes focused on login and account protection.",
      "noteIds": ["note-1", "note-2", "note-3"]
    }
  ],
  "ungroupedNoteIds": ["note-7"]
}
```

Task generation response format (`200 OK`):

```json
{
  "suggestedTasks": [
    {
      "title": "Implement password reset flow",
      "priority": "HIGH",
      "reason": "From sticky note on password reset email flow"
    }
  ]
}
```

Diagram generation response format (`200 OK`):

```json
{
  "title": "User Authentication Flow",
  "style": "flowchart",
  "layout": "horizontal",
  "nodeCount": 3,
  "edgeCount": 2,
  "shapes": [
    {
      "id": "diag-...-n-1",
      "type": "ellipse",
      "cx": 168,
      "cy": 117,
      "rx": 88,
      "ry": 37,
      "color": "#2563eb",
      "fillColor": "#eff6ff",
      "strokeWidth": 2,
      "label": "Client App"
    }
  ]
}
```

Brainstorming assistant response format (`200 OK`):

```json
{
  "ideas": [
    { "title": "Interactive Onboarding Checklist", "detail": "Guide new users through 3 quick setup actions." }
  ],
  "improvements": [
    { "title": "Consolidate Filters", "detail": "Reduce header clutter on mobile viewports." }
  ],
  "solutions": [
    { "title": "Offline Draft Cache", "detail": "Queue local edits briefly before sync." }
  ]
}
```

---

## Socket.io Events

Socket.io handles real-time communication between users connected to the same board.

Rooms use the format:

```text
board:<boardId>
```

| Event | Direction | Purpose |
|---|---|---|
| `board:join` | Client → Server | Join a board |
| `board:leave` | Client → Server | Leave a board |
| `board:state` | Server → Client | Send board state |
| `presence:update` | Server → Room | Update online users |
| `shape:add` | Client ↔ Room | Add a shape |
| `shape:update` | Client ↔ Room | Update a shape |
| `shape:remove` | Client ↔ Room | Remove a shape |
| `note:add` | Client ↔ Room | Add a sticky note |
| `note:update` | Client ↔ Room | Update a sticky note |
| `note:remove` | Client ↔ Room | Remove a sticky note |
| `board:clear` | Client ↔ Room | Clear drawing shapes |
| `cursor:move` | Client ↔ Room | Share cursor position |
| `board:persisted` | Server → Room | Confirm saved changes |
| `board:persist_error` | Server → Room | Report persistence errors |
| `board:role_updated` | Server → Affected User | Push live `EDITOR` ↔ `VIEWER` role updates |
| `task:created` | Server → Room | Broadcast a new task |
| `task:updated` | Server → Room | Broadcast task changes |
| `task:deleted` | Server → Room | Broadcast task deletion |
| `board:activity` | Server → Room | Stream persistent board activity records live |
| `notification:new` | Server → User | Deliver real-time notification + updated unread count to `user:<id>` |

Task changes are handled through REST APIs and broadcast by the server after successful database operations.

---

## Known Limitations

- Active collaboration state is maintained in server memory.
- The current architecture is designed for a single backend instance.
- Unexpected server termination may result in loss of changes that have not yet been saved.
- Login, account security, and AI rate limiting currently use an in-memory store.
- The project has automated tests, but has not undergone comprehensive production load testing.
- Real-time collaboration state and rate limiters target a single backend Node.js instance; multi-instance horizontal scaling (PostgreSQL, Redis Socket.io adapter) remains an architectural next step for multi-node cloud hosting.

---

## Database Overview

SQLite with Prisma ORM persists 6 relational models: `User`, `Board`, `BoardMember` (with cascade delete + unique `(userId, boardId)`), `Task` (including `assigneeId` and `dueDate`), `Notification`, and `BoardActivity`.

---

## About the Project

CollabBoard AI was developed as a full-stack project to explore how collaborative web applications are designed and built. It brings together frontend development, backend API design, database management, authentication, access control, automated testing, and real-time communication.

**Built with React, Node.js, Express, Socket.io, Prisma, and SQLite.**
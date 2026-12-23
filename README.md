# CollabBoard AI

**A collaborative workspace for visual planning, brainstorming, and task management.**

CollabBoard AI is a full-stack web application that gives teams a shared space to organize ideas and work together. Users can create whiteboards, draw diagrams, add sticky notes, manage tasks, and see changes made by other collaborators in real time.

Version 2 introduced user authentication, board sharing, role-based permissions, and real-time collaboration. **Version 3.1** adds AI-powered board summarization using the official Google Gen AI SDK (`@google/genai`) and Gemini Free Tier models.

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

### Task Management
- Create, update, and delete tasks.
- Set priorities: `LOW`, `MEDIUM`, and `HIGH`.
- Track progress using `TODO`, `IN_PROGRESS`, and `DONE` statuses.
- Filter tasks and view task counts.
- Keep task updates synchronized across collaborators.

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

### Account Management
- Simple account menu displaying the logged-in user's name.
- Logout clears the authentication session and disconnects the active collaboration socket.
- Login and registration forms include show/hide password controls.
- Registration validates names, email addresses, and passwords.

### AI Board Summarization (V3.1)
- Analyze real board content: board name, canvas shapes, sticky notes, and database tasks (including `TODO`, `IN_PROGRESS`, `DONE` statuses and `LOW`, `MEDIUM`, `HIGH` priorities).
- Accessible from the **✨ AI Summary** button in the whiteboard header for `OWNER`, `EDITOR`, and `VIEWER` roles.
- Produces a structured overview with `summary`, `keyIdeas`, `completedTasks`, `pendingTasks`, and `suggestedNextSteps`.
- Supports one-click regeneration, loading indicators, and clear error states when the API is unconfigured or unavailable.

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
- **Free-tier privacy notice:** The UI displays a clear privacy notice near the AI Summary button (and inside the modal) explaining that board content is sent to Google and may be used to improve Google products, advising users not to enter private or sensitive information.
- **Membership & RBAC:** Only authenticated board members (`OWNER`, `EDITOR`, or `VIEWER`) can summarize a board; non-members receive `403 Forbidden`.
- **Prompt injection protection:** User-authored board names, sticky notes, shapes, and task titles are wrapped inside explicit `<BOARD_DATA>` delimiters and treated strictly as untrusted data rather than model instructions.
- **Payload bounds & rate limiting:** Board payloads sent to Gemini are bounded (capped shapes, sticky notes, tasks, and total serialized characters) and protected by both a per-user AI rate limiter (10 requests per 15-minute window) and an application-wide AI rate limiter (15 requests per 1-minute window). Both rate limiters use **in-memory storage**, meaning their counters reset on server restart and apply **only to a single server instance**.
- **Resilient error handling:** Missing `GEMINI_API_KEY` returns `503`, timeouts return `504`, invalid/empty board content returns `400`, and quota exhaustion / upstream overload returns user-friendly messages such as `"AI is busy. Please try again later."`.

---

## Testing

Automated tests are included for both the backend and frontend.

### Backend Tests

```bash
cd backend
npm test
```

These tests cover authentication, API operations, board sharing, permissions, socket communication, operation handling, persistence behavior, and AI board summarization (`tests/aiSummary.test.js`, with `@google/genai` mocked so no external or paid API calls are made).

### Frontend Tests

```bash
cd frontend
npm test
```

These tests cover authentication forms, user sessions, socket behavior, real-time updates, presence, cursors, viewer permissions, and the AI Summary modal (`AISummaryModal.test.jsx`).

### Production Build

```bash
cd frontend
npm run build
```

This generates the optimized production files in the `frontend/dist` directory.

### Latest Verified Results

| Verification | Result |
|---|---|
| Backend test suites | 4 passed |
| Backend tests | 34 passed |
| Frontend test files | 16 passed |
| Frontend tests | 49 passed |
| Production build | Successful |
| Two-browser collaboration | Verified |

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

### Tasks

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

Response format (`200 OK`):

```json
{
  "summary": "A concise summary of the board",
  "keyIdeas": ["..."],
  "completedTasks": ["..."],
  "pendingTasks": ["..."],
  "suggestedNextSteps": ["..."]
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
| `task:created` | Server → Room | Broadcast a new task |
| `task:updated` | Server → Room | Broadcast task changes |
| `task:deleted` | Server → Room | Broadcast task deletion |

Task changes are handled through REST APIs and broadcast by the server after successful database operations.

---

## Known Limitations

- Active collaboration state is maintained in server memory.
- The current architecture is designed for a single backend instance.
- Unexpected server termination may result in loss of changes that have not yet been saved.
- Login and AI rate limiting currently use an in-memory store.
- The project has automated tests, but has not undergone comprehensive production load testing.
- Additional AI features beyond board summarization (such as task extraction and diagram generation) are planned for future V3.x releases.

---

## Future Enhancements

Some planned improvements for future versions include:

- AI-powered task extraction from whiteboard content.
- AI-assisted brainstorming and sticky-note organization.
- Automatic note grouping.
- Natural-language diagram generation.
- PostgreSQL database support.
- Redis-based real-time synchronization.
- Docker-based deployment and CI/CD integration.

---

## About the Project

CollabBoard AI was developed as a full-stack project to explore how collaborative web applications are designed and built. It brings together frontend development, backend API design, database management, authentication, access control, automated testing, and real-time communication.

**Built with React, Node.js, Express, Socket.io, Prisma, and SQLite.**
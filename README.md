# CollabBoard AI

**A collaborative workspace for visual planning, brainstorming, and task management.**

CollabBoard AI is a full-stack web application that helps teams organize ideas, plan projects, and work together on a shared digital whiteboard. Users can create boards, draw diagrams, add sticky notes, manage tasks, and collaborate with teammates in real time.

The application also includes AI-powered tools for summarizing boards, organizing ideas, generating tasks, and creating diagrams.

## Key Features

- **Interactive Whiteboard:** Draw, add shapes, create sticky notes, and organize ideas on a shared canvas.
- **Real-Time Collaboration:** Work with teammates simultaneously, with live cursors, presence indicators, and synchronized board updates.
- **Board Sharing and Permissions:** Share boards and manage access through Owner, Editor, and Viewer roles.
- **AI-Powered Assistance:** Generate board summaries, group related notes, create tasks, brainstorm ideas, and generate diagrams using Google Gemini.
- **Task Management:** Create and assign tasks, set priorities and due dates, track progress, and use Kanban-style task organization.
- **Notifications and Activity History:** Receive updates about board sharing, role changes, task assignments, and other board activities.
- **Board Templates:** Start with ready-made templates for project planning, software development, sprint planning, brainstorming, study planning, and personal task management.
- **Analytics Dashboard:** View board statistics, task completion, overdue tasks, activity trends, and member contributions.
- **User Accounts:** Register, log in, manage profile information, and securely access personal boards.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express.js |
| Database | SQLite |
| ORM | Prisma |
| Real-Time Communication | Socket.IO |
| Authentication | JWT, bcrypt |
| AI Integration | Google Gemini API |
| Testing | Jest, Supertest, Vitest |
| Development Tools | Git, GitHub, VS Code |

## Application Architecture

The frontend communicates with the Express backend through REST APIs. Socket.IO handles real-time collaboration and notifications, while Prisma manages database operations.

```text
React Frontend (Vite)
        |
        | REST API
        | Socket.IO
        |
Express.js Backend
        |
   ----------------
   |       |      |
 Prisma  Socket  Gemini
   |       |      |
 SQLite  Real-   AI
         Time
```

## Project Structure

```text
collabboard-ai/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── src/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── app.js
│   │   ├── server.js
│   │   └── socket.js
│   ├── .env.example
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── pages/
│   │   └── utils/
│   └── package.json
│
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 20 or later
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
npm ci
```

Create a `.env` file inside the `backend` directory by copying the example file.

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
cp .env.example .env
```

Configure the environment variables:

| Variable | Description |
|---|---|
| `PORT` | Backend server port (default: 5000) |
| `DATABASE_URL` | SQLite database connection |
| `JWT_SECRET` | Secret used to sign authentication tokens |
| `CORS_ORIGIN` | Allowed frontend origin |
| `GEMINI_API_KEY` | Google Gemini API key for AI features |
| `GEMINI_MODEL` | Gemini model used by the application |

Example local configuration:

```env
PORT=5000
DATABASE_URL="file:./dev.db"
JWT_SECRET="replace-with-a-long-random-secret"
CORS_ORIGIN="http://localhost:3000"
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-3.5-flash-lite"
```

Use your own secure JWT secret and Gemini API key. Keep `.env` private and never commit it to GitHub.

Generate the Prisma client and apply database migrations:

```bash
npx prisma generate
npx prisma migrate dev
```

Start the backend:

```bash
npm run dev
```

The backend runs at:

```text
http://localhost:5000
```

### 3. Set up the frontend

Open a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the application at:

```text
http://localhost:3000
```

During local development, Vite proxies `/api` and `/socket.io` requests to the backend on port `5000`. The frontend does not require a separate API environment file for this setup.

## Database

CollabBoard AI uses SQLite with Prisma ORM.

The database stores application information such as:

- User accounts
- Boards and board memberships
- Tasks and assignments
- Notifications
- Board activity history

Whiteboard content, including canvas elements and notes, is managed through the board state.

Prisma migrations are used to manage database schema changes.

## Collaboration and Permissions

Boards support three access levels:

| Role | Permissions |
|---|---|
| Owner | Manage the board, members, and content |
| Editor | Collaborate and make permitted changes |
| Viewer | View board content without editing |

The backend checks user access before allowing protected board operations. Real-time communication also uses authenticated connections and board membership checks.

## AI Integration

Google Gemini powers the application's AI-assisted features:

- Board summarization
- Sticky-note grouping
- Task generation
- Diagram generation
- Brainstorming assistance

AI requests are handled by the backend so the API key is not exposed in frontend code.

A valid Gemini API key is required to use live AI features. AI integration uses the configured model and is intended to work with the available free-tier access.

## Testing

The project includes automated tests for backend and frontend functionality.

**Backend:**

```bash
cd backend
npm test
```

**Frontend:**

```bash
cd frontend
npm test
npm run build
```

The backend uses Jest and Supertest. The frontend uses Vitest and React Testing Library.

## Security Considerations

Security measures implemented include:

- Password hashing with bcrypt.
- JWT-based authentication and session validation.
- Backend authorization for protected resources.
- Role-based board permissions.
- User-specific data access checks.
- Validation of task assignments against board membership.
- Authenticated Socket.IO connections.
- Environment-based configuration for sensitive values.

This is a portfolio project and has not undergone an independent security audit or production security certification.

## Known Limitations

- Real-time board state storage and rate limiting currently use in-memory components, so the application is designed for a single backend instance rather than multi-instance deployment.
- Live Gemini responses require a valid API key and available provider access.
- Production deployment requires appropriate database, CORS, HTTPS, and environment configuration.

## Future Improvements

Potential improvements include:

- Multi-instance real-time infrastructure.
- Additional collaboration and productivity features.
- More advanced analytics and reporting.
- Expanded automated and end-to-end testing.

## Author

**Vadde Manju Bhavya**

Computer Science and Engineering Student

[GitHub](https://github.com/manjubhavya2210)

---

*Built as a full-stack project to explore real-time collaboration, AI integration, backend development, and practical application security.*
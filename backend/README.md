# CollabBoard AI - Backend API

CollabBoard AI is a whiteboard and task workspace backend built with Node.js, Express (CommonJS), SQLite, and Prisma ORM.

## Architecture

The project follows a layered architectural pattern:
- **Routes (`src/routes/`)**: Define HTTP endpoint paths and map to controllers with validation middleware.
- **Controllers (`src/controllers/`)**: Process incoming requests, handle HTTP status codes, and return JSON responses.
- **Services (`src/services/`)**: Encapsulate all business logic and database interactions via Prisma Client (isolated here).
- **Middleware (`src/middleware/`)**: Input validation and centralized error handling.

## Database Models

- **Board**:
  - `id`: Integer (Autoincrement primary key)
  - `name`: String
  - `data`: String (JSON string holding whiteboard canvas shapes and sticky notes, default: `"{}"`)
  - `createdAt`: DateTime
  - `updatedAt`: DateTime
  - `tasks`: Relation to child tasks (cascading delete)

- **Task**:
  - `id`: Integer (Autoincrement primary key)
  - `boardId`: Integer (Foreign key referencing `Board.id`)
  - `title`: String
  - `status`: String (`TODO`, `IN_PROGRESS`, `DONE`, default: `"TODO"`)
  - `priority`: String (`LOW`, `MEDIUM`, `HIGH`, default: `"MEDIUM"`)
  - `createdAt`: DateTime

## Prerequisites

- Node.js (v18+ recommended)
- npm

## Setup & Running

1. **Navigate to the backend directory:**
   ```bash
   cd backend
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` (the `.env` file is gitignored):
   ```bash
   cp .env.example .env
   ```
   Default contents:
   ```env
   PORT=5000
   DATABASE_URL="file:./dev.db"
   ```

3. **Install dependencies:**
   ```bash
   npm install
   ```

4. **Run database migrations:**
   ```bash
   npx prisma migrate dev --name init
   ```
   This generates the SQLite database (`prisma/dev.db`) and runs the Prisma Client code generation.

5. **Start the server:**
   - Development mode (with nodemon):
     ```bash
     npm run dev
     ```
   - Production mode:
     ```bash
     npm start
     ```

## API Endpoints

### Boards (`/api/boards`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/boards` | List all boards with child tasks |
| `POST` | `/api/boards` | Create a new board (`{ "name": "Sprint 1", "data": "{...}" }`) |
| `GET` | `/api/boards/:boardId` | Get board by ID with child tasks |
| `PUT` | `/api/boards/:boardId` | Update board name or canvas data |
| `DELETE` | `/api/boards/:boardId` | Delete board (cascades to all board tasks) |

### Tasks (`/api/boards/:boardId/tasks`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/boards/:boardId/tasks` | List all tasks for a specific board |
| `POST` | `/api/boards/:boardId/tasks` | Create a task (`{ "title": "...", "status": "TODO", "priority": "HIGH" }`) |
| `GET` | `/api/boards/:boardId/tasks/:taskId` | Get a specific task on the board |
| `PUT` | `/api/boards/:boardId/tasks/:taskId` | Update a task's title, status, or priority |
| `DELETE` | `/api/boards/:boardId/tasks/:taskId` | Delete a specific task |

## Example Requests (cURL)

**Create Board:**
```bash
curl -X POST http://localhost:5000/api/boards \
  -H "Content-Type: application/json" \
  -d '{"name": "Project Board", "data": "{\"shapes\":[]}"}'
```

**Create Task on Board 1:**
```bash
curl -X POST http://localhost:5000/api/boards/1/tasks \
  -H "Content-Type: application/json" \
  -d '{"title": "Setup Express Server", "status": "IN_PROGRESS", "priority": "HIGH"}'
```

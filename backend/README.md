# CollabBoard AI - Backend API

CollabBoard AI's backend provides the REST API (Express.js + Prisma + SQLite) and real-time WebSocket synchronization server (Socket.io) with JWT authentication and role-based access control (`OWNER`, `EDITOR`, `VIEWER`).

See the root [README.md](../README.md) for the complete architecture diagram, REST API table, Socket.io event contract, and two-browser demo instructions.

## Quick Setup

```bash
cd backend
cp .env.example .env          # Set a strong JWT_SECRET (>= 16 chars)
npm install
npx prisma migrate dev
npm run dev                   # Development server with nodemon on port 5000
```

## Scripts

- `npm run dev` — Start server with `nodemon`
- `npm start` — Start server with `node`
- `npm test` — Run Jest + Supertest + Socket.io tests against isolated SQLite test databases
- `node scripts/simulate-collab.js` — Simulate two Socket.io users collaborating in real time

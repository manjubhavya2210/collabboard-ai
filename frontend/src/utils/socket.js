import { io } from 'socket.io-client';

export function generateOpId() {
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createBoardSocket(token, boardId) {
  if (!token || !boardId) return null;

  return io('/', {
    auth: { token, boardId },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
  });
}

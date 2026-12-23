import { io } from 'socket.io-client';

let activeSocket = null;
let activeUserSocket = null;

export function generateOpId() {
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createBoardSocket(token, boardId) {
  if (!token || !boardId) return null;

  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }

  const socket = io('/', {
    auth: { token, boardId },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
  });

  activeSocket = socket;
  return socket;
}

export function createUserSocket(token) {
  if (!token) return null;

  if (activeUserSocket) {
    activeUserSocket.disconnect();
    activeUserSocket = null;
  }

  const socket = io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000
  });

  activeUserSocket = socket;
  return socket;
}

export function disconnectActiveSocket() {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }
  if (activeUserSocket) {
    activeUserSocket.disconnect();
    activeUserSocket = null;
  }
}

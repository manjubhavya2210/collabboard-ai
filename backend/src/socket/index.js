const { Server } = require('socket.io');
const socketAuthMiddleware = require('./authMiddleware');
const { BoardStateStore } = require('./boardStateStore');
const { registerSocketHandlers } = require('./handlers');

function getAllowedOrigins(explicitOrigin) {
  if (explicitOrigin) return explicitOrigin;
  const raw = process.env.CORS_ORIGIN;
  if (!raw) return ['http://localhost:3000', 'http://127.0.0.1:3000'];
  return raw.split(',').map((o) => o.trim()).filter(Boolean);
}

function initSocket(httpServer, options = {}) {
  const io = new Server(httpServer, {
    cors: {
      origin: getAllowedOrigins(options.corsOrigin),
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true
    }
  });

  const store = new BoardStateStore(io);

  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    registerSocketHandlers(io, socket, store);
  });

  return { io, store };
}

module.exports = {
  initSocket
};

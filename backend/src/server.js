require('dotenv').config();
const http = require('http');
const app = require('./app');
const prisma = require('./prisma');
const { initSocket } = require('./socket');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
  console.error('FATAL: JWT_SECRET must be configured with at least 16 characters.');
  process.exit(1);
}

const PORT = process.env.PORT || 5000;

const httpServer = http.createServer(app);
const { io, store } = initSocket(httpServer);

app.set('io', io);
app.set('boardStore', store);

httpServer.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

const handleShutdown = async (signal) => {
  console.log(`Received ${signal}, flushing pending board changes and shutting down...`);
  try {
    await store.flushAll();
  } catch (err) {
    console.error('Error flushing board state on shutdown:', err);
  }
  try {
    await prisma.$disconnect();
  } catch (err) {
    console.error('Error disconnecting Prisma:', err);
  }
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
};

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

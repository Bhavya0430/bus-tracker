const http = require('http');
const { Server } = require('socket.io');
const { createApp } = require('./app');

const PORT = process.env.PORT || 3000;

let io;
const app = createApp({
  dbPath: process.env.DB_PATH || './buses.db',
  apiKey: process.env.API_KEY || '',
  onUpdate: (bus) => io && io.emit('bus:update', bus),
});

const server = http.createServer(app);
io = new Server(server);

server.listen(PORT, () => console.log(`Bus tracker running on port ${PORT}`));

const shutdown = () => {
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

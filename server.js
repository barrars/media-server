const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const config = require('./src/config');
const routes = require('./src/routes');
const filesModule = require('./src/routes/files');

// Initialize Express app
const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Middleware
app.use(express.static('public'));
app.use(express.json());

// Request logging - useful during debugging and local testing
app.use((req, res, next) => {
  try { console.log(`REQ: ${req.method} ${req.path} ${JSON.stringify(req.query || {})}`); } catch (e) {
    //log error?
    console.error('Error logging request:', e);
  }
  next();
});

// Make io available to routes
app.set('io', io);

// Mount routes
app.use('/', routes);

// Debug: print mounted routes to assist in diagnosing missing endpoints during development
if (app._router && app._router.stack) {
  console.log('DEBUG: app._router.stack length =', app._router.stack.length);
  app._router.stack.forEach((layer, idx) => {
    try {
      if (layer.route && layer.route.path) {
        console.log(`DEBUG: route: ${layer.route.path} methods: ${Object.keys(layer.route.methods).join(',')}`);
      } else if (layer.name === 'router' && layer.handle && layer.handle.stack) {
        console.log(`DEBUG: nested router at idx ${idx} regexp ${layer.regexp && layer.regexp.source}`);
      } else {
        console.log(`DEBUG: middleware: ${layer && layer.name}`);
      }
    } catch (e) { /* ignore */ }
  });
}

// Duplicate alias endpoint for deletion which calls the file router's delete handler directly.
app.post('/api/delete-file', (req, res) => {
  if (typeof filesModule.handleDeleteRequest === 'function') {
    return filesModule.handleDeleteRequest(req, res);
  }
  return res.status(500).json({ error: 'Delete handler missing' });
});

// Socket.io connection handler
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Expose a simple admin route to list application routes for debugging
app.get('/admin/routes', (req, res) => {
  const stack = (app._router && app._router.stack) ? app._router.stack : [];
  const results = [];
  stack.forEach((layer, idx) => {
    let item = { idx, name: layer.name };
    if (layer.route) {
      item.type = 'route';
      item.path = layer.route.path;
      item.methods = Object.keys(layer.route.methods).join(', ');
    } else if (layer.name === 'router' && layer.handle && layer.handle.stack) {
      item.type = 'router';
      item.regexp = layer.regexp && layer.regexp.source;
      item.stack = [];
      layer.handle.stack.forEach(l => {
        if (l.route) {
          item.stack.push({ path: l.route.path, methods: Object.keys(l.route.methods).join(', ') });
        }
      });
    } else if (layer.regexp) {
      item.type = 'middleware';
      item.regexp = layer.regexp && layer.regexp.source;
    }
    results.push(item);
  });
  res.json(results);
});

// Start server
const PORT = config.port;
server.listen(PORT, () => {
  console.log(`🎬 Pi Media Server running on http://localhost:${PORT}`);
  console.log(`📁 Storage path: ${config.storagePath}`);
  console.log(`🎮 Player: ${config.player.toUpperCase()}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
  });
});

process.on('SIGINT', () => {
  console.log('\nSIGINT signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
});

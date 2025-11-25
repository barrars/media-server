const express = require('express');
const filesRouter = require('./files');
const playbackRouter = require('./playback');
const subtitlesRouter = require('./subtitles');

const router = express.Router();

console.log('src/routes/index.js loaded; mounting playback, files, and subtitiles routers');

// Mount playback routes at root
router.use('/', playbackRouter);

// Mount file and utility routes under /api
router.use('/api', filesRouter);
console.log('DEBUG: filesRouter stack length =', filesRouter.stack && filesRouter.stack.length);
router.use('/api', subtitlesRouter);
console.log('DEBUG: subtitlesRouter stack length =', subtitlesRouter.stack && subtitlesRouter.stack.length);

module.exports = router;

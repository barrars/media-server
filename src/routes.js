const express = require('express');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const player = require('./player');
const playerControl = require('./playerControl');
const multer = require('multer');
const { spawn } = require('child_process');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = req.body.uploadPath || config.storagePath;
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 * 1024 } // 10GB limit
});

// File browser API - list directory contents
router.get('/api/files', (req, res) => {
  let dirPath = req.query.path;

  // Default to storage path if no path provided
  if (!dirPath) {
    dirPath = config.storagePath;
  }

  // Security: Ensure path is within allowed directories
  const resolvedPath = path.resolve(dirPath);
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  console.log('Reading directory:', resolvedPath);

  fs.readdir(resolvedPath, { withFileTypes: true }, (err, files) => {
    if (err) {
      console.error('Error reading directory:', err);
      return res.status(500).json({ error: `Cannot read directory: ${err.message}` });
    }

    const fileList = files.map(file => {
      const fullPath = path.join(resolvedPath, file.name);
      return {
        name: file.name,
        path: fullPath,
        isDirectory: file.isDirectory(),
        isVideo: !file.isDirectory() && /\.(mp4|mkv|avi|mov|wmv|flv|webm|m4v|3gp|mpg|mpeg)$/i.test(file.name),
        isAudio: !file.isDirectory() && /\.(mp3|flac|wav|aac|ogg|m4a)$/i.test(file.name)
      };
    });

    // Sort: directories first, then files
    fileList.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    res.json({
      currentPath: resolvedPath,
      parentPath: path.dirname(resolvedPath),
      files: fileList
    });
  });
});

// Play on TV
router.post('/play/tv', (req, res) => {
  const filePath = req.body.filePath;

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }

  const io = req.app.get('io');
  player.playOnTV(filePath, io);

  res.json({
    status: 'playing_on_tv',
    file: path.basename(filePath),
    message: `Now playing on TV: ${path.basename(filePath)}`
  });
});

// Announce streaming to other clients (client-initiated streaming)
router.post('/play/stream', (req, res) => {
  const filePath = req.body.filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }
  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const io = req.app.get('io');
  const streamUrl = `/api/video?path=${encodeURIComponent(resolvedPath)}`;

  if (io) {
    io.emit('playback-status', {
      status: 'playing',
      mode: 'stream',
      file: path.basename(filePath),
      streamUrl: streamUrl,
      videoPath: resolvedPath,
      controls: false
    });
  }

  res.json({ success: true, streamUrl, message: 'Streaming announced' });
});

// Serve video file with Range support for browser playback
router.get('/api/video', (req, res) => {
  const filePath = req.query.path;
  console.log('/api/video requested for path:', filePath);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).send('Access denied');
  }

  const stat = fs.statSync(resolvedPath);
  const fileSize = stat.size;
  const range = req.headers.range;

  const ext = path.extname(resolvedPath).toLowerCase();
  const mimeMap = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mov': 'video/quicktime',
    '.ts': 'video/mp2t',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg'
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(resolvedPath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes'
    };
    res.writeHead(200, head);
    fs.createReadStream(resolvedPath).pipe(res);
  }
});

// Serve subtitles as WebVTT for a given video file path
router.get('/api/subtitles', (req, res) => {
  const videoPath = req.query.path;
  if (!videoPath) {
    return res.status(400).json({ error: 'Missing video path' });
  }

  const resolvedVideo = path.resolve(videoPath);
  if (!resolvedVideo.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const parentDir = path.dirname(resolvedVideo);
  const stem = path.basename(resolvedVideo, path.extname(resolvedVideo));
  const vttPath = path.join(parentDir, `${stem}.vtt`);
  const srtPath = path.join(parentDir, `${stem}.srt`);

  if (fs.existsSync(vttPath)) {
    return res.sendFile(vttPath, { headers: { 'Content-Type': 'text/vtt; charset=utf-8' } });
  }

  if (fs.existsSync(srtPath)) {
    try {
      let srt = fs.readFileSync(srtPath, 'utf8');
      srt = srt.replace(/\r\n?/g, '\n');
      srt = srt.replace(/^\d+\n/gm, '');
      const vttBody = srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      const vtt = 'WEBVTT\n\n' + vttBody;
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.send(vtt);
    } catch (err) {
      console.error('Failed to read/convert subtitle:', err);
      return res.status(500).json({ error: 'Failed to convert subtitle file' });
    }
  }

  return res.status(404).json({ error: 'No subtitles found' });
});

// Control: Seek (relative)
router.post('/control/seek', async (req, res) => {
  const { seconds } = req.body;

  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    await playerControl.seek(seconds);
    res.json({ status: 'seeked', seconds: seconds, player: config.player });
  } catch (error) {
    res.status(500).json({ error: 'Seek failed: ' + error.message });
  }
});

// Control: Seek absolute
router.post('/control/seek-absolute', async (req, res) => {
  const { time } = req.body;

  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    await playerControl.seekAbsolute(time);
    res.json({ status: 'seeked', time: time, player: config.player });
  } catch (error) {
    res.status(500).json({ error: 'Absolute seek failed: ' + error.message });
  }
});

// Control: Pause
router.post('/control/pause', async (req, res) => {
  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    await playerControl.pause();
    res.json({ status: 'paused', player: config.player });
  } catch (error) {
    res.status(500).json({ error: 'Pause failed: ' + error.message });
  }
});

// Control: Resume
router.post('/control/resume', async (req, res) => {
  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    await playerControl.resume();
    res.json({ status: 'playing', player: config.player });
  } catch (error) {
    res.status(500).json({ error: 'Resume failed: ' + error.message });
  }
});

// Control: Get status
router.get('/control/status', async (req, res) => {
  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    const status = await playerControl.getStatus();
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: 'Status check failed: ' + error.message });
  }
});

// Control: Volume
router.post('/control/volume', async (req, res) => {
  const { volume } = req.body;

  if (!player.isPlaying()) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    await playerControl.setVolume(volume);
    res.json({ status: 'volume_set', volume: parseInt(volume), player: config.player });
  } catch (error) {
    res.status(500).json({ error: 'Volume control failed: ' + error.message });
  }
});

// Control: Stop
router.post('/control/stop', (req, res) => {
  if (player.isPlaying()) {
    player.stopPlayback();
    res.json({ status: 'stopped' });
  } else {
    res.json({ status: 'no_playback' });
  }
});

// Upload file
router.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  res.json({
    success: true,
    message: 'File uploaded successfully',
    fileName: req.file.filename,
    path: req.file.path
  });
});

// Rename file
router.post('/api/rename', (req, res) => {
  const { oldPath, newName } = req.body;

  if (!oldPath || !newName) {
    return res.status(400).json({ error: 'Missing oldPath or newName' });
  }

  // Security: Ensure path is within allowed directories
  const resolvedOldPath = path.resolve(oldPath);
  if (!resolvedOldPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  // Prevent directory traversal in new name
  if (newName.includes('/') || newName.includes('\\')) {
    return res.status(400).json({ error: 'Invalid filename' });
  }

  const directory = path.dirname(resolvedOldPath);
  const newPath = path.join(directory, newName);

  // Check if old file exists
  if (!fs.existsSync(resolvedOldPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  // Check if new name already exists
  if (fs.existsSync(newPath)) {
    return res.status(400).json({ error: 'A file with that name already exists' });
  }

  try {
    fs.renameSync(resolvedOldPath, newPath);
    res.json({
      success: true,
      message: 'File renamed successfully',
      oldPath: resolvedOldPath,
      newPath: newPath
    });
  } catch (err) {
    console.error('Error renaming file:', err);
    res.status(500).json({ error: `Failed to rename file: ${err.message}` });
  }
});

module.exports = router;

// Generate subtitles using the Python stable-ts script (runs in background)
router.post('/api/generate-subtitles', (req, res) => {
  const filePath = req.body.filePath || req.query.filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }

  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const base = path.resolve(__dirname, '..');
  const venvPython = path.join(base, '.venv-stable-ts', 'bin', 'python');
  const pythonExec = fs.existsSync(venvPython) ? venvPython : 'python3';
  const scriptPath = path.join(base, 'scripts', 'generate_subtitles.py');

  const args = [scriptPath, resolvedPath, '--venv', path.join(base, '.venv-stable-ts'), '--output-dir', path.join(base, 'subtitles')];
  const fileName = path.basename(resolvedPath);
  const io = req.app.get('io');

  // Emit start event
  if (io) {
    io.emit('subtitles-progress', {
      status: 'started',
      file: fileName,
      path: resolvedPath,
      message: 'Subtitle generation started'
    });
  }

  try {
    const child = spawn(pythonExec, args, { cwd: base, detached: true });
    
    // Parse output for progress updates
    const parseProgress = (data) => {
      const text = data.toString();
      let progressEvent = null;
      
      if (text.includes('Extracting audio')) {
        progressEvent = { status: 'extracting', message: 'Extracting audio from video...' };
      } else if (text.includes('Transcribing audio')) {
        progressEvent = { status: 'transcribing', message: 'Transcribing audio (this may take a while)...' };
      } else if (text.includes('Subtitle generated') || text.includes('Moved SRT')) {
        progressEvent = { status: 'finalizing', message: 'Finalizing subtitles...' };
      } else if (text.includes('SRT already exists')) {
        progressEvent = { status: 'exists', message: 'Subtitles already exist for this file' };
      }
      
      if (progressEvent && io) {
        io.emit('subtitles-progress', {
          ...progressEvent,
          file: fileName,
          path: resolvedPath
        });
      }
    };
    
    child.stdout.on('data', (data) => {
      console.log(`[subtitles stdout] ${data}`);
      parseProgress(data);
    });
    child.stderr.on('data', (data) => {
      console.error(`[subtitles stderr] ${data}`);
      parseProgress(data);
    });
    child.on('close', (code) => {
      console.log(`generate_subtitles finished with code ${code}`);
      if (io) {
        io.emit('subtitles-progress', {
          status: code === 0 ? 'completed' : 'error',
          file: fileName,
          path: resolvedPath,
          code,
          message: code === 0 ? 'Subtitles generated successfully!' : `Subtitle generation failed (code: ${code})`
        });
        // Also emit the legacy event for backwards compatibility
        io.emit('subtitles-generated', { path: resolvedPath, code });
      }
    });
    child.unref();

    return res.json({ success: true, message: 'Subtitle generation started' });
  } catch (err) {
    console.error('Error spawning subtitle generator:', err);
    if (io) {
      io.emit('subtitles-progress', {
        status: 'error',
        file: fileName,
        path: resolvedPath,
        message: `Failed to start: ${err.message}`
      });
    }
    return res.status(500).json({ error: 'Failed to start subtitle generation', details: err.message });
  }
});

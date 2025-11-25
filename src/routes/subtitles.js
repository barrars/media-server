const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../config');

const router = express.Router();

// Generate subtitles using the Python stable-ts script (runs in background)
router.post('/generate-subtitles', (req, res) => {
  const filePath = req.body.filePath || req.query.filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }

  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  // base is project root; current file is src/routes/subtitles.js
  const base = path.resolve(__dirname, '..', '..');
  const venvPython = path.join(base, '.venv-stable-ts', 'bin', 'python');
  const pythonExec = fs.existsSync(venvPython) ? venvPython : 'python3';
  const scriptPath = path.join(base, 'scripts', 'generate_subtitles.py');

  if (!fs.existsSync(scriptPath)) {
    console.error('generate_subtitles.py not found at', scriptPath);
    return res.status(500).json({ error: 'Subtitle script not found' });
  }

  const parentDir = path.dirname(resolvedPath);
  const args = [scriptPath, resolvedPath, '--venv', path.join(base, '.venv-stable-ts'), '--output-dir', parentDir];

  try {
    console.log('Spawning subtitle generator with args:', args);
    const child = spawn(pythonExec, args, { cwd: base, detached: true });
    child.stdout.on('data', (data) => {
      console.log(`[subtitles stdout] ${data}`);
    });
    child.stderr.on('data', (data) => {
      console.error(`[subtitles stderr] ${data}`);
    });
    child.on('close', (code) => {
      console.log(`generate_subtitles finished with code ${code}`);
      const io = req.app.get('io');
      if (io) {
        io.emit('subtitles-generated', { path: resolvedPath, code });
      }
    });
    child.unref();

    return res.json({ success: true, message: 'Subtitle generation started' });
  } catch (err) {
    console.error('Error spawning subtitle generator:', err);
    return res.status(500).json({ error: 'Failed to start subtitle generation', details: err.message });
  }
});

// Serve subtitles as WebVTT for a given video file path
router.get('/subtitles', (req, res) => {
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

  // Serve existing VTT directly
  if (fs.existsSync(vttPath)) {
    return res.sendFile(vttPath, { headers: { 'Content-Type': 'text/vtt; charset=utf-8' } });
  }

  // If SRT exists, convert to WebVTT on-the-fly
  if (fs.existsSync(srtPath)) {
    try {
      let srt = fs.readFileSync(srtPath, 'utf8');
      // Normalize line endings
      srt = srt.replace(/\r\n?/g, '\n');
      // Remove numeric indices (lines with only a number)
      srt = srt.replace(/^\d+\n/gm, '');
      // Convert timestamp commas to dots: 00:00:00,000 -> 00:00:00.000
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

module.exports = router;

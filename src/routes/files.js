const express = require('express');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const multer = require('multer');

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
router.get('/files', (req, res) => {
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

// Upload file
router.post('/upload', upload.single('file'), (req, res) => {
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

// Stream video file with Range support for browser playback
router.get('/video', (req, res) => {
  const filePath = req.query.path;
  console.log('/api/video requested for path:', filePath);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  const resolvedPath = path.resolve(filePath);
  // Security: ensure the requested file is inside allowed path
  if (!resolvedPath.startsWith(config.allowedPathPrefix)) {
    return res.status(403).send('Access denied');
  }

  const stat = fs.statSync(resolvedPath);
  const fileSize = stat.size;
  const range = req.headers.range;

  // Basic MIME mapping for common video formats
  const ext = path.extname(resolvedPath).toLowerCase();
  const mimeMap = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mov': 'video/quicktime',
    '.ts': 'video/mp2t'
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

// Debug test route
router.get('/test', (req, res) => {
  res.json({ success: true, message: 'filesRouter test route active' });
});

// Rename file
router.post('/rename', (req, res) => {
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

// Delete file or directory with typed confirmation
function handleDeleteRequest(req, res) {
  console.log('Received delete request', req.body && req.body.filePath);
  const { filePath, confirmName, recursive = false } = req.body;

  if (!filePath || !confirmName) {
    return res.status(400).json({ error: 'Missing filePath or confirmation name' });
  }

  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  // Security: resolve realpath and ensure it's under allowed prefix
  try {
    const allowedReal = fs.realpathSync(config.allowedPathPrefix);
    const resolvedReal = fs.realpathSync(resolvedPath);
    if (!resolvedReal.startsWith(allowedReal)) {
      return res.status(403).json({ error: 'Access denied' });
    }
  } catch (err) {
    console.error('Realpath error', err);
    return res.status(500).json({ error: 'Internal error' });
  }

  const basename = path.basename(resolvedPath);
  if (basename !== confirmName) {
    return res.status(400).json({ error: 'Confirmation name does not match file name' });
  }

  // refuse to delete the storage root
  const resolvedStorage = path.resolve(config.storagePath);
  if (resolvedPath === resolvedStorage) {
    return res.status(403).json({ error: 'Refusing to delete storage root' });
  }

  try {
    const stat = fs.lstatSync(resolvedPath);
    if (stat.isDirectory()) {
      if (!recursive) {
        // only remove if empty, otherwise ask for recursive
        const files = fs.readdirSync(resolvedPath);
        if (files.length > 0) {
          return res.status(400).json({ error: 'Directory not empty; use recursive=true to remove' });
        }
        fs.rmdirSync(resolvedPath);
      } else {
        fs.rmSync(resolvedPath, { recursive: true, force: true });
      }
    } else {
      fs.unlinkSync(resolvedPath);
      // Also remove associated subtitle file(s) with same stem, if any
      try {
        const stem = path.basename(resolvedPath, path.extname(resolvedPath));
        const parentDir = path.dirname(resolvedPath);
        const srtCandidate = path.join(parentDir, `${stem}.srt`);
        if (fs.existsSync(srtCandidate)) {
          fs.unlinkSync(srtCandidate);
          console.log('Also deleted associated subtitle', srtCandidate);
        }
      } catch (e) {
        console.error('Error deleting associated subtitles:', e);
      }
    }

    return res.json({ success: true, message: 'Deleted successfully', path: resolvedPath });
  } catch (err) {
    console.error('Error deleting', err);
    return res.status(500).json({ error: 'Failed to delete file: ' + err.message });
  }
}

router.post('/delete', handleDeleteRequest);
router.post('/files/delete', handleDeleteRequest);

// Test route to confirm POST works
// debug route removed

module.exports = router;

// Export helper for external usage (server-level aliases)
module.exports.handleDeleteRequest = handleDeleteRequest;

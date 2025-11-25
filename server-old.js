// Add a config option at the top
const config = {
  player: 'vlc', //or MPV, Default to VLC for better compatibility
  hardwareAcceleration: true,
  vlcWithHardwareAcceleration: true
};

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const { spawn, exec } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

let mpvProcess = null;

app.use(express.static('public'));
app.use(express.json());

// Serve streaming files
app.use('/stream', express.static('/tmp/stream'));

// File browser API - list directory contents
app.get('/api/files', (req, res) => {
  let dirPath = req.query.path;

  // Default to home/storage if no path provided
  if (!dirPath) {
    dirPath = '/home/pi/storage';
  }

  // Security: Ensure path is within allowed directories
  const resolvedPath = path.resolve(dirPath);
  if (!resolvedPath.startsWith('/home/pi/')) {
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

// Routes for local playback (to TV)
app.post('/play/tv', (req, res) => {
  const filePath = req.body.filePath;

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }

  playOnTV(filePath);
  res.json({
    status: 'playing_on_tv',
    file: path.basename(filePath),
    message: `Now playing on TV: ${path.basename(filePath)}`
  });
});

// Routes for streaming (to browser/other devices)
app.post('/play/stream', (req, res) => {
  const filePath = req.body.filePath;

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(400).json({ error: 'File does not exist' });
  }

  startStreaming(filePath);
  res.json({
    status: 'streaming',
    file: path.basename(filePath),
    streamUrl: `/stream/playlist.m3u8?t=${Date.now()}`,
    message: `Streaming: ${path.basename(filePath)}`
  });
});

function playOnTV(filePath) {
  // Kill existing processes
  stopCurrentPlayback();


  // Play directly to TV via HDMI
  if (config.player === 'vlc') {
    console.log(`🎬 Playing VLC on TV: ${filePath}`);
    const vlcArgs = [
      '--fullscreen',
      '--no-video-title-show',
      '--no-osd',
      '--extraintf', 'http', // Enable HTTP interface for control
      '--http-host', 'localhost',
      '--http-port', '8080',
      '--http-password', 'vlcremote',
      '-A', 'alsa', // Use ALSA audio output
      '--alsa-audio-device=plughw:CARD=vc4hdmi0,DEV=0', // HDMI audio device with format conversion
      filePath
    ];

    // VLC command
    console.log('VLC command: cvlc', vlcArgs.join(' '));
    mpvProcess = spawn('cvlc', vlcArgs, {
      env: {
        ...process.env,
        DISPLAY: ':0',
        XAUTHORITY: '/home/pi/.Xauthority'
      },
      stdio: ['ignore', 'pipe', 'pipe'] // Capture output for debugging
    });

    mpvProcess.stdout.on('data', (data) => {
      console.log('VLC stdout:', data.toString().trim());
    });

    mpvProcess.stderr.on('data', (data) => {
      const output = data.toString().trim();
      // Only log actual errors, not info messages
      if (output.includes('error') && !output.includes('globalhotkeys')) {
        console.error('VLC error:', output);
      }
    });
  } else {
    // MPV command (optimized)
    console.log(`🎬 Playing MPV on TV: ${filePath}`);

    mpvProcess = spawn('mpv', [
      '--fs',
      '--hwdec=mmal-copy',  // Use mmal-copy for better performance
      '--hwdec-codecs=all',

      '--audio-device=alsa/plughw:1,0',
      '--input-ipc-server=/tmp/mpvsocket',  // Enable IPC
      '--keep-open=yes',  // Keep window open when playback ends
      '--cache=yes',
      '--cache-secs=30',  // Increase cache for smoother seeking
      '--demuxer-max-bytes=500M',  // Increase demuxer cache
      '--demuxer-readahead-secs=60',  // More readahead
      '--video-sync=display-resample',
      '--interpolation=yes',
      '--video-latency-hacks=yes',
      filePath
    ], {
      env: { ...process.env, DISPLAY: ':0' },
      stdio: 'ignore'
    });

  }

  mpvProcess.on('close', (code) => {
    console.log(`🎬 ${config.player} process exited with code ${code}`);
    mpvProcess = null;
    io.emit('playback-status', { status: 'stopped' });
  });

  mpvProcess.on('error', (err) => {
    console.error(`🎬 ${config.player} process error:`, err);
    io.emit('playback-status', {
      status: 'error',
      error: `Failed to start ${config.player}: ${err.message}`
    });
  });


  io.emit('playback-status', {
    status: 'playing',
    mode: 'tv',
    file: path.basename(filePath),
    controls: true  // Signal that controls are available for both players
  });
}

// Helper function to send commands to VLC via HTTP interface
function sendVLCCommand(command) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const auth = 'Basic ' + Buffer.from(':vlcremote').toString('base64');

    // Build path - if command has &, it's already formatted as query params
    const path = command ? `/requests/status.json?command=${command}` : '/requests/status.json';

    const options = {
      hostname: 'localhost',
      port: 8080,
      path: path,
      method: 'GET',
      headers: {
        'Authorization': auth
      }
    };

    console.log('VLC HTTP: Sending command:', command || '(status check)');

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve(data);
      });
    });

    req.on('error', (err) => {
      console.error('VLC HTTP error:', err.message);
      reject(err);
    });

    req.end();
  });
}

// Old D-Bus function (keeping for reference, but not used)
function sendVLCCommandDbus(command) {
  return new Promise((resolve, reject) => {
    // VRC can be controlled via RC interface or HTTP
    // For now, let's use dbus (most reliable on Pi)
    const dbusCommand = `dbus-send --print-reply --dest=org.mpris.MediaPlayer2.vlc /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player.${command}`;

    exec(dbusCommand, (error, stdout, stderr) => {
      if (error) {
        console.error('VLC command error:', error);
        reject(error);
      } else {
        resolve(stdout);
      }
    });
  });
}




app.post('/control/seek', async (req, res) => {
  const { seconds } = req.body;

  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    if (config.player === 'mpv') {
      const command = JSON.stringify({
        command: ['seek', seconds, 'relative']
      });
      await sendMPVCommand(command);
      res.json({ status: 'seeked', seconds: seconds, player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC HTTP API seeking - need to get current time, then seek absolute
      // First get current status
      const statusData = await sendVLCCommand('');
      const status = JSON.parse(statusData);
      const currentTime = status.time || 0;
      const newTime = currentTime + seconds;

      // Seek to absolute time in seconds
      await sendVLCCommand(`seek&val=${newTime}`);
      res.json({ status: 'seeked', seconds: seconds, currentTime: newTime, player: 'vlc' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Seek failed: ' + error.message });
  }
});

app.post('/control/pause', async (req, res) => {
  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    if (config.player === 'mpv') {
      const command = JSON.stringify({
        command: ['set', 'pause', true]
      });
      await sendMPVCommand(command);
      res.json({ status: 'paused', player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC HTTP API pause command
      await sendVLCCommand('pl_pause');
      res.json({ status: 'paused', player: 'vlc' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Pause failed: ' + error.message });
  }
});

app.post('/control/resume', async (req, res) => {
  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    if (config.player === 'mpv') {
      const command = JSON.stringify({
        command: ['set', 'pause', false]
      });
      await sendMPVCommand(command);
      res.json({ status: 'playing', player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC HTTP API play/resume command
      await sendVLCCommand('pl_pause');
      res.json({ status: 'playing', player: 'vlc' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Resume failed: ' + error.message });
  }
});

// Absolute seek endpoint
app.post('/control/seek-absolute', async (req, res) => {
  const { time } = req.body;

  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    if (config.player === 'mpv') {
      const command = JSON.stringify({
        command: ['seek', time, 'absolute']
      });
      await sendMPVCommand(command);
      res.json({ status: 'seeked', time: time, player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC HTTP API - seek to absolute time in seconds
      await sendVLCCommand(`seek&val=${time}`);
      res.json({ status: 'seeked', time: time, player: 'vlc' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Absolute seek failed: ' + error.message });
  }
});

// Status endpoint to get current playback position
app.get('/control/status', async (req, res) => {
  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  try {
    if (config.player === 'mpv') {
      // Get MPV status
      const command = JSON.stringify({
        command: ['get_property', 'time-pos']
      });
      const result = await sendMPVCommand(command);
      res.json({ time: result.data || 0, player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC HTTP API - get current status
      const statusData = await sendVLCCommand('');
      const status = JSON.parse(statusData);
      res.json({
        time: status.time || 0,
        length: status.length || 0,
        position: status.position || 0,
        player: 'vlc'
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Status check failed: ' + error.message });
  }
});

// Volume control endpoint
app.post('/control/volume', async (req, res) => {
  const { volume } = req.body;

  if (!mpvProcess) {
    return res.status(400).json({ error: 'No media playing' });
  }

  // Validate volume (0-100)
  const vol = Math.max(0, Math.min(100, parseInt(volume)));

  try {
    if (config.player === 'mpv') {
      const command = JSON.stringify({
        command: ['set_property', 'volume', vol]
      });
      await sendMPVCommand(command);
      res.json({ status: 'volume_set', volume: vol, player: 'mpv' });
    } else if (config.player === 'vlc') {
      // VLC uses 0-512 scale, convert from 0-100
      const vlcVolume = Math.round((vol / 100) * 512);
      await sendVLCCommand(`volume&val=${vlcVolume}`);
      res.json({ status: 'volume_set', volume: vol, player: 'vlc' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Volume control failed: ' + error.message });
  }
});

app.post('/control/stop', (req, res) => {
  if (mpvProcess) {
    mpvProcess.kill();
    res.json({ status: 'stopped' });
  } else {
    res.json({ status: 'no_playback' });
  }
});

// Helper function to send commands to MPV
// Improve the MPV command function
function sendMPVCommand(command) {
  return new Promise((resolve, reject) => {
    const echoCmd = spawn('echo', [command]);
    const socatCmd = spawn('socat', ['-', '/tmp/mpvsocket']);

    echoCmd.stdout.pipe(socatCmd.stdin);

    let output = '';
    socatCmd.stdout.on('data', (data) => {
      output += data.toString();
    });

    socatCmd.on('close', (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(`Command failed with code ${code}`));
      }
    });

    socatCmd.on('error', (err) => {
      reject(err);
    });
  });
}

// Stop playback
app.post('/stop', (req, res) => {
  stopCurrentPlayback();
  res.json({ status: 'stopped', message: 'Playback stopped' });
  io.emit('playback-status', { status: 'stopped' });
});


app.get('/debug/stream', (req, res) => {
  exec('ls -la /tmp/stream/', (err, stdout, stderr) => {
    res.json({
      directoryExists: fs.existsSync('/tmp/stream'),
      files: stdout,
      error: err ? err.message : null
    });
  });
});


// Add this test route to check if FFmpeg works at all
app.get('/test/ffmpeg', (req, res) => {
  // Test if FFmpeg can process a simple file
  const testFile = '/home/pi/storage/test.mp4'; // Use a known working file

  if (!fs.existsSync(testFile)) {
    return res.json({ error: 'Test file not found, using any available file' });
  }

  const ffmpegTest = spawn('ffmpeg', [
    '-i', testFile,
    '-t', '5', // 5 seconds only
    '-f', 'null', '-'
  ]);

  let output = '';
  ffmpegTest.stderr.on('data', (data) => {
    output += data.toString();
  });

  ffmpegTest.on('close', (code) => {
    res.json({
      success: code === 0,
      exitCode: code,
      output: output
    });
  });
});

// Add this route to check the playlist content
app.get('/debug/playlist', (req, res) => {
  const playlistPath = '/tmp/stream/playlist.m3u8';

  if (fs.existsSync(playlistPath)) {
    const content = fs.readFileSync(playlistPath, 'utf8');
    res.json({
      exists: true,
      content: content,
      files: fs.readdirSync('/tmp/stream/')
    });
  } else {
    res.json({
      exists: false,
      files: fs.readdirSync('/tmp/stream/')
    });
  }
});

app.get('/api/video', (req, res) => {
  const filePath = req.query.path;

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  // Security check - ensure file is within allowed directories
  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith('/home/pi/')) {
    return res.status(403).send('Access denied');
  }

  if (range) {
    // Handle range requests for seeking
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(filePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': 'video/mp4',
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    // Full file request
    const head = {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes'
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
});
function stopCurrentPlayback() {
  if (mpvProcess) {
    mpvProcess.kill();
    mpvProcess = null;
  }

  // Clean up stream files
  exec('rm -rf /tmp/stream/*', () => { });
}

function getIPAddress() {
  const interfaces = require('os').networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const interface of interfaces[name]) {
      if (interface.family === 'IPv4' && !interface.internal) {
        return interface.address;
      }
    }
  }
  return 'localhost';
}


io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Send current playback status to newly connected client
  if (mpvProcess) {
    socket.emit('playback-status', {
      status: 'playing',
      mode: mpvProcess ? 'tv' : 'stream',
      controls: !!mpvProcess
    });
  } else {
    socket.emit('playback-status', { status: 'stopped' });
  }

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});
const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎬 Pi Media Server running!`);
  console.log(`📁 File Browser: http://${getIPAddress()}:${PORT}`);
  console.log(`📺 Play on TV or stream to any device`);
});
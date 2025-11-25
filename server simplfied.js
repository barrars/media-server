// Add a config option at the top
const config = {
    player: 'vlc', // or 'vlc' - change this to test
    hardwareAcceleration: true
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
let streamProcess = null;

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
        // VLC command
        mpvProcess = spawn('vlc', [
            '--fullscreen',
            // '--avcodec-hw=any',
            // '--ffmpeg-hw',
            // '--alsa-audio-device=plughw:1,0',
            filePath
        ], {
            env: { ...process.env, DISPLAY: ':0' },
            // stdio: 'ignore'
        });
    } else {
        // MPV command (optimized)
        console.log(`🎬 Playing MPV on TV: ${filePath}`);

        mpvProcess = spawn('mpv', [
            '--fs',
            '--hwdec=mmal',
            '--profile=fast',
            // '--cache=yes',
            // '--cache-secs=60',
            '--audio-device=alsa/plughw:1,0',
            // '--video-sync=display-resample',
            filePath
        ], {
            env: { ...process.env, DISPLAY: ':0' },
            // stdio: 'ignore'
        });
    }

    mpvProcess.stdout.on('data', (data) => {
        console.log(`${config.player} stdout:`, data.toString());
    });

    mpvProcess.stderr.on('data', (data) => {
        console.log(`${config.player} stderr:`, data.toString());
    });

    mpvProcess.on('close', (code) => {
        console.log(`🎬 ${config.player} process exited with code ${code}`);
        mpvProcess = null;
        io.emit('playback-status', { status: 'stopped' });
    });

    mpvProcess.on('error', (err) => {
        console.log(`🎬 ${config.player} process error:`, err);
    });

    io.emit('playback-status', {
        status: 'playing',
        mode: 'tv',
        file: path.basename(filePath)
    });
}

function startStreaming(filePath) {
    // Kill existing processes
    stopCurrentPlayback();

    console.log(`📱 Starting stream: ${filePath}`);

    // Create stream directory
    exec('mkdir -p /tmp/stream', (err) => {
        if (err) {
            console.error('Error creating stream directory:', err);
            return;
        }

        // Use ffmpeg to create HLS stream
        streamProcess = spawn('ffmpeg', [
            '-i', filePath,
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-maxrate', '2000k',
            '-bufsize', '4000k',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-b:a', '128k',
            '-f', 'hls',
            '-hls_time', '4',
            '-hls_list_size', '10',
            '-hls_wrap', '20',
            '-hls_segment_filename', '/tmp/stream/segment%03d.ts',
            '/tmp/stream/playlist.m3u8'
        ]);

        streamProcess.stderr.on('data', (data) => {
            console.log('FFmpeg:', data.toString());
        });

        streamProcess.on('close', () => {
            console.log('📱 Stream stopped');
            streamProcess = null;
            io.emit('playback-status', { status: 'stopped' });
        });

        io.emit('playback-status', {
            status: 'playing',
            mode: 'stream',
            file: path.basename(filePath),
            streamUrl: `/stream/playlist.m3u8?t=${Date.now()}`
        });
    });
}

// Stop playback
app.post('/stop', (req, res) => {
    stopCurrentPlayback();
    res.json({ status: 'stopped', message: 'Playback stopped' });
    io.emit('playback-status', { status: 'stopped' });
});

function stopCurrentPlayback() {
    if (mpvProcess) {
        mpvProcess.kill();
        mpvProcess = null;
    }
    if (streamProcess) {
        streamProcess.kill();
        streamProcess = null;
    }
    // Clean up stream files
    exec('rm -rf /tmp/stream/*', () => {});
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

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`🎬 Pi Media Server running!`);
    console.log(`📁 File Browser: http://${getIPAddress()}:${PORT}`);
    console.log(`📺 Play on TV or stream to any device`);
});
const { spawn } = require('child_process');
const config = require('./config');

let playerProcess = null;

function playOnTV(filePath, io) {
  // Kill existing processes
  stopPlayback();

  if (config.player === 'vlc') {
    playVLC(filePath, io);
  } else {
    playMPV(filePath, io);
  }
}

function playVLC(filePath, io) {
  console.log(`🎬 Playing VLC on TV: ${filePath}`);

  const vlcArgs = [
    '--fullscreen',
    '--no-video-title-show',
    '--no-osd',
    '--quiet',
    '--intf', 'dummy',
    '--extraintf', 'http',
    '--http-host', config.vlc.httpHost,
    '--http-port', config.vlc.httpPort.toString(),
    '--http-password', config.vlc.httpPassword,
    '-A', 'alsa',
    '--alsa-audio-device=' + config.vlc.audioDevice,
    filePath
  ];

  console.log('VLC command: cvlc', vlcArgs.join(' '));

  playerProcess = spawn('cvlc', vlcArgs, {
    env: {
      ...process.env,
      DISPLAY: ':0',
      XAUTHORITY: '/home/pi/.Xauthority'
    },
    stdio: 'ignore'
  });

  playerProcess.on('close', (code) => {
    console.log(`🎬 VLC process exited with code ${code}`);
    playerProcess = null;
    io.emit('playback-status', { status: 'stopped' });
  });

  playerProcess.on('error', (err) => {
    console.error(`🎬 VLC process error:`, err);
    io.emit('playback-status', {
      status: 'error',
      error: `Failed to start VLC: ${err.message}`
    });
  });

  io.emit('playback-status', {
    status: 'playing',
    mode: 'tv',
    file: require('path').basename(filePath),
    controls: true
  });
}

function playMPV(filePath, io) {
  console.log(`🎬 Playing MPV on TV: ${filePath}`);

  playerProcess = spawn('mpv', [
    '--fs',
    '--hwdec=mmal-copy',
    '--hwdec-codecs=all',
    '--audio-device=' + config.mpv.audioDevice,
    '--input-ipc-server=' + config.mpv.socketPath,
    '--keep-open=yes',
    '--cache=yes',
    '--cache-secs=30',
    '--demuxer-max-bytes=500M',
    '--demuxer-readahead-secs=60',
    '--video-sync=display-resample',
    '--interpolation=yes',
    '--video-latency-hacks=yes',
    filePath
  ], {
    env: { ...process.env, DISPLAY: ':0' },
    stdio: 'ignore'
  });

  playerProcess.on('close', (code) => {
    console.log(`🎬 MPV process exited with code ${code}`);
    playerProcess = null;
    io.emit('playback-status', { status: 'stopped' });
  });

  playerProcess.on('error', (err) => {
    console.error(`🎬 MPV process error:`, err);
    io.emit('playback-status', {
      status: 'error',
      error: `Failed to start MPV: ${err.message}`
    });
  });

  io.emit('playback-status', {
    status: 'playing',
    mode: 'tv',
    file: require('path').basename(filePath),
    controls: true
  });
}

function stopPlayback() {
  if (playerProcess) {
    playerProcess.kill();
    playerProcess = null;
    console.log('🛑 Playback stopped');
  }
}

function isPlaying() {
  return playerProcess !== null;
}

function getPlayerProcess() {
  return playerProcess;
}

module.exports = {
  playOnTV,
  stopPlayback,
  isPlaying,
  getPlayerProcess
};

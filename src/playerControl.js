const { spawn, exec } = require('child_process');
const config = require('./config');

// Helper function to send commands to VLC via HTTP interface
function sendVLCCommand(command) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const auth = 'Basic ' + Buffer.from(':' + config.vlc.httpPassword).toString('base64');

    const path = command ? `/requests/status.json?command=${command}` : '/requests/status.json';

    const options = {
      hostname: config.vlc.httpHost,
      port: config.vlc.httpPort,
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

// Helper function to send commands to MPV
function sendMPVCommand(command) {
  return new Promise((resolve, reject) => {
    const echoCmd = spawn('echo', [command]);
    const socatCmd = spawn('socat', ['-', config.mpv.socketPath]);

    echoCmd.stdout.pipe(socatCmd.stdin);

    let output = '';
    socatCmd.stdout.on('data', (data) => {
      output += data.toString();
    });

    socatCmd.on('close', (code) => {
      if (code === 0) {
        try {
          resolve(JSON.parse(output));
        } catch (e) {
          resolve(output);
        }
      } else {
        reject(new Error(`socat exited with code ${code}`));
      }
    });

    socatCmd.on('error', (err) => {
      reject(err);
    });
  });
}

// Seek relative
async function seek(seconds) {
  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['seek', seconds, 'relative']
    });
    return await sendMPVCommand(command);
  } else {
    // VLC - get current time, then seek absolute
    const statusData = await sendVLCCommand('');
    const status = JSON.parse(statusData);
    const currentTime = status.time || 0;
    const newTime = currentTime + seconds;
    return await sendVLCCommand(`seek&val=${newTime}`);
  }
}

// Seek absolute
async function seekAbsolute(time) {
  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['seek', time, 'absolute']
    });
    return await sendMPVCommand(command);
  } else {
    return await sendVLCCommand(`seek&val=${time}`);
  }
}

// Pause
async function pause() {
  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['set', 'pause', true]
    });
    return await sendMPVCommand(command);
  } else {
    return await sendVLCCommand('pl_pause');
  }
}

// Resume
async function resume() {
  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['set', 'pause', false]
    });
    return await sendMPVCommand(command);
  } else {
    return await sendVLCCommand('pl_pause');
  }
}

// Get status
async function getStatus() {
  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['get_property', 'time-pos']
    });
    const result = await sendMPVCommand(command);
    return { time: result.data || 0, player: 'mpv' };
  } else {
    const statusData = await sendVLCCommand('');
    const status = JSON.parse(statusData);
    return {
      time: status.time || 0,
      length: status.length || 0,
      position: status.position || 0,
      player: 'vlc'
    };
  }
}

// Set volume (0-100)
async function setVolume(volume) {
  const vol = Math.max(0, Math.min(100, parseInt(volume)));

  if (config.player === 'mpv') {
    const command = JSON.stringify({
      command: ['set_property', 'volume', vol]
    });
    return await sendMPVCommand(command);
  } else {
    // VLC uses 0-512 scale, convert from 0-100
    const vlcVolume = Math.round((vol / 100) * 512);
    return await sendVLCCommand(`volume&val=${vlcVolume}`);
  }
}

module.exports = {
  seek,
  seekAbsolute,
  pause,
  resume,
  getStatus,
  setVolume
};

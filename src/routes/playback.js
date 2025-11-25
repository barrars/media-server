const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const player = require('../player');
const playerControl = require('../playerControl');

const router = express.Router();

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

module.exports = router;

import { state } from './state.js';

export function initializeEventListeners(deps = {}) {
  const { seekToAbsoluteTime, seekToTime, setVolume, initializeSocket } = deps;

  // Time slider
  const timeSlider = document.getElementById('timeSlider');
  timeSlider.addEventListener('mousedown', () => { state.isSliderSeeking = true; });
  timeSlider.addEventListener('mouseup', async () => {
    state.isSliderSeeking = false;
    if (typeof seekToAbsoluteTime === 'function') await seekToAbsoluteTime(parseInt(timeSlider.value));
  });
  timeSlider.addEventListener('touchend', async () => {
    state.isSliderSeeking = false;
    if (typeof seekToAbsoluteTime === 'function') await seekToAbsoluteTime(parseInt(timeSlider.value));
  });

  // Time input
  document.getElementById('timeInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && typeof seekToTime === 'function') seekToTime();
  });

  // Volume slider
  const volumeSlider = document.getElementById('volumeSlider');
  volumeSlider.addEventListener('input', (e) => {
    updateVolumeDisplay(parseInt(e.target.value));
  });
  volumeSlider.addEventListener('change', (e) => {
    if (typeof setVolume === 'function') setVolume(parseInt(e.target.value));
  });

  // Initialize volume display
  updateVolumeDisplay(100);

  // Socket.io connection
  if (typeof io !== 'undefined' && typeof initializeSocket === 'function') {
    initializeSocket();
  }
}

export function updateVolumeDisplay(volume) {
  document.getElementById('volumeSlider').value = volume;
  document.getElementById('volumeDisplay').textContent = volume + '%';

  const slider = document.getElementById('volumeSlider');
  slider.style.background = `linear-gradient(to right, #667eea 0%, #667eea ${volume}%, #ddd ${volume}%, #ddd 100%)`;
}

export function resetControls() {
  document.getElementById('pauseBtn').style.display = 'inline-block';
  document.getElementById('resumeBtn').style.display = 'none';
  document.getElementById('currentTime').textContent = '0:00';
  document.getElementById('totalTime').textContent = '0:00';
  document.getElementById('timeSlider').value = 0;
}

export function updateStatus(message, status) {
  const statusEl = document.getElementById('status');
  statusEl.textContent = `Status: ${message}`;
  statusEl.className = `status ${status}`;
}

export function toggleFullscreen() {
  const videoPlayer = document.getElementById('videoPlayer');
  if (videoPlayer.requestFullscreen) {
    videoPlayer.requestFullscreen();
  } else if (videoPlayer.webkitRequestFullscreen) {
    videoPlayer.webkitRequestFullscreen();
  } else if (videoPlayer.msRequestFullscreen) {
    videoPlayer.msRequestFullscreen();
  }
}

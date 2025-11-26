import { state } from './js/state.js';
import { loadFiles, selectFileByPath, goHome } from './js/fileBrowser.js';
import { initializeUpload } from './js/upload.js';
import { initializeSearch, handleSearchResultClick } from './js/search.js';
import { initializeEventListeners, updateVolumeDisplay, updateStatus, resetControls, toggleFullscreen } from './js/ui.js';
import { generateSubtitles } from './js/subtitles.js';
import { playOnTV, startStreaming, pausePlayback, resumePlayback, stopPlayback, seek, seekToAbsoluteTime, seekToTime, setVolume, adjustVolume, toggleSubtitles } from './js/playback.js';
import { initializeSocket } from './js/socketManager.js';

// Track current playback mode
let currentPlaybackMode = null; // 'tv' | 'stream' | null

// Toggle TV playback
async function toggleTV() {
  const tvBtn = document.getElementById('tvBtn');

  if (currentPlaybackMode === 'tv') {
    // Stop playback
    await stopPlayback();
    setPlaybackMode(null);
  } else {
    // Stop any existing playback first
    if (currentPlaybackMode) {
      await stopPlayback();
    }
    // Start TV playback
    await playOnTV();
    setPlaybackMode('tv');
  }
}

// Toggle Stream playback
async function toggleStream() {
  const streamBtn = document.getElementById('streamBtn');

  if (currentPlaybackMode === 'stream') {
    // Stop playback
    await stopPlayback();
    setPlaybackMode(null);
  } else {
    // Stop any existing playback first
    if (currentPlaybackMode) {
      await stopPlayback();
    }
    // Start streaming
    await startStreaming();
    setPlaybackMode('stream');
  }
}

// Update button states based on playback mode
function setPlaybackMode(mode) {
  currentPlaybackMode = mode;

  const tvBtn = document.getElementById('tvBtn');
  const streamBtn = document.getElementById('streamBtn');

  // Reset both buttons
  tvBtn.classList.remove('playing');
  streamBtn.classList.remove('playing');
  tvBtn.innerHTML = '📺 Play on TV';
  streamBtn.innerHTML = '📱 Stream Here';

  if (mode === 'tv') {
    tvBtn.classList.add('playing');
    tvBtn.innerHTML = '⏹️ Stop TV';
  } else if (mode === 'stream') {
    streamBtn.classList.add('playing');
    streamBtn.innerHTML = '⏹️ Stop Stream';
  }
}

// Override stopPlayback to also reset button states
const originalStopPlayback = stopPlayback;
async function wrappedStopPlayback() {
  await originalStopPlayback();
  setPlaybackMode(null);
}

// Expose functions to window for inline handlers and older code
window.toggleTV = toggleTV;
window.toggleStream = toggleStream;
window.playOnTV = playOnTV;
window.startStreaming = startStreaming;
window.toggleSubtitles = toggleSubtitles;
window.pausePlayback = pausePlayback;
window.resumePlayback = resumePlayback;
window.stopPlayback = wrappedStopPlayback;
window.seek = seek;
window.seekToTime = seekToTime;
window.goHome = goHome;
window.adjustVolume = adjustVolume;
window.setVolume = setVolume;
window.toggleFullscreen = toggleFullscreen;
window.handleSearchResultClick = handleSearchResultClick;
window.generateSubtitles = generateSubtitles;
window.setPlaybackMode = setPlaybackMode;

// Toggle upload zone visibility
function toggleUploadZone() {
  const uploadZone = document.getElementById('uploadZone');
  const toggleBtn = document.getElementById('uploadToggleBtn');
  uploadZone.classList.toggle('collapsed');
  toggleBtn.textContent = uploadZone.classList.contains('collapsed') ? '☰ Upload' : '✕ Close';
}
window.toggleUploadZone = toggleUploadZone;

document.addEventListener('DOMContentLoaded', function() {
  loadFiles(state.currentPath);
  initializeEventListeners({ seekToAbsoluteTime, seekToTime, setVolume, initializeSocket });
  initializeUpload();
  initializeSearch();
});

// Export some objects for console debugging if needed
export { state, loadFiles, initializeSearch, initializeUpload, setPlaybackMode };

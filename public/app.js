import { state } from './js/state.js';
import { loadFiles, selectFileByPath, goHome } from './js/fileBrowser.js';
import { initializeUpload } from './js/upload.js';
import { initializeSearch, handleSearchResultClick } from './js/search.js';
import { initializeEventListeners, updateVolumeDisplay, updateStatus, resetControls, toggleFullscreen } from './js/ui.js';
import { generateSubtitles } from './js/subtitles.js';
import { playOnTV, startStreaming, pausePlayback, resumePlayback, stopPlayback, seek, seekToAbsoluteTime, seekToTime, setVolume, adjustVolume, toggleSubtitles } from './js/playback.js';
import { initializeSocket } from './js/socketManager.js';

// Expose functions to window for inline handlers and older code
window.playOnTV = playOnTV;
window.startStreaming = startStreaming;
window.toggleSubtitles = toggleSubtitles;
window.pausePlayback = pausePlayback;
window.resumePlayback = resumePlayback;
window.stopPlayback = stopPlayback;
window.seek = seek;
window.seekToTime = seekToTime;
window.goHome = goHome;
window.adjustVolume = adjustVolume;
window.setVolume = setVolume;
window.toggleFullscreen = toggleFullscreen;
window.handleSearchResultClick = handleSearchResultClick;
window.generateSubtitles = generateSubtitles;

document.addEventListener('DOMContentLoaded', function() {
  loadFiles(state.currentPath);
  initializeEventListeners({ seekToAbsoluteTime, seekToTime, setVolume, initializeSocket });
  initializeUpload();
  initializeSearch();
});

// Export some objects for console debugging if needed
export { state, loadFiles, initializeSearch, initializeUpload };

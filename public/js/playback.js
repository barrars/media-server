import { state, setSelectedFile } from './state.js';
import { formatTime } from './utils.js';
import { updateVolumeDisplay, updateStatus, resetControls } from './ui.js';

export async function playOnTV() {
  if (!state.selectedFile) {
    alert('Please select a file first');
    return;
  }

  try {
    const response = await fetch('/play/tv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: state.selectedFile.path })
    });
    const result = await response.json();

    if (result.error) {
      alert('Error: ' + result.error);
    } else {
      updateStatus(result.message, 'playing');
      startTimeUpdates();
    }
  } catch (error) {
    alert('Error playing file: ' + error.message);
  }
}

export async function startStreaming() {
  if (!state.selectedFile) {
    alert('Please select a file first');
    return;
  }

  try {
    const streamUrl = `/api/video?path=${encodeURIComponent(state.selectedFile.path)}&t=${Date.now()}`;

    // Guess contentType from extension so we can check browser support before setting src
    const pathParts = state.selectedFile.path.split('.');
    const ext = pathParts.length > 1 ? pathParts[pathParts.length - 1].toLowerCase() : '';
    let contentTypeGuess = 'video/mp4';
    if (ext === 'mkv') contentTypeGuess = 'video/x-matroska';
    else if (ext === 'avi') contentTypeGuess = 'video/x-msvideo';
    else if (ext === 'webm') contentTypeGuess = 'video/webm';
    else if (ext === 'mov') contentTypeGuess = 'video/quicktime';
    else if (ext === 'ts') contentTypeGuess = 'video/mp2t';

    const videoPlayer = document.getElementById('videoPlayer');
    if (videoPlayer && typeof videoPlayer.canPlayType === 'function') {
      const support = videoPlayer.canPlayType(contentTypeGuess) || '';
      if (!support) {
        console.warn(`Browser doesn't report support for ${contentTypeGuess} - video may not be visible`);
        // Optional: notify user via UI instead of alert in production
        // alert(`Your browser may not support playing this file type: ${ext.toUpperCase()}. Try streaming a different file or use an external player.`);
      }
    }
    await streamToPlayer(streamUrl, state.selectedFile.path);
    console.log('Direct video URL:', streamUrl);
    updateStatus(`Streaming: ${state.selectedFile.name}`, 'streaming');

  } catch (error) {
    alert('Error streaming file: ' + error.message);
  }
}

export async function stopPlayback() {
  if (typeof state.hls !== 'undefined' && state.hls) {
    state.hls.destroy();
    state.hls = null;
  }

  try {
    const response = await fetch('/control/stop', { method: 'POST' });
    const result = await response.json();

    if (!result.error) {
      resetControls();
      // Clear the video element to remove any leftover src / tracks
      clearVideoPlayer();
      document.getElementById('streamingSection').style.display = 'none';
      updateStatus('Playback stopped', 'stopped');
      stopTimeUpdates();
    }
  } catch (error) {
    console.error('Error stopping:', error);
  }
}

function clearVideoPlayer() {
  try {
    const videoPlayer = document.getElementById('videoPlayer');
    if (!videoPlayer) return;

    // Pause playback
    if (!videoPlayer.paused) {
      videoPlayer.pause();
    }

    // Remove any tracks
    const tracks = Array.from(videoPlayer.querySelectorAll('track'));
    tracks.forEach(t => t.remove());

    // Remove source elements and clear src attribute
    videoPlayer.removeAttribute('src');
    videoPlayer.innerHTML = '';
    videoPlayer.load();

    // Destroy any HLS instance if present
    if (typeof state.hls !== 'undefined' && state.hls) {
      try { state.hls.destroy(); } catch (e) { /* ignore */ }
      state.hls = null;
    }
  } catch (e) {
    console.warn('clearVideoPlayer error:', e);
  }
}

// Apply a given stream URL (from server or local) to the shared video player.
export async function streamToPlayer(streamUrl, filePath = null) {
  try {
    const videoPlayer = document.getElementById('videoPlayer');
    if (!videoPlayer) return;

    clearVideoPlayer();
    videoPlayer.src = streamUrl + (streamUrl.includes('?') ? '&t=' : '?t=') + Date.now();
  videoPlayer.controls = true;

    // Add subtitle track if present for a provided file path
    if (filePath) {
      try {
        const subtitleResp = await fetch(`/api/subtitles?path=${encodeURIComponent(filePath)}`);
        if (subtitleResp.ok) {
          const track = document.createElement('track');
          track.kind = 'subtitles';
          track.label = 'Subtitles';
          track.srclang = 'en';
          track.src = `/api/subtitles?path=${encodeURIComponent(filePath)}&t=${Date.now()}`;
          track.default = true;
          videoPlayer.appendChild(track);
        }
      } catch (err) {
        // ignore - no subs
      }
    }

    // Make sure streaming section and videoPlayer are visible
    const streamingSection = document.getElementById('streamingSection');
    if (streamingSection) streamingSection.style.display = 'block';
    videoPlayer.style.display = 'block';
    document.getElementById('streamingFileName').textContent = filePath ? filePath.split('/').pop() : '';
  videoPlayer.load();
  // Attach one-off event handlers to help trace playback problems
  videoPlayer.onloadedmetadata = () => console.log('VIDEO: loadedmetadata', videoPlayer.src);
  videoPlayer.oncanplay = () => console.log('VIDEO: canplay', videoPlayer.src);
  videoPlayer.onerror = (err) => console.error('VIDEO: error', videoPlayer.src, videoPlayer.error || err);
    try { await videoPlayer.play(); } catch (err) { /* ignore autoplay/permission */ }
  } catch (err) {
    console.error('streamToPlayer error:', err);
  }
}

export function toggleSubtitles() {
  try {
    const videoPlayer = document.getElementById('videoPlayer');
    const btn = document.getElementById('toggleSubtitlesBtn');
    if (!videoPlayer) return;
    const tracks = videoPlayer.textTracks;
    if (!tracks || tracks.length === 0) {
      alert('No subtitles available for this stream');
      return;
    }
    const track = tracks[0];
    if (track.mode === 'showing') {
      track.mode = 'disabled';
      if (btn) btn.textContent = 'Subtitles Off';
    } else {
      track.mode = 'showing';
      if (btn) btn.textContent = 'Subtitles On';
    }
  } catch (e) {
    console.error('toggleSubtitles error', e);
  }
}

export function pausePlayback() {
  try {
    fetch('/control/pause', { method: 'POST' }).then(response => {
      if (!response.ok) return;
      document.getElementById('pauseBtn').style.display = 'none';
      document.getElementById('resumeBtn').style.display = 'inline-block';
      updateStatus('Playback paused', 'playing');
    });
  } catch (error) {
    console.error('Error pausing:', error);
  }
}

export function resumePlayback() {
  try {
    fetch('/control/resume', { method: 'POST' }).then(response => {
      if (!response.ok) return;
      document.getElementById('pauseBtn').style.display = 'inline-block';
      document.getElementById('resumeBtn').style.display = 'none';
      updateStatus('Playback resumed', 'playing');
    });
  } catch (error) {
    console.error('Error resuming:', error);
  }
}

export async function seek(seconds) {
  try {
    const response = await fetch('/control/seek', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seconds: seconds })
    });

    if (!response.ok) return;
    setTimeout(updateTimeDisplay, 500);
  } catch (error) {
    console.error('Error seeking:', error);
  }
}

export async function seekToAbsoluteTime(seconds) {
  try {
    const response = await fetch('/control/seek-absolute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ time: seconds })
    });

    if (!response.ok) return;
    setTimeout(updateTimeDisplay, 500);
  } catch (error) {
    console.error('Error seeking:', error);
  }
}

export async function seekToTime() {
  const input = document.getElementById('timeInput').value.trim();
  if (!input) return;

  let seconds = 0;
  if (input.includes(':')) {
    const parts = input.split(':');
    const minutes = parseInt(parts[0]) || 0;
    const secs = parseInt(parts[1]) || 0;
    seconds = minutes * 60 + secs;
  } else {
    seconds = parseInt(input) || 0;
  }

  if (seconds >= 0) {
    await seekToAbsoluteTime(seconds);
    document.getElementById('timeInput').value = '';
  }
}

export async function updateTimeDisplay() {
  try {
    const response = await fetch('/control/status');
    if (!response.ok) return;

    const status = await response.json();

    if (status.time !== undefined && status.length !== undefined) {
      const currentTime = status.time;
      const totalTime = status.length;

      document.getElementById('currentTime').textContent = formatTime(currentTime);
      document.getElementById('totalTime').textContent = formatTime(totalTime);

      if (!state.isSliderSeeking && totalTime > 0) {
        const slider = document.getElementById('timeSlider');
        slider.max = totalTime;
        slider.value = currentTime;
      }
    }
  } catch (error) {
    // Silently fail - playback might not be active
  }
}

export function startTimeUpdates() {
  if (state.timeUpdateInterval) return;
  updateTimeDisplay();
  state.timeUpdateInterval = setInterval(updateTimeDisplay, 2000);
}

export function stopTimeUpdates() {
  if (state.timeUpdateInterval) {
    clearInterval(state.timeUpdateInterval);
    state.timeUpdateInterval = null;
  }
}

export async function setVolume(volume) {
  try {
    const response = await fetch('/control/volume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ volume: volume })
    });

    if (!response.ok) return;
    updateVolumeDisplay(volume);
  } catch (error) {
    console.error('Error setting volume:', error);
  }
}

export async function adjustVolume(delta) {
  const slider = document.getElementById('volumeSlider');
  const currentVolume = parseInt(slider.value);
  const newVolume = Math.max(0, Math.min(100, currentVolume + delta));
  await setVolume(newVolume);
}

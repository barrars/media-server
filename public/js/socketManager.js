import { updateStatus, resetControls } from './ui.js';
import { startTimeUpdates, stopTimeUpdates, streamToPlayer } from './playback.js';

export function initializeSocket() {
  const socket = io();

  socket.on('connect', () => {
    console.log('Connected to server');
    // Check if a subtitle generation is in progress
    checkActiveSubtitleJob();
  });

  socket.on('playback-status', (data) => {
    if (data.status === 'stopped') {
      updateStatus('Ready', 'stopped');
      stopTimeUpdates();
      resetControls();
      // Reset button states when stopped via socket
      if (typeof window.setPlaybackMode === 'function') {
        window.setPlaybackMode(null);
      }
    } else if (data.status === 'playing') {
      const message = data.mode === 'tv'
        ? `Playing on TV: ${data.file}`
        : `Streaming: ${data.file}`;
      updateStatus(message, data.status);
      startTimeUpdates();
      // Update button states based on mode
      if (typeof window.setPlaybackMode === 'function') {
        window.setPlaybackMode(data.mode);
      }
      if (data.mode === 'stream') {
        // Apply stream URL to the player (clears previous state & loads suggested subtitle track if available)
        try { streamToPlayer(data.streamUrl, data.videoPath || null); } catch (e) { console.warn('Failed to apply streaming URL via socket event', e); }
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from server');
  });

  // Notify UI when subtitles are generated (legacy event)
  socket.on('subtitles-generated', (data) => {
    console.log('Subtitles generated:', data);
  });

  // Handle subtitle generation progress
  socket.on('subtitles-progress', (data) => {
    console.log('Subtitle progress:', data);
    showSubtitleProgress(data);
  });
}

// Check if there's an active subtitle job when connecting/reconnecting
async function checkActiveSubtitleJob() {
  try {
    const response = await fetch('/api/subtitle-status');
    const data = await response.json();
    if (data.active) {
      console.log('Active subtitle job found:', data);
      showSubtitleProgress(data);
    }
  } catch (err) {
    console.error('Failed to check subtitle status:', err);
  }
}

// Cancel active subtitle generation
export async function cancelSubtitleGeneration() {
  try {
    const response = await fetch('/api/cancel-subtitles', { method: 'POST' });
    const data = await response.json();
    if (!response.ok) {
      console.error('Failed to cancel:', data.error);
    }
    return data;
  } catch (err) {
    console.error('Error cancelling subtitle generation:', err);
    throw err;
  }
}

// Show subtitle generation progress toast
function showSubtitleProgress(data) {
  let toast = document.getElementById('subtitle-toast');

  // Create toast if it doesn't exist
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'subtitle-toast';
    toast.className = 'subtitle-toast';
    document.body.appendChild(toast);
  }

  // Status icons and colors
  const statusConfig = {
    started: { icon: '🚀', color: '#3498db' },
    loading: { icon: '🧠', color: '#9b59b6' },
    extracting: { icon: '🎵', color: '#9b59b6' },
    transcribing: { icon: '⏳', color: '#f39c12' },
    finalizing: { icon: '📝', color: '#1abc9c' },
    completed: { icon: '✅', color: '#27ae60' },
    exists: { icon: 'ℹ️', color: '#3498db' },
    cancelled: { icon: '🛑', color: '#95a5a6' },
    error: { icon: '❌', color: '#e74c3c' }
  };

  const config = statusConfig[data.status] || { icon: '📄', color: '#666' };
  const isActive = ['started', 'loading', 'extracting', 'transcribing', 'finalizing'].includes(data.status);
  const showProgress = data.status === 'transcribing' && typeof data.progress === 'number';

  // Build progress bar HTML
  let progressHtml = '';
  if (showProgress) {
    progressHtml = `
      <div class="toast-progress-bar">
        <div class="toast-progress-fill" style="width: ${data.progress}%"></div>
      </div>
      <div class="toast-progress-text">${data.progress}%</div>
    `;
  } else if (isActive && data.status !== 'transcribing') {
    progressHtml = '<div class="toast-spinner"></div>';
  }

  // Build cancel button HTML
  const cancelHtml = isActive ? `
    <button class="toast-cancel-btn" onclick="window.cancelSubtitles()">Cancel</button>
  ` : '';

  // Calculate elapsed time if active
  let elapsedHtml = '';
  if (data.startTime && isActive) {
    const elapsed = Math.floor((Date.now() - data.startTime) / 1000);
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    elapsedHtml = `<div class="toast-elapsed">Elapsed: ${mins}:${secs.toString().padStart(2, '0')}</div>`;
  }

  toast.innerHTML = `
    <div class="toast-icon">${config.icon}</div>
    <div class="toast-content">
      <div class="toast-title">Subtitle Generation</div>
      <div class="toast-file" title="${data.file || ''}">${data.file || 'Unknown file'}</div>
      <div class="toast-message">${data.message}</div>
      ${progressHtml}
      ${elapsedHtml}
      ${cancelHtml}
    </div>
    <button class="toast-close" onclick="this.parentElement.classList.remove('show')">&times;</button>
  `;
  toast.style.borderLeftColor = config.color;
  toast.classList.add('show');

  // Auto-hide after completion, error, cancelled, or exists (with delay)
  if (['completed', 'error', 'exists', 'cancelled'].includes(data.status)) {
    setTimeout(() => {
      toast.classList.remove('show');
    }, 5000);
  }

  // Update elapsed time every second if active
  if (isActive && data.startTime) {
    // Clear existing interval if any
    if (window._subtitleElapsedInterval) {
      clearInterval(window._subtitleElapsedInterval);
    }
    window._subtitleElapsedInterval = setInterval(() => {
      const elapsedEl = toast.querySelector('.toast-elapsed');
      if (elapsedEl && data.startTime) {
        const elapsed = Math.floor((Date.now() - data.startTime) / 1000);
        const mins = Math.floor(elapsed / 60);
        const secs = elapsed % 60;
        elapsedEl.textContent = `Elapsed: ${mins}:${secs.toString().padStart(2, '0')}`;
      }
    }, 1000);
  } else if (window._subtitleElapsedInterval) {
    clearInterval(window._subtitleElapsedInterval);
    window._subtitleElapsedInterval = null;
  }
}

// Expose cancel function globally for the button onclick
window.cancelSubtitles = async function() {
  try {
    await cancelSubtitleGeneration();
  } catch (err) {
    console.error('Failed to cancel:', err);
  }
};

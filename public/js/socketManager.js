import { updateStatus, resetControls } from './ui.js';
import { startTimeUpdates, stopTimeUpdates, streamToPlayer } from './playback.js';

export function initializeSocket() {
  const socket = io();

  socket.on('connect', () => {
    console.log('Connected to server');
  });

  socket.on('playback-status', (data) => {
    if (data.status === 'stopped') {
      updateStatus('Ready', 'stopped');
      stopTimeUpdates();
      resetControls();
    } else if (data.status === 'playing') {
      const message = data.mode === 'tv'
        ? `Playing on TV: ${data.file}`
        : `Streaming: ${data.file}`;
      updateStatus(message, data.status);
      startTimeUpdates();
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
    extracting: { icon: '🎵', color: '#9b59b6' },
    transcribing: { icon: '⏳', color: '#f39c12' },
    finalizing: { icon: '📝', color: '#1abc9c' },
    completed: { icon: '✅', color: '#27ae60' },
    exists: { icon: 'ℹ️', color: '#3498db' },
    error: { icon: '❌', color: '#e74c3c' }
  };
  
  const config = statusConfig[data.status] || { icon: '📄', color: '#666' };
  
  toast.innerHTML = `
    <div class="toast-icon">${config.icon}</div>
    <div class="toast-content">
      <div class="toast-title">Subtitle Generation</div>
      <div class="toast-file">${data.file || 'Unknown file'}</div>
      <div class="toast-message">${data.message}</div>
      ${data.status === 'transcribing' ? '<div class="toast-spinner"></div>' : ''}
    </div>
    <button class="toast-close" onclick="this.parentElement.classList.remove('show')">&times;</button>
  `;
  toast.style.borderLeftColor = config.color;
  toast.classList.add('show');
  
  // Auto-hide after completion or error (with delay)
  if (data.status === 'completed' || data.status === 'error' || data.status === 'exists') {
    setTimeout(() => {
      toast.classList.remove('show');
    }, 5000);
  }
}

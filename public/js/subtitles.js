import { state } from './state.js';

export async function generateSubtitles(filePath) {
  const target = filePath || (state.selectedFile && state.selectedFile.path);
  if (!target) {
    alert('Select a file first');
    return;
  }

  try {
    const response = await fetch('/api/generate-subtitles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: target })
    });

    const result = await response.json();
    if (result.error) {
      alert('Error: ' + result.error);
    }
    // Progress updates will come via Socket.IO - no alert needed
  } catch (err) {
    alert('Failed to request subtitle generation: ' + err.message);
  }
}

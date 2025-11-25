import { state } from './state.js';
import { escapeHtml } from './utils.js';
import { loadFiles, selectFileByPath } from './fileBrowser.js';

export function initializeSearch() {
  const searchInput = document.getElementById('searchInput');
  const searchResults = document.getElementById('searchResults');

  searchInput.addEventListener('input', (e) => {
    const query = e.target.value.trim().toLowerCase();

    if (query.length < 2) {
      searchResults.classList.remove('show');
      return;
    }

    const matches = state.allFiles.filter(file =>
      file.name.toLowerCase().includes(query)
    ).slice(0, 20); // Limit to 20 results

    if (matches.length === 0) {
      searchResults.innerHTML = '<div style="padding: 15px; text-align: center; color: #999;">No files found</div>';
      searchResults.classList.add('show');
      return;
    }

    searchResults.innerHTML = matches.map(file => {
      let icon = '📄';
      if (file.isDirectory) icon = '📁';
      else if (file.isVideo) icon = '🎬';
      else if (file.isAudio) icon = '🎵';

      return `
        <div class="search-result-item" data-path="${escapeHtml(file.path)}" data-is-dir="${file.isDirectory}" onclick="handleSearchResultClick('${escapeHtml(file.path)}', ${file.isDirectory})">
          <span class="file-icon">${icon}</span>
          <div style="flex: 1;">
            <div>${escapeHtml(file.name)}</div>
            <div class="search-result-path">${escapeHtml(file.path)}</div>
          </div>
        </div>
      `;
    }).join('');

    searchResults.classList.add('show');
  });

  // Close search results when clicking outside
  document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
      searchResults.classList.remove('show');
    }
  });
}

export function handleSearchResultClick(filePath, isDirectory) {
  const searchResults = document.getElementById('searchResults');
  searchResults.classList.remove('show');
  document.getElementById('searchInput').value = '';

  if (isDirectory) {
    loadFiles(filePath);
  } else {
    // Find the file object and select it
    const file = state.allFiles.find(f => f.path === filePath);
    if (file) {
      // Navigate to parent directory first
      const parentDir = filePath.substring(0, filePath.lastIndexOf('/'));
      loadFiles(parentDir).then(() => {
        // Small delay to ensure DOM is updated
        setTimeout(() => {
          selectFileByPath(filePath);
        }, 100);
      });
    }
  }
}

import { state, setSelectedFile, setCurrentPath, setAllFiles } from './state.js';
import { escapeHtml } from './utils.js';

export async function loadFiles(path = state.currentPath) {
  try {
    const response = await fetch(`/api/files?path=${encodeURIComponent(path)}`);
    const data = await response.json();

    if (data.error) {
      alert('Error: ' + data.error);
      return;
    }

    setCurrentPath(data.currentPath);
    document.getElementById('breadcrumb').textContent = state.currentPath;

    setAllFiles(data.files);

    const fileList = document.getElementById('fileList');
    fileList.innerHTML = '';

    // Add parent directory link (if not root)
    if (data.parentPath !== state.currentPath) {
      const parentItem = createFileItem('📁', '.. (Parent Directory)', true, (e) => loadFiles(data.parentPath), null, false);
      fileList.appendChild(parentItem);
    }

    // Add files and directories
    data.files.forEach(file => {
      let icon = '📄';
      let isFolder = file.isDirectory;

      if (file.isDirectory) icon = '📁';
      else if (file.isVideo) icon = '🎬';
      else if (file.isAudio) icon = '🎵';

      const onClick = file.isDirectory
        ? (e) => loadFiles(file.path)
        : (e) => selectFile(file, e);

      const item = createFileItem(icon, file.name, isFolder, onClick, file.isVideo || file.isAudio, true, file.path);
      fileList.appendChild(item);
    });

  } catch (error) {
    console.error('Error loading files:', error);
    alert('Error loading file list: ' + error.message);
  }
}

export function createFileItem(icon, name, isFolder, onClick, isMedia = false, showRename = false, filePath = null) {
  const item = document.createElement('div');
  let className = 'file-item';

  if (isFolder) className += ' folder';
  else if (icon === '🎬') className += ' video';
  else if (icon === '🎵') className += ' audio';

  item.className = className;
  if (filePath) item.dataset.path = filePath;

  const nameSpan = document.createElement('span');
  nameSpan.textContent = name;

  item.innerHTML = `<span class="file-icon">${icon}</span>`;
  item.appendChild(nameSpan);

  // Add rename button for non-parent directory items
  if (showRename && filePath) {
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'file-item-actions';

    const renameBtn = document.createElement('button');
    renameBtn.className = 'rename-btn';
    renameBtn.textContent = '✏️ Rename';
    renameBtn.onclick = (e) => {
      e.stopPropagation();
      renameFile(filePath, name);
    };

    actionsDiv.appendChild(renameBtn);
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.textContent = '🗑️ Delete';
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      deleteFile(filePath, name, isFolder);
    };
    actionsDiv.appendChild(deleteBtn);
    item.appendChild(actionsDiv);
  }

  if (onClick) {
    item.addEventListener('click', onClick);
  } else {
    item.style.opacity = '0.6';
    item.style.cursor = 'not-allowed';
  }

  return item;
}

export async function deleteFile(filePath, fileName, isDirectory = false) {
  const confirmation = prompt(`To confirm deletion, type the filename: ${fileName}`);
  if (confirmation !== fileName) {
    alert('Confirmation did not match the filename. Aborting deletion.');
    return;
  }

  const payload = { filePath, confirmName: confirmation, recursive: !!isDirectory };

  try {
  const response = await fetch('/api/delete-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (result.error) {
      alert('Error: ' + result.error);
    } else {
      alert('Deleted successfully');
      loadFiles(state.currentPath);
    }
  } catch (error) {
    alert('Error deleting file: ' + error.message);
  }
}

export function selectFile(file, e = null) {
  setSelectedFile(file);

  // Update UI
  document.getElementById('selectedFileName').textContent = file.name;
  document.getElementById('selectedFileInfo').style.display = 'block';

  // Enable buttons
  const tvBtn = document.getElementById('tvBtn');
  const streamBtn = document.getElementById('streamBtn');
  const genSubBtn = document.getElementById('genSubBtn');
  tvBtn.disabled = false;
  streamBtn.disabled = false;
  if (genSubBtn) {
    genSubBtn.disabled = false;
    genSubBtn.classList.remove('btn-disabled');
  }
  tvBtn.classList.remove('btn-disabled');
  streamBtn.classList.remove('btn-disabled');

  // Highlight selected file
  document.querySelectorAll('.file-item').forEach(item => {
    item.style.background = '';
  });
  if (e && e.currentTarget) {
    e.currentTarget.style.background = '#bbdefb';
    e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

export function selectFileByPath(filePath) {
  const el = document.querySelector(`.file-item[data-path="${filePath}"]`);
  if (el) {
    el.click();
  }
}

export async function renameFile(filePath, fileName) {
  const newName = prompt(`Rename file:`, fileName);

  if (!newName || newName === fileName) {
    return;
  }

  try {
    const response = await fetch('/api/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPath: filePath, newName: newName })
    });

    const result = await response.json();

    if (result.error) {
      alert('Error: ' + result.error);
    } else {
      alert('File renamed successfully!');
      loadFiles(state.currentPath); // Refresh file list
    }
  } catch (error) {
    alert('Error renaming file: ' + error.message);
  }
}

export function goHome() {
  loadFiles('/home/pi/storage');
}

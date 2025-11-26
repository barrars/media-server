import { state } from './state.js';
import { loadFiles } from './fileBrowser.js';

export function initializeUpload() {
  const uploadZone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('fileInput');
  const uploadBtnMobile = document.getElementById('uploadBtnMobile');
  const fileInputMobile = document.getElementById('fileInputMobile');

  // Desktop: Click to upload
  uploadZone.addEventListener('click', (e) => {
    if (e.target !== fileInput) {
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
  });

  // Mobile: Button upload
  uploadBtnMobile.addEventListener('click', (e) => {
    if (e.target !== fileInputMobile) {
      fileInputMobile.click();
    }
  });

  fileInputMobile.addEventListener('change', (e) => {
    handleFiles(e.target.files);
  });

  // Drag and drop (desktop)
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
  });

  uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
  });

  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    handleFiles(e.dataTransfer.files);
  });
}

export async function handleFiles(files) {
  if (files.length === 0) return;

  const uploadProgress = document.getElementById('uploadProgress');
  const progressBar = document.getElementById('progressBar');
  const progressText = document.getElementById('progressText');

  uploadProgress.style.display = 'block';

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const formData = new FormData();
    // uploadPath must be appended BEFORE file for multer to access it in destination
    formData.append('uploadPath', state.currentPath);
    formData.append('file', file);

    progressText.textContent = `Uploading ${file.name} to ${state.currentPath} (${i + 1}/${files.length})...`;
    progressBar.style.width = '0%';

    try {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const percentComplete = (e.loaded / e.total) * 100;
          progressBar.style.width = percentComplete + '%';
        }
      });

      const uploadPromise = new Promise((resolve, reject) => {
        xhr.addEventListener('load', () => {
          if (xhr.status === 200) {
            resolve(JSON.parse(xhr.responseText));
          } else {
            reject(new Error('Upload failed'));
          }
        });
        xhr.addEventListener('error', () => reject(new Error('Upload failed')));
      });

      xhr.open('POST', '/api/upload');
      xhr.send(formData);

      await uploadPromise;
      progressBar.style.width = '100%';

    } catch (error) {
      alert(`Error uploading ${file.name}: ${error.message}`);
    }
  }

  progressText.textContent = 'Upload complete!';
  setTimeout(() => {
    uploadProgress.style.display = 'none';
    loadFiles(state.currentPath); // Refresh file list
  }, 1500);

  // Reset file input
  document.getElementById('fileInput').value = '';
}

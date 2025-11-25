// State container to be shared across modules
export const state = {
  currentPath: '/home/pi/storage',
  selectedFile: null,
  timeUpdateInterval: null,
  isSliderSeeking: false,
  hls: null,
  allFiles: []
};

export function setSelectedFile(file) {
  state.selectedFile = file;
}

export function setCurrentPath(path) {
  state.currentPath = path;
}

export function setAllFiles(files) {
  state.allFiles = files;
}

export function resetTimeUpdate() {
  if (state.timeUpdateInterval) {
    clearInterval(state.timeUpdateInterval);
    state.timeUpdateInterval = null;
  }
}

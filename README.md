# Pi Media Server - Modular Structure

## 📁 Project Structure

```
media-server/
├── server.js                 # Main entry point (58 lines)
├── src/
│   ├── config.js            # Configuration settings
│   ├── player.js            # Player spawning & lifecycle
│   ├── playerControl.js     # VLC/MPV control commands
│   └── routes.js            # Express routes & API endpoints
├── public/
│   ├── index.html           # Main HTML structure
│   ├── styles.css           # All styling
│   └── app.js               # Frontend JavaScript
├── package.json
└── .agent-notes.md          # Developer preferences & notes

Backups:
├── server-old.js            # Original monolithic server
└── public/index-old.html    # Original monolithic frontend
```

## 🎯 Module Responsibilities

### Backend

**`server.js`** - Main entry point
- Express app initialization
- Socket.io setup
- Server startup & graceful shutdown

**`src/config.js`** - Configuration
- Player settings (VLC/MPV)
- Paths and security
- VLC/MPV specific settings

**`src/player.js`** - Player Management
- Spawning VLC/MPV processes
- Process lifecycle management
- Event handling & logging

**`src/playerControl.js`** - Playback Controls
- Seek (relative & absolute)
- Pause/Resume
- Volume control
- Status queries
- Abstracts VLC/MPV differences

**`src/routes.js`** - API Routes
- File browser endpoints
- Playback endpoints
- Control endpoints
- Request validation

### Frontend

**`index.html`** - Structure (120 lines)
- Semantic HTML markup
- No inline styles or scripts

**`styles.css`** - Styling (330 lines)
- All CSS in one place
- Responsive design
- Component styling

**`app.js`** - Logic (470 lines)
- File browsing
- Playback control
- UI state management
- Socket.io communication

## 🚀 Running the Server

```bash
# Development
node server.js

# Production with PM2
pm2 start server.js --name media-server

# Restart after changes
pm2 restart media-server
```

## � Automatic Subtitles / stable-ts

This project includes an experimental script that uses stable-ts to generate subtitles (SRT files) for video/audio files.

Prerequisites:
- FFmpeg (installed on the Pi) - used to extract audio
- Python 3.13+ and pip (we recommend using a virtual environment)

Quick setup and usage:

```bash
# Install system deps (Debian/Ubuntu/Raspbian)
sudo apt update
sudo apt install -y ffmpeg python3-pip python3-venv espeak

# Create a dedicated venv and install stable-ts (latest commit)
python3 -m venv .venv-stable-ts
. .venv-stable-ts/bin/activate
pip install -U pip
pip install -U git+https://github.com/jianfch/stable-ts.git

# Generate subtitles (SRT) for a video/audio file
python scripts/generate_subtitles.py /path/to/video.mp4 --venv .venv-stable-ts --output-dir ./subtitles
```

Notes & tips:
- You can pick a smaller model with `--model small` or `--model base`; smaller models use less RAM and are faster.
- Models will be downloaded into the default whisper cache directory (e.g. `~/.cache/whisper`). To change this, add `--model_dir /some/path` to the stable-ts invocation (the script supports `--model` and `--device`).
- On Raspberry Pi, CPU transcription is slow; consider using small models or a more powerful machine for bulk processing.
- The script supports both video and audio input files and creates a temporary WAV for stable-ts input. The SRT is saved in `./subtitles` (or custom `--output-dir`).

If you want the server to automatically create subtitles when a file is added, we can add a server route to call the script or a Node wrapper to call our Python script. Ask if you'd like that wired into the media UI.

## �🔧 Configuration

Edit `src/config.js` to change:

## 📝 Benefits of Modular Structure

1. **Separation of Concerns** - Each file has one responsibility
2. **Easy to Find Code** - Know exactly where to look
3. **Easier Testing** - Can test modules independently
4. **Better Maintainability** - Changes isolated to specific files
5. **Reusability** - Modules can be reused or replaced
6. **Cleaner Git Diffs** - Changes don't affect unrelated code

## 🛠️ Adding New Features

**New player control:**
Add to `src/playerControl.js`

**New API endpoint:**
Add to `src/routes.js`

**New config option:**
Add to `src/config.js`

**Frontend feature:**

## 🧩 Front-end modularization (ES Modules)

The front-end app has been refactored into small ES modules under `public/js/`.

New modules:
- `public/js/state.js` — app-wide state (current path, selected file, etc.)
- `public/js/utils.js` — small helper functions like `escapeHtml` and `formatTime`
- `public/js/fileBrowser.js` — folder / file rendering and selection logic
- `public/js/search.js` — search UI and logic; uses `escapeHtml` and `state` for results
- `public/js/upload.js` — drag-and-drop upload and progress management
- `public/js/playback.js` — playback control API calls and time updates
- `public/js/socketManager.js` — socket.io wrapper for handling server-emitted events
- `public/js/ui.js` — UI helpers and event-registrations (with dependency injection)

The main entrypoint `public/app.js` is an ES module and wires the above modules together. `index.html` now loads `app.js` with `type="module"`.

Why this change?
- Smaller files with focused responsibilities
- Easier to maintain, test, and extend
- Reuse of code like `formatTime` or `escapeHtml`
- Easier to add new features like a "Generate Subtitles" button that calls the backend API

If you'd like, I can add a button to the UI that lets users generate SRT on demand by calling the Python script or a Node wrapper endpoint.

API: generate subtitles
-----------------------
The server exposes a simple endpoint to generate subtitles for a file using `stable-ts` in the Python venv.

POST /api/generate-subtitles
Request body (JSON):
	{ "filePath": "/full/path/to/file.mp4" }

Response:
	{ "success": true, "message": "Subtitle generation started" }

The server spawns the Python script in the background (detached process). When generation completes, the server emits a socket.io event `subtitles-generated` with a JSON payload like: `{ path: "/path/to/file.mp4", code: 0 }`.

You can test quickly from the Pi with `curl` e.g.
```bash
curl -X POST http://localhost:3000/api/generate-subtitles \
	-H "Content-Type: application/json" \
	-d '{"filePath":"/home/pi/media-server/test-video.mp4"}'
```

Security / Notes:
- The request file path must be within `config.allowedPathPrefix` for security.
- Script launches detached and runs under the server's environment; ensure the venv exists and `stable-ts` is installed there.
- Default destination: the generated SRT will be saved next to the media file by default (the script will move the SRT to the same directory as the input file). This ensures media players can discover the .srt file next to the media automatically.

API: delete file
----------------
You can delete files (with a confirmation step) via the HTTP API. This requires the client to type the filename exactly to confirm deletion.

POST /api/delete-file
Request body (JSON):
	{ "filePath": "/full/path/to/file.mp4", "confirmName": "file.mp4", "recursive": true }

`confirmName` must match the basename of the file to be deleted to confirm intention. For directories, set `recursive: true` to delete an entire non-empty directory.

Example (curl):
```bash
curl -X POST http://localhost:3000/api/delete-file \
	-H "Content-Type: application/json" \
	-d '{"filePath":"/home/pi/storage/video.mp4","confirmName":"video.mp4"}'
```



#!/usr/bin/env bash
set -euo pipefail

# Quick test helper to create a venv, install stable-ts, synthesize a short speech, and run subtitle generation
VENV=".venv-stable-ts"
SPEECH_FILE="speech.wav"
OUT_DIR="subtitles"

if [ ! -d "$VENV" ]; then
  echo "Creating Python venv at $VENV"
  python3 -m venv "$VENV"
fi

echo "Activating venv: $VENV"
. "$VENV/bin/activate"
python -V
pip --version

if ! command -v stable-ts >/dev/null 2>&1; then
  echo "Installing stable-ts in venv"
  pip install -U pip
  pip install -U git+https://github.com/jianfch/stable-ts.git
fi

if ! command -v espeak >/dev/null 2>&1; then
  echo "Please install 'espeak' (sudo apt install -y espeak) to create sample speech audio for tests"
  exit 1
fi

echo "Synthesizing sample speech into $SPEECH_FILE"
espeak -w "$SPEECH_FILE" "This is a test phrase to confirm stable-ts transcription works on the Raspberry Pi"

mkdir -p "$OUT_DIR"
python scripts/generate_subtitles.py "$SPEECH_FILE" --venv "$VENV" --output-dir "$OUT_DIR" --debug || true

echo "Output file(s):"
ls -la "$OUT_DIR" || true

echo "Last lines of generated SRT (if any):"
for f in "$OUT_DIR"/*.srt; do
  [ -f "$f" ] || continue
  echo "--- $f ---"
  sed -n '1,200p' "$f"
done

echo "Done"

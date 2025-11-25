#!/usr/bin/env python3
"""
Generate subtitles for a given video file using stable-ts.

This script extracts the audio using ffmpeg and calls the stable-ts CLI to produce subtitles in SRT format.

Usage: python scripts/generate_subtitles.py /path/to/video.mp4
"""
import argparse
import logging
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

log = logging.getLogger("generate_subtitles")


def which(exe: str):
    path = shutil.which(exe)
    if path:
        return path
    return None


def extract_audio(input_file: Path, out_audio: Path) -> None:
    # Extract a single-channel 16kHz WAV for reliable recognition
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-i",
        str(input_file),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ac",
        "1",
        "-ar",
        "16000",
        str(out_audio),
    ]
    log.debug("Running ffmpeg command: %s", " ".join(cmd))
    subprocess.run(cmd, check=True)


def call_stable_ts(stable_ts_path: str, audio_file: Path, srt_output: Path, model: str = "base", device: str = "cpu"):
    cmd = [
        stable_ts_path,
        str(audio_file),
        "-o",
        str(srt_output),
        "-f",
        "srt",
        "-m",
        model,
        "--device",
        device,
    ]
    log.info("Calling stable-ts: %s", " ".join(cmd))
    subprocess.run(cmd, check=True)


def main(argv):
    parser = argparse.ArgumentParser(description="Extract audio and create SRT using stable-ts")
    parser.add_argument("input", help="Path to input video or audio file")
    parser.add_argument("--venv", help="Path to Python venv where stable-ts is installed (e.g. .venv-stable-ts)")
    parser.add_argument("--output-dir", default=None, help="Directory to save generated SRT file(s); default is the media file's parent directory")
    parser.add_argument("--model", default="base", help="stable-ts model (base, small, medium, large, etc)")
    parser.add_argument("--device", default="cpu", help="PyTorch device (cpu or cuda)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing SRT if present")
    parser.add_argument("--debug", action="store_true", help="Enable debug logging")

    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.DEBUG if args.debug else logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    input_path = Path(args.input)
    if not input_path.exists():
        log.error("Input file does not exist: %s", input_path)
        return 2

    if args.output_dir:
        output_dir = Path(args.output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)
    else:
        output_dir = input_path.parent
    log.info("args.output_dir=%s", args.output_dir)
    log.info("computed output_dir=%s", output_dir)
    # srt path will be computed shortly

    srt_name = input_path.stem + ".srt"
    srt_path = output_dir / srt_name
    if srt_path.exists() and not args.force:
        # If this srt exists but is not in the input file's parent, move it there
        target_path = input_path.parent / srt_name
        if srt_path.parent != input_path.parent:
            try:
                shutil.move(str(srt_path), str(target_path))
                log.info("Moved existing SRT from %s to %s", srt_path, target_path)
                return 0
            except Exception as e:
                log.warning("Failed to move existing SRT to input parent: %s", e)
        log.info("SRT already exists at %s; use --force to overwrite", srt_path)
        return 0

    # Locate stable-ts binary
    stable_ts_exec = which("stable-ts")
    if args.venv:
        venv_bin = Path(args.venv) / "bin" / "stable-ts"
        if venv_bin.exists():
            stable_ts_exec = str(venv_bin)

    if not stable_ts_exec:
        log.error("stable-ts not found. Please install stable-ts in the active environment or set --venv to your venv (e.g. .venv-stable-ts)")
        return 3

    # Create a temporary WAV file
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_audio_path = Path(tmp.name)

    try:
        log.info("Extracting audio from %s to %s", input_path, tmp_audio_path)
        extract_audio(input_path, tmp_audio_path)

        log.info("Transcribing audio %s into %s", tmp_audio_path, srt_path)
        call_stable_ts(stable_ts_exec, tmp_audio_path, srt_path, model=args.model, device=args.device)

        # If the SRT was generated in a different directory (e.g. `subtitles/`), move it to the input file's parent
        final_srt = srt_path
        if srt_path.exists():
            target_dir = input_path.parent
            if target_dir and target_dir != srt_path.parent:
                target_path = target_dir / srt_name
                try:
                    shutil.move(str(srt_path), str(target_path))
                    final_srt = target_path
                    log.info("Moved SRT to input parent: %s", final_srt)
                except Exception as e:
                    log.warning("Failed to move SRT to parent: %s", e)

        log.info("Subtitle generated at %s", final_srt)
        return 0
    except subprocess.CalledProcessError as e:
        log.exception("Command failed: %s", e)
        return 4
    finally:
        try:
            if tmp_audio_path and tmp_audio_path.exists():
                tmp_audio_path.unlink()
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

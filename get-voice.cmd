@echo off
rem Installs the runtime for Tiffany's own voice into app\tts (about 70 MB once trimmed): kokoro-js and ONNX Runtime, as pinned in app\tts\package-lock.json.
rem The voice model itself is never shipped: it downloads when the person chooses it in the setup or Settings (app\tts.mjs).
cd /d "%~dp0app\tts" || exit /b 1
call npm ci --omit=dev --no-audit --no-fund || exit /b 1
node prune.mjs

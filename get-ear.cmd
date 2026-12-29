@echo off
rem Optional: installs sherpa-onnx's own Windows build into app\ear (about 24 MB), as pinned in app\ear\package-lock.json. With it, better recognition
rem runs four times faster and can be steered towards the answers on screen; without it, the WebAssembly build that ships in app\ear is used.
rem The model itself is never shipped: it downloads when the person asks, in the setup or Settings, Voice (app\ear-models.mjs).
rem Note: Node's lock cannot hold native code, so with this build the listener's lock-in rests on sherpa-onnx itself (see app\ear\ABOUT.txt).
cd /d "%~dp0app\ear" || exit /b 1
call npm ci --omit=dev --ignore-scripts --no-audit --no-fund || exit /b 1

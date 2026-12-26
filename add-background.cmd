@echo off
rem Drop a picture, a video or a Wallpaper Engine folder onto this file.
if "%~1"=="" (echo Drop a picture, a video or a Wallpaper Engine folder onto this file.& pause & exit /b 1)
:next
node "%~dp0app\background.mjs" add "%~1"
shift
if not "%~1"=="" goto next
pause

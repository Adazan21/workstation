@echo off
setlocal
rem Builds the installer: Setup.exe, core.zip (the app and its notices), workstation-app-<version>.zip (the same files, for updates) and one zip per optional part.
rem   build-installer.cmd [out folder] [tools folder]
rem   out defaults to dist\WorkstationSetup here; tools defaults to tools here (blender, godot, ffmpeg, openrgb; tts is never shipped).
rem Your data, brain, versions, film, site, demo and tests stay out. Build app\Workstation.exe first (build.cmd).
rem Tiffany's ring in Setup.exe is installer\ring\*.pack: remake them with  node --experimental-websocket installer\ring\render.mjs
set ROOT=%~dp0
set OUT=%~1
if "%OUT%"=="" set OUT=%ROOT%dist\WorkstationSetup
set TOOLS=%~2
if "%TOOLS%"=="" set TOOLS=%ROOT%tools
set TAR=%SystemRoot%\System32\tar.exe
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
set NET=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319

if not exist "%ROOT%app\Workstation.exe" echo app\Workstation.exe is missing: run build.cmd first.& exit /b 1
rem both editions come in one download: the whole-desktop edition's shell core must be in it
if not exist "%ROOT%app\WorkstationShell.exe" echo app\WorkstationShell.exe is missing: run build-shell.cmd first.& exit /b 1
if not exist "%ROOT%app\ear\model\tokens.txt" echo Warning: app\ear\model is missing, so the installed app will have no speech recognition.
if not exist "%OUT%" mkdir "%OUT%"
for %%f in (Setup.exe core.zip blender.zip godot.zip ffmpeg.zip openrgb.zip) do if exist "%OUT%\%%f" del /q "%OUT%\%%f"
if exist "%OUT%\workstation-app-*.zip" del /q "%OUT%\workstation-app-*.zip"

echo core.zip
"%TAR%" -a -c -f "%OUT%\core.zip" -C "%ROOT%." --exclude=app/*.new.exe --exclude=app/*.old.exe --exclude=app/*.bad.exe --exclude=app/looks/setup/vo/*.wav --exclude=*.log app LICENSE THIRD-PARTY-NOTICES.txt README.txt || exit /b 1

rem the update the app itself downloads (app/update.mjs looks for workstation-app*.zip in a release): the very same files as core.zip,
rem so both editions update together and stay one version
set VER=
for /f "delims=" %%v in ('powershell -NoProfile -Command "(Get-Content -Raw '%ROOT%app\version.json' | ConvertFrom-Json).version"') do set VER=%%v
if "%VER%"=="" echo Could not read app\version.json.& exit /b 1
copy /y "%OUT%\core.zip" "%OUT%\workstation-app-%VER%.zip" >nul || exit /b 1

rem Setup.exe carries core.zip inside it, so one file is the whole download; the optional parts come from the release when ticked
echo Setup.exe
"%CSC%" -nologo -target:winexe -platform:anycpu -optimize+ -win32manifest:"%ROOT%installer\Setup.manifest" -out:"%OUT%\Setup.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll -r:"%NET%\System.IO.Compression.dll" -r:"%NET%\System.IO.Compression.FileSystem.dll" -r:System.Web.Extensions.dll -r:Microsoft.CSharp.dll -r:System.Management.dll -resource:"%ROOT%installer\ring\ring-idle.pack",ring-idle.pack -resource:"%ROOT%installer\ring\ring-speak.pack",ring-speak.pack -resource:"%ROOT%installer\ring\ring-bright.pack",ring-bright.pack -resource:"%OUT%\core.zip",core.zip "%ROOT%installer\Setup.cs" || exit /b 1

rem the optional parts: Blender without its debug symbols, Godot without its editor settings and cache
call :part blender "--exclude=*.pdb"
call :part godot "--exclude=editor_data"
call :part ffmpeg
call :part openrgb
echo Done: %OUT%
dir /-c "%OUT%" | findstr /r "\.exe \.zip"
exit /b 0

:part
if not exist "%TOOLS%\%1" echo %1.zip skipped: %TOOLS%\%1 is missing.& exit /b 0
echo %1.zip
"%TAR%" -a -c -f "%OUT%\%1.zip" -C "%TOOLS%\%1" %~2 . || exit /b 1
exit /b 0

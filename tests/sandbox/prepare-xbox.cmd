@echo off
rem Builds the Sandbox kit for the Xbox games check alone (checks\xbox.ps1, with the shell core and run.ps1) into sandbox\kit, and writes
rem sandbox\xbox.wsb for this copy of the code. The check runs game mode's own library code, so node.exe and games.mjs go in the kit too.
rem Then: powershell -File tests\sandbox\start-when-free.ps1 sandbox\xbox.wsb sandbox\results\results.txt
setlocal
for %%i in ("%~dp0..\..") do set ROOT=%%~fi
call "%~dp0prepare.cmd" || exit /b 1
for %%i in ("%~dp0..\..") do set ROOT=%%~fi
del /q "%ROOT%\sandbox\kit\checks\*.ps1" & copy /y "%~dp0checks\xbox.ps1" "%ROOT%\sandbox\kit\checks\" >nul
if exist "%ROOT%\sandbox\kit\xbox" rmdir /s /q "%ROOT%\sandbox\kit\xbox"
mkdir "%ROOT%\sandbox\kit\xbox"
for %%n in (node.exe) do if not "%%~$PATH:n"=="" copy /y "%%~$PATH:n" "%ROOT%\sandbox\kit\xbox\" >nul
if not exist "%ROOT%\sandbox\kit\xbox\node.exe" echo node.exe was not found & exit /b 1
copy /y "%ROOT%\app\games.mjs" "%ROOT%\sandbox\kit\xbox\" >nul & copy /y "%ROOT%\app\xbox.mjs" "%ROOT%\sandbox\kit\xbox\" >nul & copy /y "%~dp0xbox-probe.mjs" "%ROOT%\sandbox\kit\xbox\" >nul
> "%ROOT%\sandbox\xbox.wsb" (
echo ^<Configuration^>
echo   ^<MappedFolders^>
echo     ^<MappedFolder^>^<HostFolder^>%ROOT%\sandbox\kit^</HostFolder^>^<SandboxFolder^>C:\ws\kit^</SandboxFolder^>^<ReadOnly^>true^</ReadOnly^>^</MappedFolder^>
echo     ^<MappedFolder^>^<HostFolder^>%ROOT%\sandbox\results^</HostFolder^>^<SandboxFolder^>C:\ws\results^</SandboxFolder^>^<ReadOnly^>false^</ReadOnly^>^</MappedFolder^>
echo   ^</MappedFolders^>
echo   ^<Networking^>Disable^</Networking^>
echo   ^<LogonCommand^>^<Command^>powershell -NoProfile -ExecutionPolicy Bypass -File C:\ws\kit\run.ps1^</Command^>^</LogonCommand^>
echo ^</Configuration^>
)
echo kit ready: %ROOT%\sandbox\xbox.wsb

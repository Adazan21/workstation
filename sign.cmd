@echo off
rem Signs Workstation's own programs, so Windows SmartScreen trusts them. Needs a code-signing certificate.
rem Option A, a certificate installed in Windows: set WS_CERT to its thumbprint.
rem Option B, Azure Trusted Signing: set WS_AZURE_JSON to the metadata.json path; it also needs the Trusted Signing client (dlib).
set ST=C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe
set TS=http://timestamp.acs.microsoft.com
if not exist "%ST%" ( echo signtool.exe not found & exit /b 1 )
set FILES="%~dp0app\Workstation.exe" "%~dp0app\Hands.exe" "%~dp0app\Sensors.exe" "%~dp0app\Share.exe"
if defined WS_CERT (
  "%ST%" sign /sha1 %WS_CERT% /fd SHA256 /tr %TS% /td SHA256 %FILES%
) else if defined WS_AZURE_JSON (
  "%ST%" sign /v /fd SHA256 /tr %TS% /td SHA256 /dlib "%WS_AZURE_DLIB%" /dmdf "%WS_AZURE_JSON%" %FILES%
) else (
  echo Set WS_CERT or WS_AZURE_JSON first. See the comments at the top of this file.
  exit /b 1
)
"%ST%" verify /pa %FILES%

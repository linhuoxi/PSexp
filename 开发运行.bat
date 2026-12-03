@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

rem Dev build & run script (7-bit ASCII safe for cmd.exe).
rem Builds Debug directory output into %TEMP%\PSexp-dev with PSexpTestBuild=true
rem so it starts fast, skips OneDrive sync, and isolates settings/mutex from production PSexp.exe.

set "PROJECT=PSdodo\PSdodo.csproj"
set "ARTIFACTS_DIR=%TEMP%\PSexp-dev\artifacts"
set "DEV_EXE=%ARTIFACTS_DIR%\bin\PSdodo\debug\PSexpV3.exe"

echo =========================================
echo  PSexp Dev Build ^& Run (Isolated)
echo =========================================
echo.

where dotnet >nul 2>nul
if errorlevel 1 (
    echo [ERROR] dotnet SDK not found.
    pause
    exit /b 1
)

echo [1/2] Building Debug output...
dotnet build "%PROJECT%" -c Debug --nologo --artifacts-path "%ARTIFACTS_DIR%" -p:PublishSingleFile=false -p:EnableReleaseObfuscation=false -p:PublishTrimmed=false -p:PSexpTestBuild=true
if errorlevel 1 (
    echo.
    echo [ERROR] Dev build failed.
    pause
    exit /b 1
)

if not exist "%DEV_EXE%" (
    echo [ERROR] Output executable not found: %DEV_EXE%
    pause
    exit /b 1
)

echo [2/2] Launching PSexp (Test/Dev profile)...
start "" "%DEV_EXE%"
exit /b 0

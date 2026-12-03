@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

rem One-click GitHub Release publisher (7-bit ASCII safe for cmd.exe).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\Publish-GitHubRelease.ps1" %*
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] GitHub release failed (exit code %EXIT_CODE%^).
)
if /i not "%PSexpNoPause%"=="1" pause
exit /b %EXIT_CODE%

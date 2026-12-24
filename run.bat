@echo off
rem Double-click to play Heavenlillies. The first run downloads its libraries.
cd /d "%~dp0"

where python >nul 2>&1
if errorlevel 1 (
    echo Python was not found on your PATH.
    echo Install Python 3.10 or newer from python.org, then run this again.
    pause
    goto :eof
)

echo Starting Heavenlillies...
echo.
python serve.py %*
if errorlevel 1 pause

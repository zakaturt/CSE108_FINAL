@echo off
rem Double-click this file to start Co'de'Bugging on Windows.
rem Closing this window (or Ctrl+C) stops the Flask server and frees the port.
setlocal EnableExtensions
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=5000"

rem A previous crash can leave the port bound; clear it before we start.
call :release_port

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node 18+ from https://nodejs.org
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found.
  pause
  exit /b 1
)

set "PYEXE="
py -3 --version >nul 2>&1
if not errorlevel 1 set "PYEXE=py -3"
if not defined PYEXE (
  python --version >nul 2>&1
  if not errorlevel 1 set "PYEXE=python"
)
if not defined PYEXE (
  echo Python 3 was not found. Install it from https://python.org
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  %PYEXE% -m venv .venv
  if errorlevel 1 (
    echo Could not create the Python environment.
    pause
    exit /b 1
  )
)
set "PYBIN=%~dp0.venv\Scripts\python.exe"

"%PYBIN%" -m pip install --disable-pip-version-check -q -r "%~dp0backend\requirements.txt"
if errorlevel 1 (
  echo pip install failed.
  pause
  exit /b 1
)

if not exist "backend\.env" (
  "%PYBIN%" -c "import pathlib,secrets; pathlib.Path('backend/.env').write_text('SECRET_KEY='+secrets.token_hex(32)+'\nCOOKIE_SECURE=0\n', encoding='utf-8')"
  if errorlevel 1 (
    echo Could not write backend\.env
    pause
    exit /b 1
  )
)

pushd frontend
call npm install --no-audit --no-fund
if errorlevel 1 (
  popd
  echo npm install failed.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  popd
  echo Build failed.
  pause
  exit /b 1
)
popd

"%PYBIN%" backend\seed.py

echo.
echo Open http://localhost:%PORT%
echo Press Ctrl+C to stop. The port is released when this window closes.
echo.
"%PYBIN%" backend\app.py
set "CODE=%ERRORLEVEL%"

echo.
echo Server stopped.
call :release_port
echo.
pause
exit /b %CODE%

rem ---------------------------------------------------------------------------
rem Stop whatever python process is still listening on %PORT% so the port is
rem free for the next run. Non-python listeners are left alone.
:release_port
setlocal EnableExtensions
set "KILLED="
for /f "tokens=5" %%P in ('netstat -ano -p tcp ^| findstr /c:":%PORT% " ^| findstr /i "LISTENING"') do (
  call :kill_python %%P
)
if defined KILLED echo Port %PORT% is free again.
endlocal
exit /b 0

:kill_python
set "TARGET=%~1"
if "%TARGET%"=="0" exit /b 0
tasklist /fi "PID eq %TARGET%" /nh 2>nul | findstr /i "python.exe" >nul
if not errorlevel 1 (
  taskkill /f /t /pid %TARGET% >nul 2>&1
  set "KILLED=1"
)
exit /b 0

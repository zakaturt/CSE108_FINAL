@echo off
rem Double-click this file to start CSE 108 LEET on Windows.
setlocal
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=5050"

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

if not exist "backend\.venv\Scripts\python.exe" (
  %PYEXE% -m venv backend\.venv
  if errorlevel 1 (
    echo Could not create the Python environment.
    pause
    exit /b 1
  )
)
set "PYBIN=%~dp0backend\.venv\Scripts\python.exe"

"%PYBIN%" -m pip install --disable-pip-version-check -q -r "%~dp0backend\requirements.txt"
if errorlevel 1 (
  echo pip install failed.
  pause
  exit /b 1
)

if not exist "backend\.env" (
  "%PYBIN%" -c "import pathlib,secrets; root=pathlib.Path('.').resolve(); db=(root/'backend'/'app.db').as_posix(); pathlib.Path('backend/.env').write_text('SECRET_KEY='+secrets.token_hex(32)+'\nDATABASE_URL=sqlite:///'+db+'\n', encoding='utf-8')"
  if errorlevel 1 (
    echo Could not write backend\.env
    pause
    exit /b 1
  )
)

pushd frontend
call npm install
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

echo.
echo Open http://localhost:%PORT%
echo Press Ctrl+C to stop.
echo.
set "FLASK_DEBUG=1"
"%PYBIN%" backend\app.py
echo.
echo Server stopped.
pause
exit /b 0

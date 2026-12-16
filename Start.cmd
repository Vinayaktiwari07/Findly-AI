@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
title Findly AI - keep this window open
set "PYTHONUTF8=1"
set "FINDLY_ENGINE=light"
if /I "%~1"=="clip" set "FINDLY_ENGINE=clip"
set "HF_HOME=%CD%\data\huggingface"
set "PIP_CACHE_DIR=%CD%\data\pip-cache"
if exist ".venv\Scripts\python.exe" goto deps
py -3.12 -c "import sys" >nul 2>&1
if not errorlevel 1 (
 py -3.12 -m venv .venv
 if errorlevel 1 goto failure
 goto deps
)
python -c "import sys; assert sys.version_info[:2] == (3,12)" >nul 2>&1
if not errorlevel 1 (
 python -m venv .venv
 if errorlevel 1 goto failure
 goto deps
)
if exist "%LocalAppData%\Programs\Python\Python312\python.exe" goto setup
where winget >nul 2>&1
if errorlevel 1 goto missing
choice /m "Install Python 3.12 using Windows Package Manager"
if errorlevel 2 goto missing
winget install --exact --id Python.Python.3.12 --source winget
if errorlevel 1 goto missing
:setup
if not exist "%LocalAppData%\Programs\Python\Python312\python.exe" goto missing
"%LocalAppData%\Programs\Python\Python312\python.exe" -m venv .venv
if errorlevel 1 goto failure
:deps
if not exist "data" mkdir data
if exist ".venv\base-ready" goto advanced
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failure
echo OK>".venv\base-ready"
:advanced
if /I not "%FINDLY_ENGINE%"=="clip" goto run
if exist ".venv\ai-ready" goto run
echo AI mode needs internet and several GB of free disk space.
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements-ai.txt
if errorlevel 1 goto failure
echo OK>".venv\ai-ready"
:run
".venv\Scripts\python.exe" launch.py
if errorlevel 1 goto failure
exit /b 0
:missing
echo Install Python 3.12 x64 from python.org with the Python Launcher and run this again.
pause
exit /b 1
:failure
echo Findly stopped. See README.md or open Findly-Offline.html for the demo.
pause
exit /b 1

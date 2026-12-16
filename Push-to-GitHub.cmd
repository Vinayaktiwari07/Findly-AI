@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
set "PATH=%ProgramFiles%\Git\cmd;%ProgramFiles%\GitHub CLI;%LocalAppData%\Programs\Git\cmd;%PATH%"
if not exist ".venv\Scripts\python.exe" (
 echo Run Start.cmd once to set up Python first.
 pause
 exit /b 1
)
where git >nul 2>&1
if not errorlevel 1 goto checkgh
choice /m "Install Git using Windows Package Manager"
if errorlevel 2 goto missing
winget install --exact --id Git.Git --source winget
if errorlevel 1 goto missing
:checkgh
where gh >nul 2>&1
if not errorlevel 1 goto publish
choice /m "Install GitHub CLI using Windows Package Manager"
if errorlevel 2 goto missing
winget install --exact --id GitHub.cli --source winget
if errorlevel 1 goto missing
:publish
".venv\Scripts\python.exe" scripts\publish.py
pause
exit /b
:missing
echo Install Git for Windows and GitHub CLI, then reopen this file.
pause
exit /b 1

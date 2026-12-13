@echo off
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
  python velyon.py
) else (
  py -3 velyon.py
)
if errorlevel 1 pause

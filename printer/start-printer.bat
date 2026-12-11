@echo off
rem Gal fortune print station (Windows). Double-click to start.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0print-station.ps1" %*
pause

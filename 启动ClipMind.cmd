@echo off
cd /d "%~dp0"
py -3.12 -X utf8 start.py
if errorlevel 1 pause

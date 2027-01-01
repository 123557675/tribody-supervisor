@echo off
chcp 65001 >nul
title 三体监工台 - Tri-Body Supervisor
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8770 -OpenBrowser
pause

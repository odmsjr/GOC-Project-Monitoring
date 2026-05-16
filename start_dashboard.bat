@echo off
title Centreon Dashboard Launcher
echo ========================================
echo   Centreon Monitoring Dashboard
echo ========================================
echo.
echo Starting API Proxy...
start cmd /k "cd /d C:\Users\demesao\OneDrive - CEVA Logistics\Documents\Centreon API && python centreon_proxy.py"
timeout /t 3 /nobreak >nul
echo.
echo Opening Dashboard in browser...
start http://localhost:5500
echo.
echo To stop, close the proxy window.
echo ========================================
pause
@echo off
echo ========================================
echo   Centreon Dashboard
echo ========================================
echo.
echo Starting Python Proxy...
start cmd /k "python centreon_proxy.py"
timeout /t 3 /nobreak >nul
echo.
echo Opening Dashboard...
start http://127.0.0.1:5000/website/index.html
echo.
echo ========================================
echo   Dashboard is running!
echo   Do not close the proxy window.
echo ========================================
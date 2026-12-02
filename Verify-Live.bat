@echo off
setlocal
cd /d "%~dp0"
if not exist ".env" (
  echo Copy your original project .env into this folder first.
  goto failed
)
docker compose up -d --build --wait
if errorlevel 1 goto failed
set "VERIFY_PY=%TEMP%\A4-auth-verifier\Scripts\python.exe"
if not exist "%VERIFY_PY%" py -3 -m venv "%TEMP%\A4-auth-verifier"
if errorlevel 1 goto failed
"%VERIFY_PY%" -m pip --disable-pip-version-check install "playwright>=1.50,<2"
if errorlevel 1 goto failed
"%VERIFY_PY%" scripts\capture_live.py
if errorlevel 1 goto failed
echo Live verification complete. Screenshot saved in screenshots\protected-profile.png.
pause
exit /b 0
:failed
echo Live verification did not complete. Check the message above.
pause
exit /b 1

@echo off
rem Avvio di AniGate su Windows: doppio clic su questo file.
rem Lancia start.ps1 senza modificare la policy di esecuzione del sistema.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" (
  echo.
  echo AniGate si e' fermato con un errore ^(codice %CODE%^). Leggi i messaggi qui sopra.
  pause
)
exit /b %CODE%

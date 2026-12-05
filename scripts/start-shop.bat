@echo off
cd /d %~dp0..
docker compose up -d --build
if errorlevel 1 exit /b 1
docker compose ps
echo Open http://localhost:3000 on the server.
pause

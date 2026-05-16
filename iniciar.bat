@echo off
cd /d "%~dp0"
echo Iniciando MARB Voice...
echo Esperando arranque del servidor (10s)...

REM Lanza el servidor en una ventana separada
start "MARB Voice Server" cmd /k "npm run dev"

REM Espera a que el servidor esté listo
timeout /t 10 /nobreak > nul

REM Abre el navegador cuando el servidor ya está arriba
start "" http://localhost:3000

echo MARB Voice abierto en http://localhost:3000
echo Para cerrarlo, cierra la ventana 'MARB Voice Server'

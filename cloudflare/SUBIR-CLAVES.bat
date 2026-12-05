@echo off
chcp 65001 >nul
title Los Caseritos - Subir claves a Cloudflare
color 0B
cd /d "%~dp0"
echo ========================================================
echo   ☁️  LOS CASERITOS EN CLOUDFLARE - Subir claves
echo ========================================================
echo.
echo   Pasa a Cloudflare las claves del panel y del inventario
echo   (las mismas de la PC). No se muestran en pantalla.
echo.
node herramientas/secretos.cjs nube || goto error

echo.
echo   ✔ Listo.
echo.
pause
exit /b 0

:error
color 0C
echo.
echo   ✗ Algo fallo. Lee el mensaje de arriba (o mandale una foto a Claude).
echo.
pause
exit /b 1

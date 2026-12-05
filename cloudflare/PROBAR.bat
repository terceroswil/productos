@echo off
chcp 65001 >nul
title Los Caseritos - Prueba de la version Cloudflare
color 0B
cd /d "%~dp0"
echo ========================================================
echo   ☁️  LOS CASERITOS EN CLOUDFLARE - Prueba completa
echo ========================================================
echo.
echo   Levanta una copia de prueba en esta PC, con datos de mentira,
echo   y revisa que todo funcione. No toca la tienda de verdad.
echo.
node herramientas/prueba.cjs || goto error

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

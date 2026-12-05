@echo off
chcp 65001 >nul
title Los Caseritos - Publicar en Cloudflare
color 0B
cd /d "%~dp0"
echo ========================================================
echo   ☁️  LOS CASERITOS EN CLOUDFLARE - Publicar
echo ========================================================
echo.
echo   Sube la ultima version de las paginas y del programa.
echo   Los datos (productos, fotos, ventas) NO se tocan.
echo.
node herramientas/preparar.cjs || goto error
call npx wrangler deploy || goto error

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

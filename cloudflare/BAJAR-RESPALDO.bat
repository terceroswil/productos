@echo off
chcp 65001 >nul
title Los Caseritos - Bajar respaldo de Cloudflare
color 0A
cd /d "%~dp0"
echo ========================================================
echo   ☁️  LOS CASERITOS EN CLOUDFLARE - Bajar respaldo
echo ========================================================
echo.
call :pedir_direccion || goto sinurl

echo   Baja una copia completa de la nube a data/respaldos-nube/
echo   No pisa nada de la tienda de la PC.
echo.
node herramientas/bajar-respaldo.cjs %URL% || goto error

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

:sinurl
color 0C
echo   ✗ Hace falta la direccion de la tienda en Cloudflare.
pause
exit /b 1

rem ── pide la direccion de la nube y la recuerda en .direccion ──
:pedir_direccion
set "URL="
set "OTRA="
if exist ".direccion" set /p URL=<".direccion"
if defined URL echo   Direccion guardada: %URL%
if defined URL set /p "OTRA=  Enter para usarla, o escribi otra: "
if not defined URL set /p "OTRA=  Direccion de la tienda (ej. https://loscaseritos.TU-CUENTA.workers.dev): "
if defined OTRA set "URL=%OTRA%"
if not defined URL exit /b 1
>".direccion" echo %URL%
echo.
exit /b 0

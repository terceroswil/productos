@echo off
chcp 65001 >nul
title Los Caseritos - Subir datos de la PC a Cloudflare
color 0E
cd /d "%~dp0"
echo ========================================================
echo   ☁️  LOS CASERITOS EN CLOUDFLARE - Subir datos de la PC
echo ========================================================
echo.
call :pedir_direccion || goto sinurl

echo   Sube productos, fotos, estadisticas e inventario de ESTA PC.
echo.
echo   ⚠️  Si la nube ya tiene datos, se REEMPLAZAN por los de la PC
echo      (ventas hechas en la nube incluidas).
echo.
set "RESP="
set "PISAR="
set /p "RESP=  Reemplazar lo que haya en la nube? (S/N): "
if /i "%RESP%"=="S" set "PISAR=--pisar"
echo.
node herramientas/subir-datos.cjs %URL% %PISAR% || goto error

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

@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Instalando a MOTOR_MORPH
echo Instalando a MOTOR MORPH. Baixa uns 10 GB das fontes oficiais; pode levar de 10 min a 1 h.
echo Se a internet cair, rode de novo: ele continua de onde parou.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1" %*
set CODIGO=%ERRORLEVEL%
echo.
if "%CODIGO%"=="0" goto pronto
echo A instalacao parou. Rode INSTALAR_MOTOR_MORPH.bat de novo: ele continua de onde parou.
echo Se repetir, guarde o arquivo runtime\instalar.log e use-o ao pedir ajuda.
goto fim
:pronto
echo Para abrir a MOTOR MORPH, use o atalho da area de trabalho ou ABRIR_ESTUDIO.bat nesta pasta.
:fim
echo.
echo Pressione qualquer tecla para fechar esta janela.
pause >nul
exit /b %CODIGO%

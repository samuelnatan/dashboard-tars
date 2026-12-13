@echo off
rem Acha o Python do MOTOR MORPH e guarda em %PY%. O ambiente (.venv) mora na pasta dos DADOS: a do programa, ou a que a
rem variavel MOTOR_MORPH_DADOS ou a chave "pasta_dados" do config.json desta pasta apontar (motor_morph\nucleo\caminhos.py).
set "DADOS=%MOTOR_MORPH_DADOS%"
if not defined DADOS if exist "%~dp0..\config.json" for /f "tokens=1,* delims=:" %%A in ('findstr /c:"pasta_dados" "%~dp0..\config.json"') do set "DADOS=%%B"
rem sem MOTOR_MORPH_DADOS nem "pasta_dados": a pasta do programa. Vem antes da limpeza, que quebra com a variavel vazia.
if not defined DADOS set "DADOS=%~dp0.."
if defined DADOS set "DADOS=%DADOS:"=%"
if defined DADOS for /f "tokens=* delims= " %%X in ("%DADOS%") do set "DADOS=%%X"
if defined DADOS if "%DADOS:~-1%"=="," set "DADOS=%DADOS:~0,-1%"
if defined DADOS set "DADOS=%DADOS:\\=\%"
if not defined DADOS set "DADOS=%~dp0.."
set "PY=%DADOS%\.venv\Scripts\python.exe"

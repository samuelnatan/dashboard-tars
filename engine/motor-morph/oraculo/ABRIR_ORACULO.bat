@echo off
rem Abre o Oraculo no navegador padrao deste PC (janela propria quando o navegador permite). Precisa do Node.js.
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0abrir.ps1"

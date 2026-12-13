@echo off
cd /d "%~dp0"
set "PAINEL_EXECUTION_MODE=production"
node -e "fetch('http://127.0.0.1:4411/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 goto abrir
start "Dashboard TARS" cmd /k "npm start"
node -e "const fim=Date.now()+60000; async function tentar(){try{if((await fetch('http://127.0.0.1:4411/api/saude')).ok)return}catch{} if(Date.now()<fim)setTimeout(tentar,500);else process.exitCode=1} tentar()"
if errorlevel 1 exit /b 1
:abrir
start "" "http://127.0.0.1:4411/"

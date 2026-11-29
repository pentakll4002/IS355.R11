@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==============================================================
echo   UIT STUDENT CLUB DAO (IS355.R11) - ONE-CLICK LAUNCHER
echo ==============================================================
echo.

:: 1. Kiem tra dependencies co ban
if not exist "node_modules" (
    echo [LOI] Chua cai dat dependencies root. Hay chay: npm install
    goto :fail
)

if not exist "frontend\node_modules" (
    echo [LOI] Chua cai dat dependencies Frontend. Hay chay: cd frontend ^&^& npm install
    goto :fail
)

set "PY_EXE=python"
if exist ".venv\Scripts\python.exe" (
    set "PY_EXE=%~dp0.venv\Scripts\python.exe"
)

:: 2. Khoi dong Hardhat Node (cong 8545)
node -e "const net=require('net');const s=net.connect(8545,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));" >nul 2>&1
if not errorlevel 1 goto :hardhat_running

echo [1/4] Dang khoi dong Hardhat Local Blockchain Node - cong 8545...
start "UIT DAO - 1. Hardhat Node (8545)" cmd /k "cd /d "%~dp0" && npx hardhat node"

echo       Dang cho cong 8545 san sang...
node -e "const net=require('net');let n=0;function t(){const s=net.connect(8545,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>{if(++n>60){process.exit(1)}setTimeout(t,500)})}t();"
if errorlevel 1 (
    echo [LOI] Qua thoi gian cho Hardhat Node mo cong 8545.
    goto :fail
)
echo       Hardhat Node da san sang!
goto :deploy_step

:hardhat_running
echo [1/4] Hardhat Node da dang chay tai cong 8545. Bo qua buoc khoi dong lai.

:deploy_step
:: 3. Deploy Smart Contracts & nap 3 ETH Treasury
echo.
echo [2/4] Dang trien khai Smart Contracts - deploy:local...
call npm run deploy:local
if errorlevel 1 (
    echo [LOI] Deploy Smart Contracts that bai.
    goto :fail
)

:: 4. Khoi dong Backend FastAPI + Web3.py (cong 8000)
echo.
node -e "const net=require('net');const s=net.connect(8000,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));" >nul 2>&1
if not errorlevel 1 goto :backend_running

echo [3/4] Dang khoi dong Backend FastAPI + Web3.py - cong 8000...
start "UIT DAO - 2. Backend FastAPI (8000)" cmd /k "cd /d "%~dp0" && "%PY_EXE%" backend\app.py"
goto :frontend_step

:backend_running
echo [3/4] Backend FastAPI da dang chay tai cong 8000.

:frontend_step
:: 5. Khoi dong Frontend React DApp (cong 3000)
echo.
node -e "const net=require('net');const s=net.connect(3000,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));" >nul 2>&1
if not errorlevel 1 goto :frontend_running

echo [4/4] Dang khoi dong Frontend React DApp - cong 3000...
start "UIT DAO - 3. Frontend DApp (3000)" cmd /k "cd /d "%~dp0frontend" && npm run dev"
goto :done

:frontend_running
echo [4/4] Frontend DApp da dang chay tai cong 3000.

:done
echo.
echo ==============================================================
echo   HE THONG DA KHOI CHAY THANH CONG!
echo --------------------------------------------------------------
echo   Frontend DApp : http://localhost:3000
echo   Backend API   : http://localhost:8000/docs
echo   Hardhat RPC   : http://127.0.0.1:8545 (Chain ID: 31337)
echo --------------------------------------------------------------
echo   Luu y MetaMask: Neu vua khoi dong lai Hardhat Node, hay vao
echo   Settings ^> Advanced ^> Clear activity tab data de reset nonce.
echo ==============================================================
echo.
if /i "%~1"=="--no-pause" exit /b 0
pause
exit /b 0

:fail
if /i "%~1"=="--no-pause" exit /b 1
pause
exit /b 1

@echo off
setlocal
cd /d "%~dp0"
echo === Building SupremeTanki.exe ===

where py >nul 2>nul
if errorlevel 1 (
    echo ERROR: Python launcher "py" not found. Install Python 3.10+ first.
    pause
    exit /b 1
)

py -3 -c "import PyInstaller" >nul 2>nul
if errorlevel 1 (
    echo Installing PyInstaller...
    py -3 -m pip install --upgrade pyinstaller
    if errorlevel 1 (
        echo ERROR: failed to install PyInstaller.
        pause
        exit /b 1
    )
)

py -3 -c "from PIL import Image" >nul 2>nul
if errorlevel 1 (
    py -3 -m pip install pillow
    if errorlevel 1 exit /b 1
)
py -3 -c "from PIL import Image, ImageOps; im=Image.open('TOS.png').convert('RGBA'); ImageOps.pad(im,(256,256),method=Image.Resampling.LANCZOS,color=(0,0,0,0)).save('TOS.ico',sizes=[(n,n) for n in (16,20,24,32,40,48,64,96,128,256)])"
if errorlevel 1 (
    echo ERROR: Could not generate TOS.ico from TOS.png.
    pause
    exit /b 1
)

py -3 -m PyInstaller --noconfirm --clean --onefile --name SupremeTanki ^
  --icon "TOS.ico" ^
  --add-data "bot_play.py;." ^
  --add-data "cdp.py;." ^
  --add-data "install.py;." ^
  --add-data "capture_tanks.js;." ^
  --add-data "overlay.js;." ^
  --add-data "map_boxes.json;." ^
  --add-data "nav_calib.json;." ^
  --hidden-import=install ^
  --hidden-import=bot_play ^
  --hidden-import=cdp ^
  launcher.py

if errorlevel 1 (
    echo.
    echo BUILD FAILED.
    pause
    exit /b 1
)

copy /y "dist\SupremeTanki.exe" "SupremeTanki.exe" >nul
if errorlevel 1 (
    echo.
    echo WARNING: could not copy to SupremeTanki.exe - close it if it is running.
    echo The build is available at dist\SupremeTanki.exe
    pause
    exit /b 1
)

if exist "TankiESP.exe" del /f /q "TankiESP.exe" >nul 2>nul
if exist "TankiESP.spec" del /f /q "TankiESP.spec" >nul 2>nul

echo.
echo BUILD OK: %~dp0SupremeTanki.exe
pause

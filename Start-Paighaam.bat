@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    py -3 -m venv .venv || python -m venv .venv || goto error
)
".venv\Scripts\python.exe" -c "import sys; assert sys.version_info >= (3,11)" || goto error
".venv\Scripts\python.exe" -c "import bleak" 2>nul || ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto error
".venv\Scripts\python.exe" run.py || goto error
exit /b 0
:error
echo Check the error above. First setup needs Python 3.11 or newer and internet.
echo The simulator also opens directly from Start-Simulator.html without Python.
pause
exit /b 1

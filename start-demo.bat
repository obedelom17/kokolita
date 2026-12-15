@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Premiere installation, patiente 1 a 2 minutes...
  python -m venv .venv || (echo Python introuvable. Voir le README, etape 1. & pause & exit /b 1)
)
call .venv\Scripts\activate.bat
pip install -q -e . || (echo Installation echouee. Verifie ta connexion internet. & pause & exit /b 1)
python -m smartwaste demo
pause

@echo off
setlocal
REM ============================================================================
REM  DAVAR CAMPUS - BOUTON "MAJ"
REM
REM  Double-cliquez ce fichier : le campus se met a jour tout seul.
REM  Les fichiers sont ajoutes/actualises sans supprimer les fichiers locaux.
REM  Vos valeurs (.env.local) sont preservees. Une copie de secours est faite.
REM ============================================================================
chcp 65001 >nul 2>&1
title DAVAR CAMPUS - Mise a jour

REM  Se placer dans le dossier de ce fichier (davar-app), quel que soit le disque.
cd /d "%~dp0"
set "SCRIPT=%~dp0scripts\MAJ.ps1"

if not exist "%SCRIPT%" (
  echo.
  echo   ERREUR : scripts\MAJ.ps1 est introuvable.
  echo   Le fichier MAJ.bat doit rester dans le dossier davar-app.
  echo.
  pause
  exit /b 1
)

echo.
echo   DAVAR CAMPUS - mise a jour
echo   ==========================
echo.
echo   Verification du script avant de le lancer...
echo.

powershell -ExecutionPolicy Bypass -NoProfile -Command "$t=$null;$e=$null;$null=[System.Management.Automation.Language.Parser]::ParseFile('%SCRIPT%',[ref]$t,[ref]$e);if($e){foreach($x in $e){Write-Host ('   ERREUR ligne '+$x.Extent.StartLineNumber+' : '+$x.Message) -ForegroundColor Red};exit 1}else{Write-Host '   Script valide.' -ForegroundColor Green;exit 0}"

if errorlevel 1 (
  echo.
  echo   Le script ne peut pas demarrer.
  echo   Copiez le message d erreur ci-dessus et envoyez-le.
  echo.
  pause
  exit /b 1
)

echo.
echo   Le campus va se mettre a jour depuis GitHub.
echo   Les fichiers existants seront actualises sans supprimer les fichiers locaux.
echo   Vos valeurs (.env.local) seront preservees.
echo.
pause

REM  Ne pas utiliser -NoExit : le code retour de MAJ.ps1 doit etre traite ici.
powershell -ExecutionPolicy Bypass -NoProfile -File "%SCRIPT%"
set "CODE=%ERRORLEVEL%"

if not "%CODE%"=="0" (
  echo.
  echo   La mise a jour a echoue (code %CODE%).
  echo   Aucun deploiement n a ete effectue.
  echo.
  pause
  exit /b %CODE%
)

echo.
echo   MISE A JOUR TERMINEE.
echo   Vous pouvez maintenant lancer DEPLOYER.bat.
echo.
pause
exit /b 0

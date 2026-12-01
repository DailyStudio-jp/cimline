@echo off
setlocal

set "CIMLINE_DIR=%~dp0"
set "CIMLINE_EXE=%CIMLINE_DIR%release\win-unpacked\CimLine.exe"

if not exist "%CIMLINE_EXE%" (
  echo CimLineの完成版がまだありません。
  echo 先にリポジトリのフォルダーで npm run package:win を実行してください。
  pause
  exit /b 1
)

start "" /D "%CIMLINE_DIR%release\win-unpacked" "%CIMLINE_EXE%"
exit /b 0

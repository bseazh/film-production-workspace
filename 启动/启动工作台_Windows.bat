@echo off
chcp 65001 >nul
REM 影视统筹工作台 — Windows 启动器
REM 双击此文件即可启动

REM 此文件在 启动\ 子目录，往上一级才是项目根目录
cd /d "%~dp0.."

REM 找 Python：优先 py 启动器，再退而求其次 python
where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    set PY=py -3
    goto :run
)
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    set PY=python
    goto :run
)

echo.
echo   X 没有找到 Python 3。
echo.
echo   请先安装：访问 https://www.python.org/downloads/
echo   安装时务必勾选「Add Python to PATH」。
echo   装好后重新双击此文件即可。
echo.
echo [%DATE% %TIME%] 错误：未找到 Python >> "%~dp0..\startup.log"
pause
exit /b 1

:run
%PY% scripts\launcher.py
set EXIT_CODE=%ERRORLEVEL%

if %EXIT_CODE% NEQ 0 (
    echo.
    echo   启动失败（退出码 %EXIT_CODE%）。
    echo   如需查看完整日志，请打开：%~dp0..\startup.log
    echo.
) else (
    echo.
    echo   工作台已关闭。
    echo.
)
pause

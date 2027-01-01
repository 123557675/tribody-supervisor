@echo off
title 三体监工台 - 真正重启 8770
rem start.bat 再次双击只会打开已有实例的浏览器页面，不会重启服务。
rem 本脚本先结束监听 127.0.0.1:8770 的旧 node 进程，再启动 start.bat，让新代码真正加载。
powershell -NoProfile -ExecutionPolicy Bypass -Command "$c=Get-NetTCPConnection -LocalPort 8770 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){ $p=Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if(!$p -or $p.ProcessName -ne 'node'){Write-Host ('8770 被其他进程占用：PID '+$c.OwningProcess+' '+(($p | ForEach-Object ProcessName) -join '')); exit 1}; Stop-Process -Id $p.Id -Force; Write-Host ('已结束旧监听进程 node PID '+$p.Id); Start-Sleep -Milliseconds 1500 } else { Write-Host '8770 无监听进程，直接启动' }"
if errorlevel 1 (
  echo.
  echo 未能自动重启：请手动关闭运行三体监工台的黑色窗口，确认 8770 无监听后再双击 start.bat。
  pause
  exit /b 1
)
start "" "%~dp0start.bat"
exit /b 0

@echo off
powershell -NoProfile -Command "$pids = (Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique; if ($pids) { foreach ($p in $pids) { Stop-Process -Id $p -Force; Write-Host ('Stopped Lumen Comic Studio PID ' + $p) } } else { Write-Host 'Lumen Comic Studio is not running on port 8788.' }"
timeout /t 2 >nul

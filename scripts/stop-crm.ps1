#Requires -Version 7.2
# 이 작업공간의 CRM API(5187)·화면 서버(5177)만 종료함. 다른 프로그램이 포트를 쓰면 건드리지 않음.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/crm-process.ps1"
$stopped = 0
foreach ($port in @($apiPort, $webPort)) {
    foreach ($process in @(Get-PortProcess $port)) {
        if (!(Test-CrmProcess $process)) { Write-Warning "$port 포트의 프로세스가 CRM 서버가 아니어서 종료하지 않음"; continue }
        Stop-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
        $stopped++
    }
}
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $left = @($apiPort, $webPort | ForEach-Object { Get-PortProcess $_ } | Where-Object { Test-CrmProcess $_ })
    if (!$left.Count) { break }
    Start-Sleep -Milliseconds 250
}
if ($left.Count) { throw 'CRM 서버 종료를 확인하지 못함' }
Write-Host ($stopped ? 'CRM 서버를 종료했음' : 'CRM 서버가 실행 중이지 않음')

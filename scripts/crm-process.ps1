# CRM 서버 프로세스 확인 공용 함수임. 포트를 쓰는 프로세스가 이 작업공간의 node인지 확인한 뒤에만 다룸.
$crmRoot = Split-Path $PSScriptRoot -Parent
$apiPort = 5187
$webPort = 5177

function Get-PortProcess([int]$Port, [string]$Address) {
    $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    # 주소를 주면 그 주소(또는 모든 주소 0.0.0.0·::)에 묶인 프로세스만 돌려줌. 화면 서버를 주소별로 따로 띄울 때 씀.
    if ($Address) { $connections = $connections | Where-Object { $_.LocalAddress -in @($Address, '0.0.0.0', '::') } }
    foreach ($id in @($connections | Select-Object -ExpandProperty OwningProcess -Unique)) {
        Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue
    }
}

function Test-CrmProcess($Process) {
    if (!$Process -or $Process.Name -notmatch '^node(\.exe)?$') { return $false }
    $line = [string]$Process.CommandLine
    $match = $line.Contains($crmRoot, [StringComparison]::OrdinalIgnoreCase) -or
        $line.Contains($crmRoot.Replace('\', '/'), [StringComparison]::OrdinalIgnoreCase)
    if ($match) { return $true }
    # vite는 상대 경로로 실행되므로 작업 폴더 대신 부모 프로세스의 명령줄을 확인함.
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($Process.ParentProcessId)" -ErrorAction SilentlyContinue
    return [bool]($parent -and ([string]$parent.CommandLine).Contains($crmRoot, [StringComparison]::OrdinalIgnoreCase))
}

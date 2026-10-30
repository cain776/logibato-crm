#Requires -Version 7.2
<#
CRM API(5187)와 화면 개발 서버(5177)를 실행함.
  -Background   창을 닫아도 서버를 유지함. 로그는 .local/api.log·web.log
  -OpenBrowser  준비되면 브라우저로 http://127.0.0.1:5177 을 엶
  -Workspace    배포된 릴리스 대신 현재 작업공간의 코드를 실행함.
  -Tailscale    테일스케일 IPv4 주소에도 화면 서버를 하나 더 띄움(휴대폰용). PC·휴대폰 모두 Tailscale에 로그인돼 있어야 함.
현재 릴리스가 .local/current-release.txt에 지정되어 있으면 해당 릴리스를 실행함.
파일 내용은 .local/releases를 기준으로 한 상대 경로임.
처음 실행하면 의존성을 설치하고, data 폴더가 없으면 초기 자료(2026-10 주간 보고 18개 업체)를 만듦.
#>
param([switch]$Background, [switch]$OpenBrowser, [switch]$Workspace, [switch]$Tailscale)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/crm-process.ps1"

if (!$Workspace) {
    $releasePointer = Join-Path $crmRoot '.local/current-release.txt'
    if (Test-Path -LiteralPath $releasePointer) {
        $relativeRelease = ([string](Get-Content -LiteralPath $releasePointer -Raw)).Trim()
        if (!$relativeRelease -or [IO.Path]::IsPathRooted($relativeRelease) -or
            (($relativeRelease -split '[/\\]') -contains '..')) {
            throw '현재 릴리스는 .local/releases 하위의 상대 경로여야 함'
        }
        $releasesRoot = [IO.Path]::GetFullPath((Join-Path $crmRoot '.local/releases'))
        $releasePrefix = $releasesRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
        $releaseRoot = [IO.Path]::GetFullPath((Join-Path $releasesRoot $relativeRelease))
        if (!$releaseRoot.StartsWith($releasePrefix, [StringComparison]::OrdinalIgnoreCase)) {
            throw '현재 릴리스가 .local/releases 경로를 벗어남'
        }
        $releaseRoot = (Resolve-Path -LiteralPath $releaseRoot).ProviderPath
        if (!$releaseRoot.StartsWith($releasePrefix, [StringComparison]::OrdinalIgnoreCase)) {
            throw '현재 릴리스의 실제 경로가 .local/releases를 벗어남'
        }
        $releaseScript = Join-Path $releaseRoot 'scripts/start-crm.ps1'
        if (!(Test-Path -LiteralPath $releaseScript -PathType Leaf)) {
            throw '현재 릴리스의 시작 스크립트가 없음'
        }
        # 연결 경로를 통한 릴리스 외부 실행을 막음. data·node_modules 연결은 검사 대상이 아님.
        $entry = Get-Item -LiteralPath $releaseScript
        while ($entry -and !$entry.FullName.Equals($crmRoot, [StringComparison]::OrdinalIgnoreCase)) {
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw '현재 릴리스의 시작 경로에는 연결 경로를 사용할 수 없음'
            }
            $entry = if ($entry.PSIsContainer) { $entry.Parent } else { $entry.Directory }
        }
        $releaseArguments = @{ Background = $Background; OpenBrowser = $OpenBrowser }
        if ($Tailscale) {
            # 이 옵션이 생기기 전 릴리스는 모르는 옵션이라 127.0.0.1에만 띄움.
            if ((Get-Content -LiteralPath $releaseScript -Raw) -match '\$Tailscale') { $releaseArguments.Tailscale = $true }
            else { Write-Warning '현재 릴리스의 시작 스크립트에 -Tailscale 옵션이 없어 127.0.0.1에만 띄움' }
        }
        & $releaseScript @releaseArguments
        return
    }
}

$nodeVersion = (node --version) -replace '^v', ''
if ([int]($nodeVersion.Split('.')[0]) -ne 24) { throw "Node.js 24가 필요함. 현재 $nodeVersion" }
$serverDir = Join-Path $crmRoot 'server'
$frontendDir = Join-Path $crmRoot 'frontend'
$logDir = Join-Path $crmRoot '.local'
New-Item -ItemType Directory -Force $logDir | Out-Null

foreach ($dir in @($serverDir, $frontendDir)) {
    if (!(Test-Path (Join-Path $dir 'node_modules'))) {
        Write-Host "의존성 설치: $dir"
        Push-Location $dir
        try { npm install --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm install 실패' } } finally { Pop-Location }
    }
}
if (!(Test-Path (Join-Path $crmRoot 'data/crm.sqlite')) -and !(Test-Path (Join-Path $crmRoot 'data/companies.json'))) {
    Write-Host '초기 자료를 생성함'
    node (Join-Path $serverDir 'src/seed.ts')
    if ($LASTEXITCODE) { throw '초기 자료 생성 실패' }
}

$tailscaleIp = $null
if ($Tailscale) {
    $tailscaleCommand = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
    if (!$tailscaleCommand) { $tailscaleCommand = Join-Path $env:ProgramFiles 'Tailscale/tailscale.exe' }
    if (!(Test-Path -LiteralPath $tailscaleCommand)) { throw 'Tailscale이 설치되어 있지 않음' }
    $tailscaleIp = ([string](& $tailscaleCommand ip -4)).Trim()
    if ($tailscaleIp -notmatch '^100\.\d+\.\d+\.\d+$') { throw 'Tailscale IPv4 주소를 확인하지 못함. Tailscale에 로그인돼 있는지 확인해야 함' }
}

# Address를 주면 그 주소에 묶인 서버만 확인함. 화면 서버는 127.0.0.1과 Tailscale 주소에 같은 포트로 따로 뜸.
function Start-CrmServer([string]$Name, [int]$Port, [string]$Dir, [string[]]$Arguments, [string]$Address) {
    $owner = @(Get-PortProcess $Port $Address)
    if ($owner.Count) {
        if ($owner | Where-Object { !(Test-CrmProcess $_) }) { throw "$Port 포트를 다른 프로그램이 사용 중임" }
        Write-Host "$Name 서버가 이미 실행 중임 ($Port)"
        return $null
    }
    $options = @{ FilePath = 'node'; ArgumentList = $Arguments; WorkingDirectory = $Dir; PassThru = $true }
    if ($Background) {
        $options.WindowStyle = 'Hidden'
        $options.RedirectStandardOutput = Join-Path $logDir "$Name.log"
        $options.RedirectStandardError = Join-Path $logDir "$Name-error.log"
    } else { $options.NoNewWindow = $true }
    return Start-Process @options
}

$viteScript = Join-Path $frontendDir 'node_modules/vite/bin/vite.js'
$api = Start-CrmServer 'api' $apiPort $serverDir @((Join-Path $serverDir 'src/main.ts'))
$web = Start-CrmServer 'web' $webPort $frontendDir @($viteScript, '--host', '127.0.0.1') '127.0.0.1'
$webTailscale = $null
if ($tailscaleIp) {
    $webTailscale = Start-CrmServer 'web-tailscale' $webPort $frontendDir @($viteScript, '--host', $tailscaleIp) $tailscaleIp
}

$hosts = @('127.0.0.1') + @($tailscaleIp | Where-Object { $_ })
foreach ($webHost in $hosts) {
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            $health = Invoke-RestMethod "http://${webHost}:$webPort/api/health" -TimeoutSec 2
            if ($health.ok) { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (!$ready) { throw "서버 준비를 확인하지 못함($webHost). $logDir 의 로그를 확인해야 함" }
}
Write-Host "CRM 준비 완료: http://127.0.0.1:$webPort"
if ($tailscaleIp) { Write-Host "휴대폰(Tailscale): http://${tailscaleIp}:$webPort" }
if ($OpenBrowser) { Start-Process "http://127.0.0.1:$webPort/crm/pipeline" }
if ($Background) { return }

Write-Host '종료하려면 Ctrl+C를 누름'
try {
    if ($web) { $web.WaitForExit() } elseif ($api) { $api.WaitForExit() }
} finally {
    foreach ($process in @($webTailscale, $web, $api)) { if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id } }
}

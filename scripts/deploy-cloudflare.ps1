$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Push-Location $taskRoot
$previousAuthMode = $env:VITE_AUTH_MODE
try {
    $changes = git status --porcelain
    if ($LASTEXITCODE -ne 0 -or $changes) { throw '먼저 배포할 소스를 커밋해야 함' }
    $env:VITE_AUTH_MODE = 'cloudflare-access'
    npm run build --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw '화면 빌드 실패' }
    npm run typecheck --prefix cloudflare
    if ($LASTEXITCODE -ne 0) { throw 'Worker 타입 검사 실패' }
    npm run deploy --prefix cloudflare
    if ($LASTEXITCODE -ne 0) { throw 'Cloudflare 배포 실패' }
    node cloudflare/scripts/post-deploy.ts
    if ($LASTEXITCODE -ne 0) { throw '배포 후 Access·DB·뉴스 키 연결 검사 실패' }
} finally {
    $env:VITE_AUTH_MODE = $previousAuthMode
    Pop-Location
}

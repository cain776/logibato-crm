# Cloudflare CRM 시험 운영

기존 PC CRM을 보존하고 `C:\workspace\Logibato-crm-cloudflare`의 `cloudflare/free-poc` 브랜치에서 작업함. 원래 PC의 DB·프로세스·배포 포인터는 변경하지 않음. 시험용 Cloudflare DB와 PC DB는 각각 독립적임. 한쪽에서 수정한 자료가 다른 쪽으로 자동 반영되지 않음.

## 접속과 구성

- 접속 주소: https://logibato-crm-poc.cain776.workers.dev
- Workers & Pages > `logibato-crm-poc`: 화면·API·배포·호출 통계를 관리하는 곳임.
- 저장소 및 데이터베이스 > D1 > `logibato-crm-poc-db`: CRM 자료를 보관하는 곳임. Worker의 `DB` 바인딩으로 연결함.
- Zero Trust > Access 제어 > 애플리케이션 > 기존 CRM 앱: 접속 허용 대상을 관리하는 곳임. 현재 공개 호스트 `logibato-crm-poc.cain776.workers.dev/api/*`에 Cloudflare 계정 구성원 정책을 적용함. 화면 정적 파일은 공개함.
- Worker > 설정 > 변수 및 Secrets: 네이버 키를 보관하는 곳임. Git에 키를 넣지 않음.
- Worker > 관찰 가능성: 실제 오류·CPU 시간을 확인하는 곳임.

Cloudflare 로그인을 통과한 이메일을 CRM 계정과 연결함. 승인된 관리자 이메일은 기존 `s-admin / Admin`의 `US-04`에 연결함. 담당자·작성 이력·업무 ID를 유지함. 기존 비밀번호 salt/hash는 D1에 올리지 않음. CRM 내 비밀번호 입력·변경은 Access 계정 안내로 대체함.

현재 직원 계정 3개는 ID·이름·권한을 보존하며 이메일을 임의로 정하지 않음. 직원 추가 시 다음 순서를 따름.

1. CRM > 설정 > 계정관리에서 기존 직원의 이메일을 입력함. 새 계정으로 다시 만들면 기존 담당자 이력이 분리되므로 기존 계정을 수정함.
2. Cloudflare Access에서도 해당 직원의 이메일 접속을 허용함. 현재 Cloudflare 계정 구성원 정책만으로는 일반 직원이 접속되지 않음. 직원 이용 전 이메일 허용 정책·로그인 수단을 별도로 설정해야 함. CRM 이용만을 위해 Cloudflare 관리자 권한을 줄 필요는 없음.
3. 직원이 접속 주소를 열고 로그인한 뒤 본인 이름으로 표시되는지 확인함.

## 화면과 기능

로그인 첫 화면은 기존 로고·제목·카드·초록색 로그인 버튼을 재사용함. Access 모드에서는 비밀번호 칸을 두지 않고 로그인 버튼이 보호된 `/api/auth/entry`로 화면을 이동시킴. 인증과 CRM 계정 허용 검사를 통과하면 외부 입력을 이동 주소로 사용하지 않고 `/`로 돌아옴. 로그인 전 API 세션 조회가 Access 인증으로 이동하거나 401을 반환하면 오류 화면 대신 로지바토 로그인 화면을 표시함. 서버 오류와 계정 허용 거절은 로그인 전 상태로 숨기지 않음.

이 첫 화면을 기존 URL에서 먼저 보이게 하려면 **화면 정적 파일은 공개하고 `/api` 이하 전체는 Access로 보호**해야 함. Worker 전체 트래픽 보호가 먼저 적용되면 코드가 배포돼도 Cloudflare 인증 화면이 먼저 표시됨. Access 변경은 대시보드에서 해당 앱을 확인한 뒤 진행함. API 보호를 마련하지 않은 채 전체 보호를 해제하지 않음. 앱을 새로 만들면 대상 AUD도 달라지므로 Worker의 `ACCESS_AUD`와 함께 맞춰야 함. `post-deploy.ts`는 공개 화면의 200과 보호 화면의 302를 모두 인식하며, 세션·진입·자료·백업 API는 반드시 Access 302인지 검사함.

2026-10-30 사용자가 기존 Access 앱의 대상을 위 `/api/*` 공개 호스트 한 줄로 저장하고 Worker 전체 대상을 제거함. 원격 익명 요청으로 첫 화면·아이콘 200, 로그인 진입·세션·업체·전체 백업 API 302를 확인함. 인증 대상 AUD도 기존 Worker 설정과 일치함. 첫 화면 코드 `1697f55`, 배포 버전 `692b84f0-09f0-497e-a6cc-d8a6bced8f37`임. 이미 로그인한 브라우저는 바로 업무 화면으로 들어갈 수 있으며, 새 로그인 화면은 시크릿 창에서 확인함.

Access 모드 로그아웃은 같은 원본의 `/cdn-cgi/access/logout`을 쿠키와 함께 요청하되 기본 로그인 화면으로의 이동은 따라가지 않음. 이어서 `/api/auth/session`이 401 또는 Access 이동 응답으로 바뀌었는지 확인한 후 화면 세션·조회 캐시를 비우고 `/`로 돌아감. 인증이 유지되거나 종료 요청이 실패하면 성공으로 표시하지 않음. 로그인 버튼을 누른 뒤에는 Cloudflare 본인 인증 단계를 계속 거침.

기존 모바일 하단 메뉴·아이콘·흰 바탕·PC 화면을 유지함. 업체·영업 타겟·파이프라인·활동·견적·목표·주간 보고 API는 기존 업무 코드를 공용으로 사용함. D1 저장 어댑터는 읽은 자료 버전 전부를 저장 직전에 검사하며, 충돌 시 409로 거절함. 여러 자료를 함께 바꾸는 요청은 변경 전 백업까지 한 D1 batch로 저장하거나 전부 취소함.

Access 인증표의 서명·발급자·대상 앱·만료를 확인하며 이메일 헤더만으로 로그인하지 않음. 정적 파일을 사용하는 Worker는 `ctx.access`가 전달되지 않을 수 있어 JWT 검증을 함께 지원함. 수정 요청은 같은 원본과 CSRF 값을 확인함. 재로그인은 새 창을 사용해 입력 중인 업무 화면을 유지함.

뉴스 수집은 종료 업체를 제외한 화주·플랫폼만 대상으로 함. 한 요청에서 전체 수집·유사 제목 정리를 수행하지 않고 수집 → 후보 준비 → 업체 내 중복 제거 → 유사 제목 정리 → 저장 단계로 나눔. 제목 비교는 D1 SQL로 수행함. 요청당 후보 준비·중복 제거는 20건, 유사 비교는 10건씩 처리함. D1 무료의 요청당 50개 쿼리·문장당 바인딩 제한도 함께 고려함. 중요·직접 등록 표시, 삭제 기사 제외 목록, 달별 5건 규칙을 보존함. 정리 중 기사를 삭제하거나 주요 표시를 바꾸면 최신 버전으로 준비를 다시 수행함.

수집 중 창을 닫으면 해당 작업이 멈추며 다시 수집을 누르면 최근 30분 이내 작업을 이어서 수행함. 자동 예약 수집은 아직 두지 않음. 기사 원문 미리보기는 앞 64KB의 제목·요약·날짜 메타 정보만 읽음. 빠진 값은 등록 창에서 직접 입력할 수 있음.

수집 진행 화면은 수집·정리 준비의 업체 수, 중복 제거·유사 제목 비교의 기사 처리 건수, 최종 저장 단계를 구분해 표시함. 처리 건수는 D1의 실제 완료 상태와 이번 요청의 커밋 대상 건수로 계산함. 2026-10-30 실제 호스팅 수집은 화주·플랫폼 35곳 모두 성공, 새 기사 8건 추가·8건 정리 후 전체 258건으로 완료됨. 관찰한 뉴스 POST 요청 107건은 오류가 없고 CPU 최대 9ms였음. 전체 자동 예약이나 모든 부하에서의 무료 한도 충족을 검증한 것으로 해석하지 않음.

## 개발·검증·배포

Node 24가 필요함. 의존성을 각 폴더에 독립 설치함. 아래 검사는 한 번에 하나씩 실행함.

```powershell
npm ci --prefix frontend
npm ci --prefix server
npm ci --prefix cloudflare
npm test --prefix server
npm test --prefix frontend
npm test --prefix cloudflare
npm run typecheck --prefix server
npm run typecheck --prefix cloudflare
```

Cloudflare 통합 테스트는 실제 Worker 번들을 Node SQLite D1 모형에 연결해 로그인·역할·CSRF·CRUD·동시 수정·다중 자료 취소·뉴스 SQL 결과를 검증함. 원본 운영 DB를 열거나 수정하지 않음. 로컬 실제 workerd 검증은 아래 명령을 사용함. 이관 SQL과 로컬 DB가 준비된 경우에만 동작함. 로컬 JWKS 서버와 일회용 RSA 키로 실제 인증서 요청·서명 검증을 통과시킴. 모의 발급자 설정은 Git에서 제외된 로컬 설정에만 저장하며 배포 설정을 변경하지 않음.

```powershell
cd cloudflare
node node_modules/wrangler/bin/wrangler.js d1 migrations apply logibato-crm-poc-db --local --persist-to .wrangler/state
node node_modules/wrangler/bin/wrangler.js d1 execute logibato-crm-poc-db --local --persist-to .wrangler/state --file ../.local/migration-20261030/import.sql
node scripts/local-smoke.ts
```

배포는 저장소 루트에서 아래 스크립트를 실행함. 공식 Wrangler 로그인이 필요함. 먼저 소스를 커밋하고 사용함. 화면을 Access 모드로 빌드하고 Worker 타입 검사 후 시험용 Worker에 배포함. 현재 GitHub 자동 배포는 연결하지 않음. 검증 뒤 이 브랜치를 검토·병합하고 `dev → main → Cloudflare` 자동 배포를 연결할 수 있음. Node 전용 기존 main을 현재 Worker에 바로 연결하지 않음.

```powershell
pwsh -File scripts/deploy-cloudflare.ps1
```

이 스크립트는 D1 자료를 다시 덮어쓰지 않음. SQL 구조 변경이 생기면 해당 migration을 검토하고 `d1 migrations apply ... --remote`로 먼저 적용함. 유료 플랜 전환·유료 리소스 생성은 수행하지 않음.

## 자료 이관과 백업

운영 SQLite를 읽기 전용으로 열고 온라인 백업을 만들어 WAL까지 일치하는 시점을 확보함. 원본 스냅샷·이관 SQL·기대 자료·검증 결과는 `.local/migration-20261030/`에 보관하며 Git에서 제외함. 관리자 이메일 연결과 비밀번호 해시 제거만 변환하며 ID·배열 순서·다음 번호·수정일·제외 목록은 보존함. 빈 D1만 처음 가져오도록 SQL에 검사 조건을 둠. 사용 중인 D1에 재실행하지 않음.

```powershell
node cloudflare/scripts/prepare-data.ts C:\workspace\Logibato-crm\data\crm.sqlite .local\새로운-이관폴더 관리자이메일 s-admin
# D1 migration 적용 후 빈 DB임을 확인한 경우에만 생성된 import.sql을 --remote로 실행함.
node cloudflare/scripts/verify-data.ts .local\새로운-이관폴더
```

2026-10-30 이관 대조 결과: 업체 44개, 영업 타겟 166개, 활동 기록 116개, 진행 업데이트 68개, 주간 보고 4개, 견적 2개, 분기 목표 0개, 뉴스 그룹 42개·기사 258건, 담당자 5명·로그인 계정 4개임. 원문·ID·순서·수정일·다음 번호가 모두 일치함. 초기 원격 DB 크기는 약 1.36MB임.

CRM 설정의 전체 자료 백업은 계정 이메일 연결·뉴스·제외 목록을 포함한 JSON임. Cloudflare 자격 증명·네이버 키는 포함하지 않음. 업무 JSON 내보내기는 기존처럼 계정을 제외함. 종류별 변경 전 자료를 D1 안에 최근 50개씩 보관함. D1 전체 SQL 백업이 필요하면 다음처럼 별도 파일로 받음.

```powershell
cd cloudflare
node node_modules/wrangler/bin/wrangler.js d1 export logibato-crm-poc-db --remote --output ../.local/backup-d1.sql
node node_modules/wrangler/bin/wrangler.js d1 time-travel info logibato-crm-poc-db
```

시점 복원은 D1 Time Travel을 사용함. 복원 직전 SQL 백업을 받고 대상 시점을 확인한 뒤 복원함. 무료 보관 기간은 최근 7일임. 더 오래 보관하려면 SQL 백업을 별도 안전한 저장소에 보관함. SQL 전체 복원 검증은 새 빈 D1에 먼저 가져와 검사하고 바인딩을 전환하는 방식으로 수행함. 원래 Node 운영본으로 되돌릴 때는 기존 PC CRM 주소를 사용함. Cloudflare 시험 운영 중 추가한 자료는 기존 PC에 자동 합쳐지지 않으므로 전환 전에 변경 자료를 확인해야 함.

## 확인 범위와 남은 확인

Node 회귀 테스트 90개, 기존 화면 테스트 83개와 Access 재로그인 API 테스트 2개, Cloudflare 통합 테스트 11개, 화면 구조·UI·글자·토큰 검사, 실제 로컬 workerd + D1 CRUD, 원격 D1 원문 대조를 수행함. 배포 후 화면·API·백업·아이콘의 익명 요청이 모두 Access 로그인으로 이동하는 것을 확인함. DB·정적 파일·뉴스 Secrets 2개 바인딩도 확인함. `cloudflare/scripts/post-deploy.ts`로 배포 후 연결을 다시 검사할 수 있음.

최초 CRM 배포 소스는 `b3ab011`이며 Worker 버전은 `fcdd694b-ce7f-4223-b2bd-fa102418dfa9`임. 로컬 실행 시간과 배포 시 표시되는 시작 시간은 실제 요청의 Cloudflare 과금 CPU 시간이 아님. 현재 CLI 인증으로 통계 조회 API는 403을 반환하지만 Wrangler 실시간 로그는 조회할 수 있음. 수정 후 사용자가 정상 대시보드 접속을 확인했고 실제 로그인 조회가 200·CPU 5ms로 기록됨. 함께 관찰한 설정·활동·업체·견적·목표·뉴스 조회도 200이었으며 CPU 2~8ms였음. 타겟 목록은 한 번 16ms가 관찰되어 JSON 원문의 반복 파싱·복사·직렬화를 제거함. 이 최적화 후 타겟 조회 및 큰 주간 보고 가져오기·뉴스 수집·원문 미리보기의 CPU는 추가 관찰이 필요함. 무료 한도 내 시험 운영을 위한 전환이며 장기간 안정 운영이 이미 검증됐다는 뜻은 아님.

2026-10-30 첫 로그인 장애를 수정함. Workers fetch에서 지원하지 않는 `redirect: error`가 인증서 요청을 500으로 중단시키는 문제였음. 인증서·DNS 요청을 `manual`로 바꾸고 3xx를 실패로 처리하여 외부 주소로 따라가지 않도록 유지함. 실제 workerd에서 JWKS·RSA 인증을 거치는 회귀 검증으로 보강함.

참조: [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/), [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/), [Access와 정적 파일](https://developers.cloudflare.com/workers/configuration/cloudflare-access/), [D1 시점 복구](https://developers.cloudflare.com/d1/reference/time-travel/).

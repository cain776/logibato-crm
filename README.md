# Logibato CRM

> Cloudflare 전환 검증용 작업 폴더임. 브랜치는 `cloudflare/free-poc`이며 기준 커밋은 `22a68d5e4e60`임. 기존 운영본은 `C:\workspace\Logibato-crm`에서 계속 실행함.
> Cloudflare 실행 코드는 `cloudflare/`에 있음. 화면은 Workers 정적 파일, API는 Worker, 자료는 D1, 로그인은 Access로 동작함. **실행·배포·직원 추가·복구는 [Cloudflare 전환 안내](docs/Cloudflare-전환.md)를 따름.** 아래 Node 실행 설명은 보존한 기존 운영 방식임.

영업 업체의 안건·이슈를 주 단위로 점검하고 업체 정보·영업 자료를 관리하는 내부 시스템임. 기획은 [CRM 기획서](docs/기획서/CRM-기획서.md)를 따름.

## 실행

Node.js 24와 PowerShell 7이 필요함. Node 내장 SQLite를 사용하므로 별도 DB 서버·Docker·인증 서버는 필요하지 않음.

처음 사용하기 전에 저장소 루트의 터미널에서 `node server/src/create-admin.ts`를 실행해 최초 관리자 계정을 만듦. 기존 내부 담당자를 선택하고 로그인 아이디·비밀번호를 입력함. 비밀번호 입력은 화면에 표시하지 않으며 공용 기본 비밀번호는 두지 않음. 샘플 업무 자료가 필요하면 관리자 생성 전에 `node server/src/seed.ts`를 실행함. 계정 준비 후 아래 방법으로 서버를 실행하고 로그인함. 기존 JSON 자료가 있으면 최초 DB 연결 때 자동 이관함.

- Windows: [실행.bat](실행.bat)을 더블클릭하면 서버를 백그라운드로 띄우고 브라우저를 엶. [종료.bat](종료.bat)은 이 작업공간의 CRM 서버만 종료함.
- 처음 실행하면 `frontend`·`server` 의존성을 설치함. SQLite와 기존 업체 JSON이 모두 없으면 2026-10-26 영업 주간 보고(W43·W44) 기준 샘플 자료를 만듦. 관리자 생성 등으로 DB가 이미 만들어져 있으면 자동으로 샘플을 넣지 않음.

```powershell
pwsh -File scripts/start-crm.ps1                        # 현재 창에서 실행 (Ctrl+C 종료)
pwsh -File scripts/start-crm.ps1 -Background -OpenBrowser
pwsh -File scripts/start-crm.ps1 -Background -OpenBrowser -Tailscale  # 휴대폰(Tailscale)에서도 봄
pwsh -File scripts/stop-crm.ps1
node server/src/seed.ts                                 # 업체가 없는 DB에 샘플 업무 자료 생성
```

| 구분 | 주소 | 비고 |
| --- | --- | --- |
| 화면 | http://127.0.0.1:5177 | Vite 개발 서버. `/api`를 API 서버로 넘김 |
| API | http://127.0.0.1:5187 | `frontend/dist`가 있으면 같은 포트에서 빌드된 화면도 제공함 |
| 화면(휴대폰) | http://<Tailscale IPv4>:5177 | `-Tailscale` 옵션으로 띄움. PC·휴대폰 모두 같은 Tailscale 계정에 로그인돼 있어야 하며 사내망에는 열리지 않음 |

로그는 `.local/api.log`·`.local/web.log`(휴대폰용은 `.local/web-tailscale.log`)에 있음.

## 로그인과 계정

- 아이디·비밀번호로 로그인함. 작성자는 로그인 계정에 연결된 내부 담당자로 기록함.
- 로그인 화면의 아이디·비밀번호 저장을 선택하면 성공한 아이디를 이 브라우저에 기억함. 비밀번호는 브라우저 비밀번호 관리자의 저장 기능을 이용하며 웹 저장소에는 남기지 않음. 실제 저장 여부는 브라우저 설정과 사용자 선택에 따름.
- 설정 > 계정관리에서 계정·이름·비밀번호·권한·사용 여부를 한곳에서 관리함. 담당자를 따로 등록하거나 연결할 필요 없음. 이름을 바꾸면 기존 업무에 연결된 담당자 이름에도 반영함.
- 비밀번호 없이 계정을 먼저 준비할 수 있음. 비밀번호 미설정 계정은 로그인할 수 없으며, 계정관리에서 비밀번호를 지정하고 사용으로 바꾸면 로그인할 수 있음.
- 비밀번호는 4~128자이며 숫자 4자리도 사용할 수 있음. 계정관리·본인 비밀번호 변경·최초 관리자 생성에 같은 기준을 적용함.
- 설정은 왼쪽 메뉴의 계정관리·내 계정·백업으로 나눔. 일반 사용자는 내 계정에서 본인 비밀번호를 변경함.
- 일반 사용자는 업무 자료를 조회·수정하고 본인 비밀번호를 변경함. 계정관리와 백업 내보내기는 관리자만 사용함.
- 비밀번호 변경·계정 수정·사용 중지 후에는 해당 계정으로 다시 로그인해야 함. 로그아웃·서버 재시작·세션 만료 때도 다시 로그인함.
- 계정은 `data/crm.sqlite`에 비밀번호 해시와 함께 저장함. 업무 JSON 내보내기에는 계정 해시·로그인 세션을 포함하지 않음. 전체 DB 백업에는 계정·뉴스·제외 기사 목록까지 포함함. 로그인 세션은 메모리에만 두므로 서버 재시작 후 다시 로그인함.
- 외부 HTTPS 운영 시 `CRM_PUBLIC_ORIGIN`에 실제 접속 주소를, `CRM_COOKIE_SECURE`에 `true`를 지정함. 계정·세션은 WMS·관리자 저장소와 공유하지 않음.

## 구조

페이지가 있는 CRM 전체 목록(파이프라인·활동 기록·활동 점검·업체 정보)의 기본 조회는 페이지당 200건임. 페이지당 행 수 선택으로 조정할 수 있음.

파이프라인 진행 상황은 각 사업·서비스에 연결된 안건의 시작일(`startedAt`)이 가장 최근인 내용을 표시함. 같은 시작일이면 수정일로 비교함. 연결 안건이 없는 줄에는 업체 전체 진행 상황을 대신 표시하지 않음.

파이프라인 한 줄은 업체 × 사업임. 기본 페이지당 200건을 표시하며 단계·확률·담당자·서비스·물량은 사업마다 따로 저장함. 같은 업체의 다른 사업 행을 수정해도 그 사업의 값은 유지함. 안건도 사업에 연결하며 안건 점검은 업체·사업으로 묶음. 일자별 탭은 안건 기한의 시작일·종료일 범위와 사업·담당자로 조회함. 사업이 불명확한 기존 안건은 임의 배정하지 않고 `-`로 표시함.

```text
Logibato-crm/
├─ frontend/            React 19 + TypeScript + Vite. 관리자 공통 UI(design-system) 복사본 사용
│  └─ src/
│     ├─ app/           라우터·AppShell·메뉴·휴대폰 하단 탭·로그인 확인
│     ├─ pages/         메뉴(도메인)별 화면. 다른 메뉴 화면을 직접 가져다 쓰지 않음(구조 검사)
│     │  ├─ dashboard/  대시보드
│     │  ├─ prospects/  영업 타겟팅 업체(법인·브랜드·샵 원문·컨택 후 관리 업체 이관)
│     │  ├─ pipeline/   파이프라인(목록·카드·휴대폰·활동 타임라인)
│     │  ├─ activities/ 활동·일정(활동 기록·후속 일정 달력)
│     │  ├─ quotes/     견적·계약
│     │  ├─ reports/    실적·예측
│     │  ├─ weekly/     업체 점검(활동 점검·주간 보고)
│     │  ├─ news/       업체 뉴스(주요 기사 포함)
│     │  ├─ companies/  업체 정보
│     │  ├─ settings/   계정관리·내 계정·백업
│     │  └─ auth/       로그인
│     ├─ features/      도메인별 입력 팝업·편집(activities=활동, companies, pipeline, quotes, reports, weekly, news, accounts, auth)
│     ├─ entities/crm/  자료 형태·표시 문구·조회 훅·목록 정렬·실적 집계
│     ├─ design-system/ 공통 UI (수정 금지)
│     └─ shared/        API 호출·파일·입력 칸·바텀시트·오른쪽 카드(panel)·선택 묶음(toggle)·요약 카드(board)·휴대폰 목록(mobile)
├─ server/              Node 24 TypeScript API (외부 의존성 없음)
│  ├─ src/              main·http(라우터)·store(저장 인터페이스)·sqlite·storage-backup·storage-maintenance·db·domain·dates
│  │                    routes-companies·pipelines·activities·weekly·quotes·targets·admin·auth, news·news-article, weekly-report(주간 보고 해석·생성)
│  ├─ seed/             초기 주간 보고 원문
│  └─ tests/            파서 단위 테스트·실제 서버 API 테스트
├─ data/                crm.sqlite·전체 DB 백업·이관 전 JSON 원문 (Git 제외)
├─ docs/기획서/         CRM 기획서
└─ scripts/             실행·종료 스크립트
```

업체 점검의 기본 탭은 안건 점검임. 점검 대상을 따로 추가하는 업체·안건 선택 박스 없이 모든 진행 중 안건을 한 행에 하나씩 보여줌. 안건 점검 안에서 업체별·일자별 탭을 전환함. 업체별은 같은 업체·사업의 업체명·사업·단계 셀을 묶고, 일자별은 다음 할 일의 기한(화면의 종료일)을 기준으로 같은 날짜의 종료일 셀을 묶음. 일자별 기본 정렬은 빠른 종료일순이며 날짜가 없는 안건은 마지막에 '-'로 표시함. 선택한 보기는 URL의 `checkView=company|date`로 유지함. 툴바의 등록·수정·삭제로 안건을 관리함. 수정·삭제는 표의 행 체크박스로 정확히 한 건을 선택해 적용함. 메뉴 주소 `/crm/weekly`와 기본 탭 값 `today`는 유지함. 주간 보고는 주간 점검 마크를 표시한 안건을 대상으로 함.

등록 팝업에 새 안건 등록·기존 안건 불러오기 두 방식을 제공함. 새 안건은 업체를 선택해 등록하며, 기존 안건은 진행 중 안건을 찾아 해당 표 페이지로 이동한 뒤 한 건만 체크·강조함. 불러오기는 새 레코드를 만들거나 기존 값을 수정하지 않으며 이미 표시된 안건을 중복 추가하지 않음. 정렬 헤더의 위·아래 버튼도 관리자 표와 같이 각각 분리해 제공함.

주간 점검 마크는 안건 점검에서 한 행을 선택한 뒤 툴바의 주간 점검 표시·해제 버튼으로 제어함. 표와 파이프라인 안건 목록에 같은 마크를 표시하며 표시한 안건이 주간 보고 대상임. 2026-10-26 기존 마크 22건을 전부 해제했으며 안건 내용·점검 기록·보고서는 보존함.

## 영업 타겟팅 업체

영업 관리 › 영업 타겟팅 업체에서 법인별 후보와 브랜드·샵별 원문 연락처·물류 정보를 확인함. 같은 법인을 한 행으로 합치고 브랜드를 목록에 등록함. 실제 컨택 후 **관리 업체로 이관**에서 컨택일·내용을 적고 새 업체 등록 또는 기존 관리 업체 연결을 고름. 이관 전 후보는 관리 업체·파이프라인 집계에 넣지 않음. 이관 완료 자료는 이력으로 남음.

2026-10-29 Qoo10 두 엑셀의 본 목록 200행과 추가 후보 31행을 같은 샵 기준 186개로 합치고, 법인 표기 기준으로 166곳(주요 142곳·추가 후보 24곳)으로 묶음. 브랜드를 법인에 등록하고 186개 샵과 두 원문 파일명·시트·행·값을 모두 보존함. 원문 파일과 연락처 자료는 Git에 넣지 않음.

다시 가져올 때는 아래 순서로 실행함. 준비 스크립트는 Python 표준 라이브러리만 쓰며 엑셀을 수정하지 않음. 두 파일의 순서는 원문 브랜드 표기를 유지할 기본 파일, 연락처·물류 최신값을 우선할 파일 순임. 같은 법인·원문을 재실행하면 기존 타겟을 건너뛰어 담당자·컨택 이력을 유지함.

```powershell
python -X utf8 scripts/prepare-qoo10-prospects.py "첫 번째.xlsx" "두 번째.xlsx" -o .local/imports/qoo10-prospects.json
pwsh -File scripts/stop-crm.ps1
node server/src/import-prospects.ts .local/imports/qoo10-prospects.json
pwsh -File scripts/start-crm.ps1 -Background -Tailscale
```

타겟은 SQLite의 `prospects` 테이블에 저장하고 업무 JSON 내보내기·변경 전 백업에 포함함. 관리 업체 이관은 타겟과 업체를 함께 커밋함. 예전 중간 실패 자료도 업체의 출처 ID로 같은 관리 업체에 다시 연결함.

## 자료 저장

- 현재 원본은 `data/crm.sqlite`임. `companies`·`prospects`·`cases`·`activities`·`weekly_reports`·`quotes`·`targets`·`company_news` 테이블에서 레코드 하나를 SQL 행 하나로 저장함. 중첩 배열 등 업무 필드는 행의 JSON 본문에 보존함. 설정·계정은 `documents`, ID 순번·버전은 `store_state`에 저장함. WMS·관리자 DB와 공유하지 않으며 `data/` 전체가 Git 제외 대상임.
- 최초 연결 때 기존 JSON 전체를 검증한 뒤 한 트랜잭션으로 이관함. ID·다음 ID 번호·수정 시각·계정 해시·삭제 기사 제외 목록을 보존함. 원문과 SHA-256 목록은 `data/legacy-json/<시각>/`에 보관함. 이관 후 루트에 남은 JSON은 읽거나 갱신하지 않으므로 직접 편집하지 않음. 손상된 JSON·DB는 오류로 중단하며 빈 자료로 대체하지 않음.
- 영업 관리 > 업체 뉴스는 `company_news`에 업체별로 저장함. 표 툴바의 뉴스 수집에서 조회기간(기본 최근 30일, 최대 1년)을 정할 때만 종료 업체를 뺀 화주·플랫폼을 NAVER API HUB 뉴스 검색(관련도순)으로 찾음. 파트너·내부 과제는 수집하지 않음. 기사는 지우기 전까지 쌓으며, 업체와 관계없이 제목이 60% 이상 같은 기사는 최신 1건만 남기고 업체마다 달별 최신 5건만 남김. 업체와 관계없는 기사는 화면에서 지울 수 있으며 지운 기사는 업체별 제외 목록에 남겨 다시 수집해도 넣지 않음. 뉴스는 업무 JSON 내보내기에 넣지 않으며 전체 DB 백업에 포함함.
- 네이버 API 키는 Git 제외 파일 `.local/naver-news.env`에 `CRM_NAVER_API_KEY_ID`·`CRM_NAVER_API_KEY`로 둠(같은 이름의 환경 변수가 있으면 그 값이 앞섬). 수집할 때마다 읽으므로 키를 재발급하면 파일만 바꾸면 됨. 키는 네이버 클라우드 플랫폼 콘솔 > NAVER API HUB > Application의 인증 정보에서 확인함.
- `settings` 문서에는 내부 담당자만 저장함. 업무 입력의 분류·사업·서비스 등은 `GET /api/settings`의 읽기 전용 `options`로 제공함. 서비스 선택값에는 기존 업체·사업에서 사용한 값도 포함함. 코드 편집 화면과 `PUT /api/settings`는 제공하지 않음.
- WAL·FULL 동기화와 짧은 쓰기 트랜잭션을 사용함. 요청의 `updatedAt`과 저장소 버전을 검사해 먼저 저장된 변경을 409로 보호함. 계정·담당자, 타겟·관리 업체, 주간 보고 가져오기의 관련 변경을 함께 커밋함. 운영 서버는 하나만 띄움.
- 변경 전 자료는 DB 내부 `change_backups`에 종류별 최근 50개를 보관함. 기존 JSON 백업 파일은 삭제하지 않으며 새 백업 목록에는 포함하지 않음.
- 전체 DB는 서버 시작 시와 실행 중 24시간마다 `data/backups/sqlite/`에 일관된 사본을 만들고 최근 30개를 유지함. 관리자용 설정 > 백업에서 **전체 DB 백업** 또는 **업무 JSON 내보내기**를 선택함. 계정이 들어 있는 DB 백업은 별도 안전한 위치에도 보관함.

### 이관·백업·복구

명령은 저장소 루트에서 실행함. 배포 릴리스를 실행 중이면 아래 `server/src/` 대신 `.local/releases/<현재 릴리스>/server/src/`를 사용함. `CRM_DATA_DIR`로 자료 폴더를 명시할 수 있음. 원본 JSON과의 비교는 최초 이관 직후에만 사용함.

```powershell
pwsh -File scripts/stop-crm.ps1
node server/src/storage-maintenance.ts migrate --compare-json
pwsh -File scripts/start-crm.ps1 -Background -Tailscale

node server/src/storage-maintenance.ts verify             # 무결성·건수 확인
node server/src/storage-maintenance.ts backup             # 실행 중에도 전체 DB 백업 가능

pwsh -File scripts/stop-crm.ps1
node server/src/storage-maintenance.ts restore "C:/백업/crm.sqlite"
pwsh -File scripts/start-crm.ps1 -Background -Tailscale
```

복구는 백업의 형식·무결성을 확인하고 현재 DB를 `data/backups/pre-restore/<시각>/`에 보관한 뒤 교체함. 실행 중인 DB 파일 하나를 탐색기로 복사하면 WAL의 최신 변경이 빠질 수 있으므로 전체 백업 명령으로 만든 사본을 사용함. DB 파일을 네트워크 공유 드라이브에 두지 않음. 서버 중지 후 `export-json <새 폴더>` 명령으로 계정·뉴스까지 포함한 기존 형식의 JSON을 만들 수 있으며, 이는 이전 JSON 버전으로 되돌릴 때만 사용함.

## 검증

```powershell
cd server;   npm test; npx tsc --noEmit     # 주차·파서·생성 + 실제 서버 저장·409·백업·가져오기
cd frontend; npm run build                  # 구조·UI·글자·토큰 검사 + 타입 + 번들
cd frontend; npm test                       # 로그인·계정과 기존 업무 화면
```

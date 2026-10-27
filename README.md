# Logibato CRM

영업 업체의 안건·이슈를 주 단위로 점검하고 업체 정보·영업 자료를 관리하는 내부 시스템임. 기획은 [CRM 기획서](docs/기획서/CRM-기획서.md)를 따름.

## 실행

Node.js 24와 PowerShell 7이 필요함. Docker·DB·인증 서버는 필요하지 않음.

- Windows: [실행.bat](실행.bat)을 더블클릭하면 서버를 백그라운드로 띄우고 브라우저를 엶. [종료.bat](종료.bat)은 이 작업공간의 CRM 서버만 종료함.
- 처음 실행하면 `frontend`·`server` 의존성을 설치하고, `data/`가 없으면 2026-10-26 영업 주간 보고(W43·W44) 기준 18개 업체·안건·점검 기록 26건을 만듦.

```powershell
pwsh -File scripts/start-crm.ps1                        # 현재 창에서 실행 (Ctrl+C 종료)
pwsh -File scripts/start-crm.ps1 -Background -OpenBrowser
pwsh -File scripts/stop-crm.ps1
node server/src/seed.ts --force                         # 초기 자료로 덮어씀 (기존 자료 삭제 주의)
```

| 구분 | 주소 | 비고 |
| --- | --- | --- |
| 화면 | http://127.0.0.1:5177 | Vite 개발 서버. `/api`를 API 서버로 넘김 |
| API | http://127.0.0.1:5187 | `frontend/dist`가 있으면 같은 포트에서 빌드된 화면도 제공함 |

로그는 `.local/api.log`·`.local/web.log`에 있음.

## 구조

페이지가 있는 CRM 전체 목록(파이프라인·안건 점검·업체 정보·자료실)의 기본 조회는 페이지당 200건임. 페이지당 행 수 선택으로 조정할 수 있음.

파이프라인 진행 상황은 각 사업·서비스에 연결된 안건의 시작일(`startedAt`)이 가장 최근인 내용을 표시함. 같은 시작일이면 수정일로 비교함. 연결 안건이 없는 줄에는 업체 전체 진행 상황을 대신 표시하지 않음.

파이프라인 한 줄은 업체 × 사업임. 기본 페이지당 200건을 표시하며 단계·확률·담당자·서비스·물량은 사업마다 따로 저장함. 같은 업체의 다른 사업 행을 수정해도 그 사업의 값은 유지함. 안건도 사업에 연결하며 안건 점검은 업체·사업으로 묶음. 일자별 탭은 안건 기한의 시작일·종료일 범위와 사업·담당자로 조회함. 사업이 불명확한 기존 안건은 임의 배정하지 않고 `-`로 표시함.

```text
Logibato-crm/
├─ frontend/            React 19 + TypeScript + Vite. 관리자 공통 UI(design-system) 복사본 사용
│  └─ src/
│     ├─ app/           라우터·AppShell·헤더 탭 (/crm/pipeline·weekly·documents·companies·settings)
│     ├─ pages/crm/     파이프라인·업체 정보(목록·상세 분할)·업체 점검·자료실·설정
│     ├─ features/      companies·cases·activities·weekly·documents·settings 입력 팝업·편집
│     ├─ entities/crm/  자료 형태·표시 문구·조회 훅·목록 정렬
│     ├─ design-system/ 공통 UI (수정 금지)
│     └─ shared/        API 호출·파일 내려받기·여러 줄 입력
├─ server/              Node 24 TypeScript API (외부 의존성 없음)
│  ├─ src/              main·http(라우터)·store(JSON 저장)·domain(파생 값)·report(주간 보고)·routes-*
│  ├─ seed/             초기 주간 보고 원문
│  └─ tests/            파서 단위 테스트·실제 서버 API 테스트
├─ data/                JSON DB·업로드 파일·백업 (Git 제외)
├─ docs/기획서/         CRM 기획서
└─ scripts/             실행·종료 스크립트
```

업체 점검의 기본 탭은 안건 점검임. 점검 대상을 따로 추가하는 업체·안건 선택 박스 없이 모든 진행 중 안건을 한 행에 하나씩 보여줌. 안건 점검 안에서 업체별·일자별 탭을 전환함. 업체별은 같은 업체·사업의 업체명·사업·단계 셀을 묶고, 일자별은 다음 할 일의 기한(화면의 종료일)을 기준으로 같은 날짜의 종료일 셀을 묶음. 일자별 기본 정렬은 빠른 종료일순이며 날짜가 없는 안건은 마지막에 '-'로 표시함. 선택한 보기는 URL의 `checkView=company|date`로 유지함. 툴바의 등록·수정·삭제로 안건을 관리함. 수정·삭제는 표의 행 체크박스로 정확히 한 건을 선택해 적용함. 메뉴 주소 `/crm/weekly`와 기본 탭 값 `today`는 유지함. 주간 보고는 주간 점검 마크를 표시한 안건을 대상으로 함.

등록 팝업에 새 안건 등록·기존 안건 불러오기 두 방식을 제공함. 새 안건은 업체를 선택해 등록하며, 기존 안건은 진행 중 안건을 찾아 해당 표 페이지로 이동한 뒤 한 건만 체크·강조함. 불러오기는 새 레코드를 만들거나 기존 값을 수정하지 않으며 이미 표시된 안건을 중복 추가하지 않음. 정렬 헤더의 위·아래 버튼도 관리자 표와 같이 각각 분리해 제공함.

주간 점검 마크는 안건 점검에서 한 행을 선택한 뒤 툴바의 주간 점검 표시·해제 버튼으로 제어함. 표와 파이프라인 안건 목록에 같은 마크를 표시하며 표시한 안건이 주간 보고 대상임. 2026-10-26 기존 마크 22건을 전부 해제했으며 안건 내용·점검 기록·보고서는 보존함.

## 자료 저장

- `data/{companies,cases,activities,documents,weekly-reports}.json`과 `data/settings.json`임. 파일 하나가 컬렉션 하나임.
- 저장은 임시 파일에 쓴 뒤 교체하며, 바로 전 파일을 `data/backups/<컬렉션>/`에 남기고 최근 50개를 유지함. 복원은 백업 파일을 `data/`로 복사함.
- 업로드 파일은 `data/files/<자료 ID>/`에 있음. 설정 > 백업에서 전체 JSON을 내려받을 수 있음.
- 서버 프로세스 하나가 쓰기를 직렬화함. 서버를 두 개 이상 띄워 같은 `data/`를 쓰지 않음.

## 검증

```powershell
cd server;   npm test; npx tsc --noEmit     # 주차·파서·생성 + 실제 서버 저장·409·백업·가져오기
cd frontend; npm run build                  # 구조·UI·글자·토큰 검사 + 타입 + 번들
```

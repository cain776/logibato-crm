# CRM 작업 지침

- 기획 원문은 [docs/기획서/CRM-기획서.md](docs/기획서/CRM-기획서.md)임. 실행·구조는 [README.md](README.md)를 따름.
- 프런트는 `frontend/`, API 서버는 `server/`, 자료는 `data/`(Git 제외)임. WMS·관리자 저장소와 DB·인증을 공유하지 않음.
- Cloudflare 실행의 저장 원본은 D1임. 보존한 Node 실행의 저장 원본은 `data/crm.sqlite`임. 두 DB를 자동 동기화하지 않음. 루트의 기존 JSON은 이관 전 원문이므로 수정하지 않음. Cloudflare 운영은 `docs/Cloudflare-전환.md`를 따름.
- `frontend/src/design-system/`은 관리자(`../Logibato-admin/frontend/src/design-system`)에서 복사한 공통 UI임. CRM에서 직접 수정하지 않음. 공통 부품 변경은 WMS 원문에서 수행한 뒤 다시 복사함. 예외로 휴대폰 셸 파일 일부에 CRM 전용 변경이 있으며, 복사 후 [docs/공통UI-CRM-변경.md](docs/공통UI-CRM-변경.md)대로 다시 적용함.
- WMS의 App → Pages → Features → Entities → Shared 계층, 파일당 600줄 내외, 디자인 토큰 규칙을 따름. `npm run build`가 구조·UI·글자·토큰 검사를 함께 실행함.
- 서버는 의존성 없는 Node 24 TypeScript(타입 제거 실행)임. enum·namespace·생성자 매개변수 속성처럼 지울 수 없는 문법은 쓰지 않음.
- 조회 실패를 빈 목록·0건으로 바꾸지 않음. 수정 요청은 `updatedAt`을 보내 다른 사람의 먼저 변경을 409로 막음.
- 테스트·빌드는 한 번에 하나만 실행함. 문서는 음슴체로 작성함.

## Cloudflare 전환 작업

- 이 작업 폴더는 Cloudflare 무료 플랜 검증용 브랜치임. 운영 폴더는 `C:\workspace\Logibato-crm`이며 해당 폴더의 자료·프로세스·배포 포인터를 변경하지 않음.
- 이 폴더의 `data/crm.sqlite`는 준비 시점의 독립 복사본임. 운영 DB와 연결 경로·하드 링크로 공유하지 않음. 개발 자료·계정·Cloudflare 자격 증명은 Git에 넣지 않음.
- Access 로그인·D1 저장·뉴스 분할을 검증하며 승인된 자료를 시험용 D1에 이관함. 기존 Node 운영본의 종료·정식 전환·main 병합은 별도 작업임.
- 서버 공통 업무 코드는 `#crm-store`·`#crm-news-config`·`#crm-public-host` 어댑터를 사용함. Worker 번들에 SQLite·비밀번호 해시·로컬 파일 접근을 포함하지 않음. `cloudflare/`도 지울 수 있는 TypeScript 문법만 사용함.
- 현재 복사된 실행·종료 스크립트는 Node 운영 방식임. Cloudflare 검증은 운영과 다른 포트에서 수행함.

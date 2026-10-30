# CRM 작업 지침

- 기획 원문은 [docs/기획서/CRM-기획서.md](docs/기획서/CRM-기획서.md)임. 실행·구조는 [README.md](README.md)를 따름.
- 프런트는 `frontend/`, API 서버는 `server/`, 자료는 `data/`(Git 제외)임. WMS·관리자 저장소와 DB·인증을 공유하지 않음.
- 저장 원본은 `data/crm.sqlite`임. 루트의 기존 JSON은 이관 전 원문이므로 수정하지 않음. 이관·검증·전체 백업·복구는 `server/src/storage-maintenance.ts`와 README를 따름.
- `frontend/src/design-system/`은 관리자(`../Logibato-admin/frontend/src/design-system`)에서 복사한 공통 UI임. CRM에서 직접 수정하지 않음. 공통 부품 변경은 WMS 원문에서 수행한 뒤 다시 복사함. 예외로 휴대폰 셸 파일 일부에 CRM 전용 변경이 있으며, 복사 후 [docs/공통UI-CRM-변경.md](docs/공통UI-CRM-변경.md)대로 다시 적용함.
- WMS의 App → Pages → Features → Entities → Shared 계층, 파일당 600줄 내외, 디자인 토큰 규칙을 따름. `npm run build`가 구조·UI·글자·토큰 검사를 함께 실행함.
- 서버는 의존성 없는 Node 24 TypeScript(타입 제거 실행)임. enum·namespace·생성자 매개변수 속성처럼 지울 수 없는 문법은 쓰지 않음.
- 조회 실패를 빈 목록·0건으로 바꾸지 않음. 수정 요청은 `updatedAt`을 보내 다른 사람의 먼저 변경을 409로 막음.
- 테스트·빌드는 한 번에 하나만 실행함. 문서는 음슴체로 작성함.

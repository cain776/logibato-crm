# 관리자 공통 UI 안내

이 폴더의 UI·토큰·스타일은 기존 WMS 디자인 시스템을 동기화한 복사본임. 공통 구현·상태 규칙은 [WMS 디자인 시스템 원문](../../../../Logibato/frontend/src/design-system/README.md)을 따름. 관리자 전용 사용 범위와 검사는 [관리자 프런트 안내](../../README.md)에 둠.

## 공통 원문과 기준 화면

- 공통 부품·변형·토큰의 설명은 [WMS README](../../../../Logibato/frontend/src/design-system/README.md), 작업 규칙은 [WMS 디자인 시스템 지침](../../../../Logibato/frontend/src/design-system/AGENTS.md)을 참조함.
- CSS 소유권·필수 작업 순서는 [WMS 프런트 지침](../../../../Logibato/frontend/AGENTS.md), 계층·최소 구현은 [WMS 구조 기준](../../../../Logibato/docs/frontend/STRUCTURE.md)을 따름. 관리자 적용 범위는 이 저장소의 [프런트 지침](../../AGENTS.md)을 함께 확인함.
- 기준 화면은 WMS의 [컴포넌트 기준](http://127.0.0.1:5173/design-system)과 [업무 조합 예제](http://127.0.0.1:5173/components)임. [기준 화면 소스](../../../../Logibato/frontend/src/design-system/catalog/DesignSystemPage.tsx)·[컴포넌트 안내](../../../../Logibato/docs/frontend/COMPONENTS.md)를 참조함. 관리자 서버 5175에는 이 두 경로를 등록하지 않았음.
- WMS의 검사기 회귀 명령과 CI·병합 기준은 [WMS 개발 안내](../../../../Logibato/docs/development/README.md#디자인-시스템-검사와-병합-기준)에서 확인함. WMS 검사 파일·실행 결과를 관리자 검사로 간주하지 않음.

## 사용과 동기화

공개 진입점은 `design-system/index.ts`임. 필요한 표 모델·지연 로딩 부품은 해당 파일을 직접 사용할 수 있음. 테마는 [main.tsx](../main.tsx)에서 한 번 불러옴. 업무 조회·인가·명령은 이 폴더에 넣지 않고 데이터와 콜백을 props로 전달함.

공통 UI 수정은 WMS 원문에서 수행한 뒤 [동기화 스크립트](../../../scripts/sync-wms-base.ps1)로 필요한 파일을 반영함. 공유 원문 변경은 해당 저장소의 작업 범위로 구분함. 이 README와 [AGENTS.md](AGENTS.md)는 관리자 소유 안내이므로 전체·선택 동기화에서 보호함. 다른 공통 원문에서 삭제된 파일과 의존성 변경은 별도로 검토함.

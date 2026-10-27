# 디자인 시스템 작업 지침

- 이 폴더는 WMS의 업무 독립적인 공통 UI를 동기화한 복사본임. [WMS 공통 지침](../../../../Logibato/frontend/src/design-system/AGENTS.md)·[WMS 상태 규칙](../../../../Logibato/frontend/src/design-system/README.md)과 [관리자 적용 안내](../../README.md)를 함께 따름. 이 AGENTS.md와 README.md는 관리자 소유 안내이며 동기화로 덮어쓰지 않음.
- App·Pages·Features·Entities·shared API·인증을 import하지 않음. 업무 데이터는 props로 받음.
- 신규 공통 부품·변형은 WMS 원문에서 구현한 뒤 필요한 파일을 관리자에 동기화함. 화면 CSS로 내부 외형·포커스를 덮어쓰거나 기존 shared/ui 경로에 복사본을 만들지 않음.
- 필요한 변형은 의미 있는 prop으로 제공함. 기존 디자인 토큰을 사용하고 [WMS 기준 화면](../../../../Logibato/frontend/src/design-system/catalog/DesignSystemPage.tsx)에 실제 사용 예를 추가함. 관리자에 기준 화면 라우트를 새로 만들지 않음.
- CSS 적용 순서와 public 자산 경로를 유지함. 모바일 구현·검증 보류는 상위 지침을 따름.
- 폴더 이동은 import·지연 로딩·검사 도구·문서 링크·로그인 테마 생성 경로를 함께 변경함.
- 검증 범위는 [관리자 루트 지침](../../../AGENTS.md)과 [WMS 변경 규모별 기준](../../../../Logibato/AGENTS.md#변경-규모별-검증)을 따름. 검사만 통과했다고 화면 동작 확인을 대체하지 않음.
- [WMS 프런트 필수 작업 순서](../../../../Logibato/frontend/AGENTS.md#디자인-시스템-필수-작업-순서)에 따라 공통 결함의 사용처·별도 구현을 함께 확인함. 팝업 최초 자동 포커스와 사용자의 키보드 포커스를 구분하며, 진한 테두리를 없애기 위해 모든 포커스 표시를 일괄 제거하지 않음.
- 부품의 상태·동작 원문은 [WMS README](../../../../Logibato/frontend/src/design-system/README.md#상태와-포커스-기준)에 유지함. 새 예외는 이유·적용 범위·검토 근거를 남기며 화면 CSS나 검사 제외로 우회하지 않음. 검사기의 미지원 항목을 구현된 강제 규칙으로 보고하지 않음. 기존 사용자 승인 범위의 작업에 반복 확인 절차를 추가하지 않음.
- CSS 수정은 [WMS CSS 소유권과 중복 방지](../../../../Logibato/frontend/AGENTS.md#css-소유권과-중복-방지)를 따름. 동일 역할의 선언은 소유 컴포넌트 원문에 모으며, 공통 팝업의 헤더·본문·하단 여백과 스크롤 설정을 사용처마다 복제하지 않음.

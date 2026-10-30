# 공통 UI의 CRM 전용 변경

`frontend/src/design-system/`은 WMS 원문을 복사한 공통 UI이지만, 아래 파일에는 CRM 휴대폰 화면을 위한 변경이 들어 있음. WMS 원문에는 아직 없는 변경이라, 공통 UI를 다시 복사(동기화)하면 되돌아감.

## 변경 파일과 내용

| 파일 | 변경 |
| --- | --- |
| `layout/AppShell.tsx` | `brandLabel`이 있으면 휴대폰 서랍에서도 로고 대신 글자("로지바토 CRM")를 보이고, 작은 서비스 표시(`serviceLabel`)는 숨김. 휴대폰 서랍 아래 사용자 메뉴에 `inline`을 넘김 |
| `layout/UserMenu.tsx` | `inline`이면 펼침 메뉴 없이 이름 · 내정보 · 로그아웃을 한 줄로 둠. 이름과 권한이 같으면 권한을 한 번만 보임 |
| `styles/shell-user-menu.css` | 한 줄 사용자 표시(`.lb-user-menu--inline`) 모양: 이름 말줄임, 내정보·로그아웃은 글자 링크 |
| `styles/shell-sidebar.css` | `.lb-brand-label` 글자 규칙을 데스크톱 전용 미디어 쿼리 밖으로 옮겨 휴대폰 서랍도 같은 크기(18px)를 씀 |
| `styles/responsive.css` | 휴대폰 헤더 제목 최대 폭 96px → 160px, 휴대폰 서랍 메뉴(`.lb-nav-heading`·`.lb-nav-link`) 글자를 본문 → 제목 토큰으로 키움, 서랍 줄 높이 36px·메뉴 사이 4px로 넓힘 |

휴대폰 제목 크기 16px은 공통 UI가 아니라 CRM의 `frontend/src/shared/form/layout.css`에서 `--lb-font-size-title` 토큰 값을 휴대폰에서만 바꿔 적용함. 동기화와 관계없이 유지됨.

변경 전체는 [공통UI-CRM-변경.patch](공통UI-CRM-변경.patch)에 있음.

## 동기화한 뒤 다시 적용하는 방법

1. WMS·관리자에서 공통 UI를 복사해 옴.
2. 저장소 루트에서 아래를 실행해 CRM 변경을 다시 얹음.

   ```sh
   git apply docs/공통UI-CRM-변경.patch
   ```

3. 충돌이 나면 위 표의 세 가지를 손으로 맞춘 뒤, `git diff -- frontend/src/design-system > docs/공통UI-CRM-변경.patch`로 patch를 갱신함.

## 없애는 방법

WMS 원문에 같은 변경을 넣고 다시 복사해 오면 이 문서와 patch는 지워도 됨. 관리자 앱은 `brandLabel="로지바토 admin"`을 넘기므로, 원문에 반영하면 관리자 휴대폰 서랍에도 그 글자가 보임.

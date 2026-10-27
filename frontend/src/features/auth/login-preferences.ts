const USERNAME_KEY = 'logibato-crm-login-username';

/** 로그인에 성공한 아이디만 기억하며 비밀번호는 웹 저장소에 남기지 않음. */
export function readRememberedUsername(): string {
  try {
    return localStorage.getItem(USERNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberUsername(username?: string) {
  try {
    if (username) localStorage.setItem(USERNAME_KEY, username);
    else localStorage.removeItem(USERNAME_KEY);
  } catch {
    // 브라우저 저장소 사용이 제한되어도 로그인은 계속함.
  }
}

type PasswordCredentialConstructor = new (options: {
  id: string;
  password: string;
  name: string;
}) => Credential;

/** 지원하는 브라우저의 비밀번호 관리자에 저장을 요청함. 최종 저장은 사용자가 결정함. */
export function offerPasswordSave(id: string, password: string, name: string) {
  const PasswordCredential = (
    window as Window & { PasswordCredential?: PasswordCredentialConstructor }
  ).PasswordCredential;
  if (!PasswordCredential || typeof navigator.credentials?.store !== 'function') return;
  try {
    const credential = new PasswordCredential({ id, password, name });
    void navigator.credentials.store(credential).catch(() => undefined);
  } catch {
    // 미지원 환경이나 저장 거절을 로그인 실패로 바꾸지 않음.
  }
}

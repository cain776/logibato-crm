/** Access 세션을 종료하되 기본 로그인 화면으로 넘기는 응답은 따라가지 않음. */
export async function logoutAccess() {
  const options: RequestInit = {
    credentials: 'same-origin',
    redirect: 'manual',
    cache: 'no-store',
  };
  const failure = () => new Error('로그아웃을 확인하지 못했습니다. 잠시 후 다시 시도해주세요.');
  let response: Response;
  try {
    response = await fetch('/cdn-cgi/access/logout', options);
  } catch {
    throw failure();
  }
  if (!response.ok && response.type !== 'opaqueredirect') throw failure();
  // 종료 요청만 성공한 것으로 간주하지 않고 보호 API의 인증 해제를 확인함.
  let session: Response;
  try {
    session = await fetch('/api/auth/session', options);
  } catch {
    throw failure();
  }
  if (session.status !== 401 && session.type !== 'opaqueredirect') throw failure();
}

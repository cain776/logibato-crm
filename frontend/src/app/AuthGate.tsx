import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, InlineMessage, LoadingPopup } from '../design-system';
import { SessionExpiredDialog } from '../features/auth/SessionExpiredDialog';
import { AccessExpiredDialog } from '../features/auth/AccessExpiredDialog';
import { LoginPage } from '../pages/auth/LoginPage';
import {
  api,
  ApiError,
  errorMessage,
  onUnauthorized,
  setSession,
  useSession,
  type Session,
  usesAccess,
} from '../shared/api/client';

/** 로그인 확인이 끝나기 전 업무 화면을 마운트하지 않음. 로그인이 끊기면(expired) 화면을 둔 채 다시 로그인 창을 띄움. */
export function AuthGate({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const session = useSession();
  const previousUserId = useRef(session?.user?.id);
  const revision = useRef(0);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const check = useCallback(async () => {
    const current = ++revision.current;
    setChecking(true);
    setError('');
    try {
      const next = await api<Session>('GET', '/auth/session');
      if (current === revision.current) setSession(next);
    } catch (failure) {
      if (current === revision.current) {
        if (usesAccess() && failure instanceof ApiError && failure.status === 401)
          setSession({ user: null, setupRequired: false, authMode: 'cloudflare-access' });
        else setError(errorMessage(failure));
      }
    } finally {
      if (current === revision.current) setChecking(false);
    }
  }, []);
  useEffect(() => {
    void check();
    return () => {
      revision.current += 1;
    };
  }, [check]);
  useEffect(
    () =>
      onUnauthorized(() => {
        void client.cancelQueries();
        client.clear();
      }),
    [client],
  );
  useLayoutEffect(() => {
    const userId = session?.user?.id;
    if (previousUserId.current && previousUserId.current !== userId) {
      void client.cancelQueries();
      client.clear();
    }
    previousUserId.current = userId;
  }, [client, session?.user?.id]);

  if (checking) return <LoadingPopup message="로그인 상태를 확인하고 있습니다." />;
  if (error)
    return (
      <main className="crm-auth-page">
        <div className="crm-auth-card">
          <InlineMessage>로그인 상태를 확인하지 못했습니다. {error}</InlineMessage>
          <Button onClick={() => (usesAccess() ? window.location.reload() : void check())}>
            다시 시도
          </Button>
        </div>
      </main>
    );
  if (!session?.user && usesAccess())
    return (
      <LoginPage
        session={{ ...session, user: null, setupRequired: false, authMode: 'cloudflare-access' }}
        onAuthenticated={setSession}
      />
    );
  if (!session?.user)
    return (
      <LoginPage
        session={session ?? { user: null, setupRequired: false }}
        onAuthenticated={(next) => {
          client.clear();
          setSession(next);
        }}
      />
    );
  // 로그인이 끊기면 업무 화면을 그대로 두고 다시 로그인 창을 띄움. 다른 계정으로 로그인하면 계정 키가 바뀌어 화면을 새로 시작함.
  return (
    <>
      <Fragment key={session.user.id}>{children}</Fragment>
      {session.expired &&
        (usesAccess() ? (
          <AccessExpiredDialog
            onAuthenticated={setSession}
            onGiveUp={() =>
              setSession({ user: null, setupRequired: false, authMode: 'cloudflare-access' })
            }
          />
        ) : (
          <SessionExpiredDialog
            user={session.user}
            onAuthenticated={(next) => {
              setSession(next);
              void client.invalidateQueries({ queryKey: ['crm'] });
            }}
            onGiveUp={() =>
              setSession({
                user: null,
                setupRequired: session.setupRequired,
                notice: '로그인이 끊겨 로그인 화면으로 돌아왔습니다.',
              })
            }
          />
        ))}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Button, InlineMessage, Modal } from '../../design-system';
import { api, errorMessage, type Session } from '../../shared/api/client';

/** 새 창에서 Access 로그인을 갱신해 원래 화면의 입력 내용을 유지함. */
export function AccessExpiredDialog({
  onAuthenticated,
  onGiveUp,
}: {
  onAuthenticated: (session: Session) => void;
  onGiveUp: () => void;
}) {
  const [error, setError] = useState('');
  const checkLogin = () => {
    setError('');
    void api<Session>('GET', '/auth/session')
      .then(onAuthenticated)
      .catch((failure) => setError(errorMessage(failure)));
  };
  useEffect(() => {
    const refreshed = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data !== 'crm-access-refreshed') return;
      void api<Session>('GET', '/auth/session')
        .then(onAuthenticated)
        .catch((failure) => setError(errorMessage(failure)));
    };
    window.addEventListener('message', refreshed);
    return () => window.removeEventListener('message', refreshed);
  }, [onAuthenticated]);
  const login = () => {
    const popup = window.open('/api/auth/reauth', 'crm-access-login', 'popup,width=600,height=720');
    if (!popup)
      setError('로그인 창을 열지 못했습니다. 이 사이트의 팝업을 허용한 뒤 다시 눌러주세요.');
  };
  return (
    <Modal
      title="다시 로그인"
      size="sm"
      onClose={onGiveUp}
      footer={
        <>
          <Button onClick={onGiveUp}>로그인 화면으로</Button>
          <Button variant="primary" onClick={login}>
            Cloudflare로 다시 로그인
          </Button>
        </>
      }
    >
      <p>
        로그인이 만료되었습니다. 새 창에서 같은 계정으로 로그인하면 입력 중인 내용을 이어서
        저장합니다.
      </p>
      <Button onClick={checkLogin}>로그인 완료 후 확인</Button>
      {error && <InlineMessage>{error}</InlineMessage>}
    </Modal>
  );
}

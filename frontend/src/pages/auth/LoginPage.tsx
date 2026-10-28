import { useState, type FormEvent } from 'react';
import { Button, Card, InfoTip, InlineMessage, TextInput } from '../../design-system';
import {
  offerPasswordSave,
  readRememberedUsername,
  rememberUsername,
} from '../../features/auth/login-preferences';
import { api, errorMessage, type Session } from '../../shared/api/client';
import './login.css';

export function LoginPage({
  session,
  onAuthenticated,
}: {
  session: Session;
  onAuthenticated: (session: Session) => void;
}) {
  const [username, setUsername] = useState(readRememberedUsername);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(Boolean(username));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const credentials = {
      username: String(fields.get('username') ?? '').trim(),
      password: String(fields.get('password') ?? ''),
    };
    setPending(true);
    setError('');
    try {
      const next = await api<Session>('POST', '/auth/login', credentials);
      if (!next.user) throw new Error('로그인 상태를 확인하지 못했습니다. 다시 시도해주세요.');
      rememberUsername(remember ? next.user.username : undefined);
      if (remember) offerPasswordSave(next.user.username, credentials.password, next.user.name);
      setPassword('');
      onAuthenticated(next);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="crm-auth-page">
      <div className="crm-auth-card">
        <div className="crm-auth-brand">
          <img src="/brand/logibato.png" alt="logibato" />
        </div>
        <Card aria-label="CRM 로그인">
          <div className="crm-card-body">
            <div className="crm-auth-heading">
              <h1>로지바토 CRM</h1>
              <p>계정으로 로그인해주세요.</p>
            </div>
            {session.setupRequired ? (
              <InlineMessage>
                관리자 계정이 준비되지 않았습니다. 관리자에게 문의해주세요.
              </InlineMessage>
            ) : (
              <form
                className="crm-auth-form"
                autoComplete="on"
                onSubmit={(event) => void submit(event)}
              >
                {session.notice && (
                  <p role="status" className="lb-help-text lb-help-text--plain">
                    {session.notice}
                  </p>
                )}
                <TextInput
                  label="아이디"
                  name="username"
                  showLabel
                  required
                  autoComplete="username"
                  value={username}
                  maxLength={50}
                  disabled={pending}
                  onChange={(event) => setUsername(event.target.value)}
                />
                <TextInput
                  label="비밀번호"
                  name="password"
                  type="password"
                  showLabel
                  required
                  autoComplete="current-password"
                  value={password}
                  maxLength={256}
                  disabled={pending}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {/* 저장 안내는 체크 옆 인포마크에 넣음. 인포마크는 label 밖에 두어 눌러도 체크가 바뀌지 않게 함. */}
                <div className="crm-auth-remember-row">
                  <label className="crm-auth-remember">
                    <input
                      type="checkbox"
                      checked={remember}
                      disabled={pending}
                      onChange={(event) => {
                        setRemember(event.target.checked);
                        if (!event.target.checked) rememberUsername();
                      }}
                    />
                    아이디·비밀번호 저장
                  </label>
                  <InfoTip
                    label="아이디·비밀번호 저장"
                    content="비밀번호 저장은 브라우저 설정에 따라 동작합니다."
                  />
                </div>
                {error && <InlineMessage>{error}</InlineMessage>}
                <Button type="submit" variant="primary" disabled={pending}>
                  {pending ? '로그인 중' : '로그인'}
                </Button>
              </form>
            )}
            <p className="lb-help-text lb-help-text--plain">
              계정 발급과 비밀번호 초기화는 관리자에게 요청해주세요.
            </p>
          </div>
        </Card>
      </div>
    </main>
  );
}

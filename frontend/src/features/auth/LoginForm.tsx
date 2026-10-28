import { useState, type FormEvent } from 'react';
import { Button, InfoTip, InlineMessage, TextInput } from '../../design-system';
import { api, errorMessage, type Session } from '../../shared/api/client';
import { offerPasswordSave, readRememberedUsername, rememberUsername } from './login-preferences';
import './login-form.css';

/**
 * 아이디·비밀번호 로그인 입력임. 로그인 화면과, 로그인이 끊겼을 때 업무 화면 위에 뜨는 다시 로그인 창이 함께 씀.
 * initialUsername을 주면 그 아이디로 채움(다시 로그인).
 */
export function LoginForm({
  notice,
  initialUsername,
  onAuthenticated,
}: {
  notice?: string;
  initialUsername?: string;
  onAuthenticated: (session: Session) => void;
}) {
  const [username, setUsername] = useState(() => initialUsername ?? readRememberedUsername());
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => Boolean(readRememberedUsername()));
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
    <form className="crm-auth-form" autoComplete="on" onSubmit={(event) => void submit(event)}>
      {notice && (
        <p role="status" className="lb-help-text lb-help-text--plain">
          {notice}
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
  );
}

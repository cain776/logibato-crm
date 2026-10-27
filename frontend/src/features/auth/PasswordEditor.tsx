import { useState, type FormEvent } from 'react';
import { Button, Card, CardHeader, InlineMessage, TextInput } from '../../design-system';
import { api, errorMessage, getSession, setSession, useSession } from '../../shared/api/client';
import { useMobile } from '../../shared/lib/media';
import './auth.css';

export function PasswordEditor({ onNotice }: { onNotice: (message: string) => void }) {
  const session = useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  // 휴대폰은 공통 입력칸이 항목명을 숨기므로 칸 안에 회색 안내 문구로 보여줌.
  const mobile = useMobile();
  const hint = (text: string) => (mobile ? text : undefined);
  const user = session?.user;
  if (!user) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !user) return;
    if (password !== confirm) return setError('새 비밀번호가 일치하지 않습니다.');
    const passwordLength = [...password].length;
    if (passwordLength < 4 || passwordLength > 128)
      return setError('새 비밀번호는 4~128자로 입력해주세요.');
    setPending(true);
    setError('');
    const requestUserId = user.id;
    const requestCsrfToken = session?.csrfToken;
    try {
      await api('PUT', '/auth/password', { currentPassword, password, updatedAt: user.updatedAt });
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
      const current = getSession();
      if (
        current?.user &&
        (current.user.id !== requestUserId || current.csrfToken !== requestCsrfToken)
      )
        return;
      const notice = '비밀번호를 변경했습니다. 다시 로그인해주세요.';
      onNotice(notice);
      setSession({ user: null, setupRequired: false, notice });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card aria-label="내 계정">
      <CardHeader title="내 계정" />
      <div className="crm-card-body">
        <dl className="crm-auth-identity">
          <div>
            <dt>이름</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>아이디</dt>
            <dd>{user.username}</dd>
          </div>
          <div>
            <dt>권한</dt>
            <dd>{user.role === 'admin' ? '관리자' : '사용자'}</dd>
          </div>
        </dl>
        <form className="crm-password-form" onSubmit={(event) => void submit(event)}>
          <TextInput
            label="현재 비밀번호"
            type="password"
            showLabel
            placeholder={hint('현재 비밀번호')}
            required
            autoComplete="current-password"
            maxLength={256}
            value={currentPassword}
            disabled={pending}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <TextInput
            label="새 비밀번호"
            type="password"
            showLabel
            placeholder={hint('새 비밀번호')}
            required
            autoComplete="new-password"
            maxLength={256}
            value={password}
            disabled={pending}
            onChange={(event) => setPassword(event.target.value)}
          />
          <TextInput
            label="새 비밀번호 확인"
            type="password"
            showLabel
            placeholder={hint('새 비밀번호 확인')}
            required
            autoComplete="new-password"
            maxLength={256}
            value={confirm}
            disabled={pending}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <p className="lb-help-text lb-help-text--plain">
            비밀번호는 4~128자로 입력해주세요. 변경 후 다시 로그인합니다.
          </p>
          {error && <InlineMessage>{error}</InlineMessage>}
          <div className="crm-inline-actions">
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? '변경 중' : '비밀번호 변경'}
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
}

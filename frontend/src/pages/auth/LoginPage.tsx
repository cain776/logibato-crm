import { Card, InlineMessage } from '../../design-system';
import { LoginForm } from '../../features/auth/LoginForm';
import { AccessLoginForm } from '../../features/auth/AccessLoginForm';
import type { Session } from '../../shared/api/client';
import './login.css';

export function LoginPage({
  session,
  onAuthenticated,
}: {
  session: Session;
  onAuthenticated: (session: Session) => void;
}) {
  const access = session.authMode === 'cloudflare-access';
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
              <p>
                {access ? '등록된 이메일 계정으로 로그인해주세요.' : '계정으로 로그인해주세요.'}
              </p>
            </div>
            {session.setupRequired ? (
              <InlineMessage>
                관리자 계정이 준비되지 않았습니다. 관리자에게 문의해주세요.
              </InlineMessage>
            ) : access ? (
              <AccessLoginForm notice={session.notice} />
            ) : (
              <LoginForm notice={session.notice} onAuthenticated={onAuthenticated} />
            )}
            <p className="lb-help-text lb-help-text--plain">
              {access
                ? '계정 등록과 로그인 이메일 변경은 관리자에게 요청해주세요.'
                : '계정 발급과 비밀번호 초기화는 관리자에게 요청해주세요.'}
            </p>
          </div>
        </Card>
      </div>
    </main>
  );
}

import { Button } from '../../design-system';
import './login-form.css';

/** 화면 이동으로 Access 본인 확인을 시작함. 인증 완료 후 같은 CRM으로 돌아옴. */
export function AccessLoginForm({ notice }: { notice?: string }) {
  return (
    <form className="crm-auth-form" action="/api/auth/entry" method="get">
      {notice && (
        <p role="status" className="lb-help-text lb-help-text--plain">
          {notice}
        </p>
      )}
      <p>로그인을 누르면 계정 확인 후 CRM으로 이동합니다.</p>
      <Button type="submit" variant="primary">
        로그인
      </Button>
    </form>
  );
}

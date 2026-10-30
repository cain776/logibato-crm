import { Card, CardHeader } from '../../design-system';
import { useSession } from '../../shared/api/client';
export function AccessProfile() {
  const user = useSession()?.user;
  return (
    <Card aria-label="내 계정">
      <CardHeader title="내 계정" />
      <div className="crm-card-body">
        <p>
          {user?.name} · {user?.email}
        </p>
        <p className="lb-help-text lb-help-text--plain">
          Cloudflare Access로 로그인하고 있습니다. 로그인 이메일과 CRM 권한 변경은 관리자에게
          요청해주세요.
        </p>
      </div>
    </Card>
  );
}

import { useState } from 'react';
import { Button, Card, CardHeader, InlineMessage, Toast } from '../../design-system';
import { useBackups } from '../../entities/crm/queries';
import { AccountsEditor } from '../../features/accounts/AccountsEditor';
import { PasswordEditor } from '../../features/auth/PasswordEditor';
import { errorMessage, useSession } from '../../shared/api/client';
import './settings.css';

const collectionLabels: Record<string, string> = {
  companies: '업체',
  prospects: '영업 타겟팅 업체',
  cases: '활동',
  activities: '진행 업데이트',
  'weekly-reports': '주간 보고',
  settings: '설정',
  'auth-accounts': '로그인 계정',
};

export function SettingsPage({ section }: { section: 'profile' | 'accounts' | 'backup' }) {
  const [notice, setNotice] = useState('');
  const activeSection = useSession()?.user?.role === 'admin' ? section : 'profile';
  return (
    <div className="crm-page">
      {activeSection === 'profile' ? (
        <PasswordEditor onNotice={setNotice} />
      ) : activeSection === 'accounts' ? (
        <AccountsEditor onNotice={setNotice} />
      ) : (
        <Backups />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}

/** 저장할 때마다 바로 전 파일을 컬렉션별로 50개까지 보관함. 복원은 2단계 범위임. */
function Backups() {
  const backups = useBackups();
  return (
    <Card aria-label="백업">
      <CardHeader title="백업">
        <Button variant="primary" onClick={() => window.open('/api/export', '_blank')}>
          업무 JSON 내보내기
        </Button>
      </CardHeader>
      <div className="crm-card-body">
        <p className="lb-help-text lb-help-text--plain">
          자료는 서버의 data 폴더에 JSON으로 저장됩니다. 저장할 때마다 직전 파일을 data/backups에
          남기며 컬렉션별로 최근 50개를 유지합니다. 복원은 해당 파일을 data 폴더로 복사해
          진행합니다. 내보내기에는 로그인 계정이 포함되지 않으므로 계정 파일은 별도로 백업해주세요.
        </p>
        {backups.isError && <InlineMessage>{errorMessage(backups.error)}</InlineMessage>}
        {backups.data && (
          <table className="lb-simple-table crm-backup-table">
            <thead>
              <tr>
                <th>자료</th>
                <th>보관 개수</th>
                <th>최근 백업 (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {backups.data.map((item) => (
                <tr key={item.collection}>
                  <td>{collectionLabels[item.collection] ?? item.collection}</td>
                  <td>{item.count}개</td>
                  <td>
                    {item.latest
                      ? `${item.latest.slice(0, 4)}-${item.latest.slice(4, 6)}-${item.latest.slice(6, 8)} ${item.latest.slice(9, 11)}:${item.latest.slice(11, 13)}`
                      : '-'}
                  </td>
                </tr>
              ))}
              {!backups.data.length && (
                <tr>
                  <td colSpan={3}>아직 백업이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  );
}

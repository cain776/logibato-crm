import { useState } from 'react';
import { Button, Card, CardHeader, InlineMessage, Toast } from '../../design-system';
import { useBackups } from '../../entities/crm/queries';
import { AccountsEditor } from '../../features/accounts/AccountsEditor';
import { PasswordEditor } from '../../features/auth/PasswordEditor';
import { AccessProfile } from '../../features/auth/AccessProfile';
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
  'company-news': '업체 뉴스',
  quotes: '견적·계약',
  targets: '분기 목표',
  sqlite: '전체 SQLite DB',
};

export function SettingsPage({ section }: { section: 'profile' | 'accounts' | 'backup' }) {
  const [notice, setNotice] = useState('');
  const activeSection = useSession()?.user?.role === 'admin' ? section : 'profile';
  const access = useSession()?.authMode === 'cloudflare-access';
  return (
    <div className="crm-page">
      {activeSection === 'profile' ? (
        access ? (
          <AccessProfile />
        ) : (
          <PasswordEditor onNotice={setNotice} />
        )
      ) : activeSection === 'accounts' ? (
        <AccountsEditor onNotice={setNotice} />
      ) : (
        <Backups />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}

/** 변경 전 자료는 DB 안에 50개, 전체 SQLite 사본은 서버에 30개까지 보관함. */
function Backups() {
  const backups = useBackups();
  const access = useSession()?.authMode === 'cloudflare-access';
  return (
    <Card aria-label="백업">
      <CardHeader title="백업">
        <Button onClick={() => window.open('/api/backup/database', '_blank')}>
          {access ? '전체 자료 백업' : '전체 DB 백업'}
        </Button>
        <Button variant="primary" onClick={() => window.open('/api/export', '_blank')}>
          업무 JSON 내보내기
        </Button>
      </CardHeader>
      <div className="crm-card-body">
        <p className="lb-help-text lb-help-text--plain">
          {access ? (
            <>
              자료는 Cloudflare D1에 저장됩니다. 변경 전 자료는 종류별 최근 50개를 보관합니다. 전체
              자료 백업에는 계정 연결·뉴스·삭제 기사 제외 목록이 포함됩니다. 다운로드한 백업은 별도
              안전한 위치에 보관해주세요. D1의 시점 복구는 무료 플랜에서 최근 7일까지 제공됩니다.
            </>
          ) : (
            <>
              자료와 로그인 계정은 서버의 data/crm.sqlite에 저장됩니다. 변경 전 자료는 종류별로 최근
              50개를 보관하고, 전체 DB는 서버 시작 시와 24시간마다 백업해 최근 30개를 유지합니다.
              전체 DB 백업에는 계정 정보도 포함되므로 안전한 곳에 보관해주세요. 업무 JSON
              내보내기에는 로그인 계정이 포함되지 않습니다. 복원은 서버를 중지한 뒤 README의 복구
              절차를 따릅니다.
            </>
          )}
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

import { useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  CardHeader,
  InlineMessage,
  Modal,
  Select,
  TextInput,
} from '../../design-system';
import { useAccounts, useAccountSave } from '../../entities/auth/queries';
import {
  api,
  ApiError,
  errorMessage,
  getSession,
  setSession,
  type AuthUser,
} from '../../shared/api/client';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import './accounts.css';

export function AccessAccountsEditor({ onNotice }: { onNotice: (message: string) => void }) {
  const accounts = useAccounts();
  const [editing, setEditing] = useState<AuthUser | null | undefined>();
  return (
    <Card aria-label="계정관리">
      <CardHeader title="계정관리">
        <Button variant="primary" disabled={!accounts.data} onClick={() => setEditing(null)}>
          계정 추가
        </Button>
      </CardHeader>
      <div className="crm-card-body">
        <p className="lb-help-text lb-help-text--plain">
          직원 이메일과 이름·권한·사용 여부를 관리합니다. 로그인하려면 Cloudflare Access에서도 해당
          이메일의 접속이 허용되어야 합니다.
        </p>
        {accounts.error && <InlineMessage>{errorMessage(accounts.error)}</InlineMessage>}
        {!accounts.data && !accounts.error && <p role="status">계정 정보를 불러오고 있습니다.</p>}
        <div className="crm-table-scroll">
          <table className="lb-simple-table crm-accounts-table">
            <thead>
              <tr>
                <th>이름</th>
                <th>로그인 이메일</th>
                <th>권한</th>
                <th>사용</th>
                <th>관리</th>
              </tr>
            </thead>
            <tbody>
              {accounts.data?.map((account) => (
                <tr key={account.id}>
                  <td>{account.name}</td>
                  <td>{account.email || '이메일 미연결'}</td>
                  <td>{account.role === 'admin' ? '관리자' : '사용자'}</td>
                  <td>{account.active ? '사용' : '사용 안 함'}</td>
                  <td>
                    <Button
                      size="sm"
                      onClick={() => setEditing(account)}
                      aria-label={`${account.name} 계정 수정`}
                    >
                      수정
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing !== undefined && (
        <AccessAccountDialog
          key={editing?.updatedAt ?? 'new'}
          account={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            onNotice('계정을 저장했습니다.');
          }}
        />
      )}
    </Card>
  );
}
function AccessAccountDialog({
  account,
  onClose,
  onSaved,
}: {
  account: AuthUser | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mobile = useMobile();
  const [draft, setDraft] = useState({
    username: account?.username ?? '',
    name: account?.name ?? '',
    email: account?.email ?? '',
    role: account?.role ?? 'member',
    active: account?.active ?? false,
  });
  const [error, setError] = useState('');
  const save = useAccountSave((input: object) =>
    api<AuthUser>(
      account ? 'PUT' : 'POST',
      account ? `/auth/accounts/${encodeURIComponent(account.id)}` : '/auth/accounts',
      input,
    ),
  );
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (save.isPending) return;
    setError('');
    try {
      const saved = await save.mutateAsync({
        ...draft,
        ...(account
          ? { updatedAt: account.updatedAt, settingsUpdatedAt: account.settingsUpdatedAt }
          : {}),
      });
      const current = getSession();
      if (current?.user?.id === saved.id) setSession({ ...current, user: saved });
      onSaved();
    } catch (failure) {
      setError(
        errorMessage(failure) +
          (failure instanceof ApiError && failure.status === 409
            ? ' 창을 닫고 최신 내용으로 다시 열어주세요.'
            : ''),
      );
    }
  }
  const form = (
    <form className="crm-account-form" onSubmit={(event) => void submit(event)}>
      <TextInput
        label="계정"
        showLabel
        required
        maxLength={50}
        value={draft.username}
        onChange={(event) => setDraft({ ...draft, username: event.target.value })}
      />
      <TextInput
        label="이름"
        showLabel
        required
        maxLength={50}
        value={draft.name}
        onChange={(event) => setDraft({ ...draft, name: event.target.value })}
      />
      <TextInput
        label="로그인 이메일"
        showLabel
        type="email"
        maxLength={254}
        value={draft.email}
        onChange={(event) => setDraft({ ...draft, email: event.target.value })}
      />
      <Select
        label="권한"
        showLabel
        value={draft.role}
        options={[
          { value: 'member', label: '사용자' },
          { value: 'admin', label: '관리자' },
        ]}
        onValueChange={(role) => setDraft({ ...draft, role: role as AuthUser['role'] })}
      />
      <label className="crm-account-active">
        <input
          type="checkbox"
          checked={draft.active}
          onChange={(event) => setDraft({ ...draft, active: event.target.checked })}
        />
        계정 사용
      </label>
      {error && <InlineMessage>{error}</InlineMessage>}
    </form>
  );
  const footer = (
    <>
      <Button disabled={save.isPending} onClick={onClose}>
        취소
      </Button>
      <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : '저장'}
      </Button>
    </>
  );
  return mobile ? (
    <BottomSheet title={account ? '계정 수정' : '계정 추가'} onClose={onClose} footer={footer}>
      {form}
    </BottomSheet>
  ) : (
    <Modal title={account ? '계정 수정' : '계정 추가'} size="sm" onClose={onClose} footer={footer}>
      {form}
    </Modal>
  );
}

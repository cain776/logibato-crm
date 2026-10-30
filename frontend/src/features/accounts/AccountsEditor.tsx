import { useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  CardHeader,
  InlineMessage,
  Modal,
  SegmentedControl,
  Select,
  StatusBadge,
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
import { AccessAccountsEditor } from './AccessAccountsEditor';

type AccountDraft = {
  username: string;
  password: string;
  name: string;
  role: AuthUser['role'];
  active: boolean;
};

const roleLabel = (account: AuthUser) => (account.role === 'admin' ? '관리자' : '사용자');
const useLabel = (account: AuthUser) =>
  account.passwordSet === false ? '비밀번호 미설정' : account.active ? '사용' : '사용 안 함';
const actionLabel = (account: AuthUser) =>
  account.passwordSet === false ? '비밀번호 설정' : '수정';
const actionName = (account: AuthUser) =>
  `${account.username} ${account.passwordSet === false ? '비밀번호 설정' : '계정 수정'}`;

/** 계정 목록임. 휴대폰에서는 표 대신 카드 줄로 보여주고 등록·수정은 바텀시트로 엶. */
export function AccountsEditor({ onNotice }: { onNotice: (message: string) => void }) {
  return getSession()?.authMode === 'cloudflare-access' ? (
    <AccessAccountsEditor onNotice={onNotice} />
  ) : (
    <PasswordAccountsEditor onNotice={onNotice} />
  );
}
function PasswordAccountsEditor({ onNotice }: { onNotice: (message: string) => void }) {
  const accounts = useAccounts();
  const mobile = useMobile();
  const [editing, setEditing] = useState<AuthUser | null | undefined>();
  const error = accounts.error;
  return (
    <Card aria-label="계정관리">
      <CardHeader title="계정관리">
        <Button variant="primary" disabled={!accounts.data} onClick={() => setEditing(null)}>
          계정 추가
        </Button>
      </CardHeader>
      <div className="crm-card-body">
        <p className="lb-help-text lb-help-text--plain">
          계정과 이름을 등록하고 비밀번호와 사용 여부를 관리합니다.
        </p>
        {error && (
          <InlineMessage>
            {errorMessage(error)}{' '}
            <Button
              variant="link"
              onClick={() => {
                void accounts.refetch();
              }}
            >
              다시 시도
            </Button>
          </InlineMessage>
        )}
        {!error && !accounts.data && <p role="status">계정 정보를 불러오고 있습니다.</p>}
        {accounts.data && !mobile && (
          <div className="crm-table-scroll">
            <table className="lb-simple-table crm-accounts-table">
              <thead>
                <tr>
                  <th>계정</th>
                  <th>이름</th>
                  <th>권한</th>
                  <th>사용</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {accounts.data.map((account) => (
                  <tr key={account.id}>
                    <td>{account.username}</td>
                    <td>{account.name}</td>
                    <td>{roleLabel(account)}</td>
                    <td>{useLabel(account)}</td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() => setEditing(account)}
                        aria-label={actionName(account)}
                      >
                        {actionLabel(account)}
                      </Button>
                    </td>
                  </tr>
                ))}
                {!accounts.data.length && (
                  <tr>
                    <td colSpan={5} className="crm-empty-row">
                      등록된 계정이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {accounts.data && mobile && (
        <ul className="crm-accounts-m" aria-label="계정 목록">
          {accounts.data.map((account) => (
            <li key={account.id}>
              <div>
                <span className="crm-accounts-m-name">
                  <strong>{account.name}</strong>
                  <span>{account.username}</span>
                </span>
                <span className="crm-accounts-m-state">
                  {roleLabel(account)}
                  <StatusBadge
                    tone={
                      account.passwordSet === false
                        ? 'warning'
                        : account.active
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {useLabel(account)}
                  </StatusBadge>
                </span>
              </div>
              <Button onClick={() => setEditing(account)} aria-label={actionName(account)}>
                {actionLabel(account)}
              </Button>
            </li>
          ))}
          {!accounts.data.length && (
            <li>
              <p className="lb-help-text lb-help-text--plain">등록된 계정이 없습니다.</p>
            </li>
          )}
        </ul>
      )}
      {editing !== undefined && (
        <AccountDialog
          key={
            editing
              ? `${editing.id}:${editing.updatedAt}:${editing.settingsUpdatedAt ?? ''}`
              : 'new'
          }
          account={editing}
          mobile={mobile}
          latest={
            !accounts.isFetching && !accounts.isError
              ? accounts.data?.find((item) => item.id === editing?.id)
              : undefined
          }
          onReload={(latest) => setEditing(latest)}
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

/** 계정 추가·수정 팝업임. 휴대폰에서는 바텀시트와 2열 폼이며 사용 여부를 사용/사용 안 함 선택으로 둠. */
function AccountDialog({
  account,
  mobile,
  latest,
  onClose,
  onSaved,
  onReload,
}: {
  account: AuthUser | null;
  mobile: boolean;
  latest?: AuthUser;
  onClose: () => void;
  onSaved: () => void;
  onReload: (account: AuthUser) => void;
}) {
  const [draft, setDraft] = useState<AccountDraft>({
    username: account?.username ?? '',
    password: '',
    name: account?.name ?? '',
    role: account?.role ?? 'member',
    active: account?.active ?? false,
  });
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const save = useAccountSave((payload: object) =>
    api<AuthUser>(
      account ? 'PUT' : 'POST',
      account ? `/auth/accounts/${encodeURIComponent(account.id)}` : '/auth/accounts',
      payload,
    ),
  );
  const change = (patch: Partial<AccountDraft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  const hasPassword = !!account && account.passwordSet !== false;

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (save.isPending) return;
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,49}$/.test(draft.username.trim()))
      return setError(
        '계정은 영문·숫자로 시작하는 3~50자의 영문·숫자·마침표·밑줄·하이픈으로 입력해주세요.',
      );
    if (!draft.name.trim()) return setError('이름을 입력해주세요.');
    if (draft.name.trim().length > 50) return setError('이름은 50자 이하로 입력해주세요.');
    const passwordLength = [...draft.password].length;
    if (draft.password && (passwordLength < 4 || passwordLength > 128))
      return setError('비밀번호는 4~128자로 입력해주세요.');
    if (draft.password !== confirm) return setError('비밀번호가 일치하지 않습니다.');
    if (draft.active && !hasPassword && !draft.password)
      return setError('계정을 사용하려면 비밀번호를 설정해주세요.');
    setError('');
    setConflict(false);
    const requestSession = getSession();
    const requestUserId = requestSession?.user?.id;
    const requestCsrfToken = requestSession?.csrfToken;
    const editingSelf = !!account && account.id === requestUserId;
    try {
      await save.mutateAsync({
        username: draft.username.trim(),
        name: draft.name.trim(),
        role: draft.role,
        active: draft.active,
        ...(draft.password ? { password: draft.password } : {}),
        ...(account
          ? { updatedAt: account.updatedAt, settingsUpdatedAt: account.settingsUpdatedAt }
          : {}),
      });
      setDraft((previous) => ({ ...previous, password: '' }));
      setConfirm('');
      if (editingSelf) {
        const current = getSession();
        if (
          current?.user &&
          (current.user.id !== requestUserId || current.csrfToken !== requestCsrfToken)
        )
          return;
        setSession({
          user: null,
          setupRequired: false,
          notice: '계정을 변경했습니다. 다시 로그인해주세요.',
        });
      }
      onSaved();
    } catch (failure) {
      setConflict(failure instanceof ApiError && failure.status === 409 && !!account);
      setError(errorMessage(failure));
    }
  }

  const title =
    account?.passwordSet === false ? '비밀번호 설정' : account ? '계정 수정' : '계정 추가';
  const requestClose = () => {
    if (!save.isPending) onClose();
  };
  const footer = (
    <>
      <Button disabled={save.isPending} onClick={onClose}>
        취소
      </Button>
      <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : account ? '저장' : '생성'}
      </Button>
    </>
  );
  const wide = mobile ? 'is-wide' : undefined;
  const form = (
    <form
      className={mobile ? 'crm-account-form crm-account-form--grid' : 'crm-account-form'}
      onSubmit={(event) => void submit(event)}
    >
      <TextInput
        label="계정"
        showLabel
        required
        maxLength={50}
        autoComplete="off"
        value={draft.username}
        disabled={save.isPending}
        onChange={(event) => change({ username: event.target.value })}
      />
      <TextInput
        label="이름"
        showLabel
        required
        maxLength={50}
        autoComplete="off"
        value={draft.name}
        disabled={save.isPending}
        onChange={(event) => change({ name: event.target.value })}
      />
      <Select
        label="권한"
        showLabel
        value={draft.role}
        disabled={save.isPending}
        options={[
          { value: 'member', label: '사용자' },
          { value: 'admin', label: '관리자' },
        ]}
        onValueChange={(role) => change({ role: role as AuthUser['role'] })}
      />
      {mobile && (
        <SegmentedControl
          label="사용 여부"
          showLabel
          value={draft.active ? 'on' : 'off'}
          disabled={save.isPending}
          options={[
            { value: 'on', label: '사용' },
            { value: 'off', label: '사용 안 함' },
          ]}
          onValueChange={(value) => change({ active: value === 'on' })}
        />
      )}
      <TextInput
        label={account ? '새 비밀번호' : '비밀번호'}
        showLabel
        type="password"
        autoComplete="new-password"
        maxLength={256}
        value={draft.password}
        disabled={save.isPending}
        onChange={(event) => change({ password: event.target.value })}
      />
      <TextInput
        label="비밀번호 확인"
        showLabel
        type="password"
        autoComplete="new-password"
        maxLength={256}
        value={confirm}
        disabled={save.isPending}
        onChange={(event) => setConfirm(event.target.value)}
      />
      <p className={`lb-help-text lb-help-text--plain${wide ? ` ${wide}` : ''}`}>
        비밀번호는 4~128자입니다.{' '}
        {hasPassword ? '빈칸이면 기존 비밀번호를 유지합니다.' : '나중에 설정해도 됩니다.'}
      </p>
      {!mobile && (
        <label className="crm-account-active">
          <input
            type="checkbox"
            checked={draft.active}
            disabled={save.isPending}
            onChange={(event) => change({ active: event.target.checked })}
          />
          계정 사용
        </label>
      )}
      {!hasPassword && (
        <p className={`lb-help-text lb-help-text--plain${wide ? ` ${wide}` : ''}`}>
          비밀번호 설정 후 계정 사용을 선택하면 로그인할 수 있습니다.
        </p>
      )}
      {error && (
        <div className={wide}>
          <InlineMessage>{error}</InlineMessage>
        </div>
      )}
      {conflict && latest && (
        <div className={wide}>
          <Button onClick={() => onReload(latest)}>최신 정보 불러오기</Button>
        </div>
      )}
    </form>
  );
  return mobile ? (
    <BottomSheet title={title} footer={footer} onClose={requestClose}>
      {form}
    </BottomSheet>
  ) : (
    <Modal title={title} size="sm" onClose={requestClose} footer={footer}>
      {form}
    </Modal>
  );
}

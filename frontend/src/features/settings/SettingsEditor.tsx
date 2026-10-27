import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  CardHeader,
  InlineMessage,
  Select,
  TextInput,
} from '../../design-system';
import {
  codeGroupLabels,
  codeGroups,
  type CodeGroup,
  type Settings,
} from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import {
  api,
  errorMessage,
  setCurrentUserId,
  useCurrentUserId,
} from '../../shared/api/client';
import './settings.css';

/**
 * 코드·담당자 편집임. 설정 전체를 한 번에 저장하며 다른 사람이 먼저 바꾸면 409로 거절됨.
 * 사용 중인 값은 삭제하지 않고 사용 안 함으로 바꿈. 저장된 자료의 값은 그대로 유지됨.
 */
export function SettingsEditor({
  part,
  onNotice,
}: {
  part: 'codes' | 'users';
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const [draft, setDraft] = useState<Settings>();
  const [group, setGroup] = useState<CodeGroup>('category');
  const [error, setError] = useState('');
  const currentUser = useCurrentUserId();
  const save = useSave((value: Settings) => api<Settings>('PUT', '/settings', value));
  useEffect(() => {
    if (settings.data) setDraft(structuredClone(settings.data));
  }, [settings.data]);

  if (settings.isError)
    return (
      <InlineMessage>
        {errorMessage(settings.error)}{' '}
        <Button variant="link" onClick={() => void settings.refetch()}>
          다시 시도
        </Button>
      </InlineMessage>
    );
  if (!draft) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.data);

  async function submit() {
    if (!draft) return;
    try {
      await save.mutateAsync(draft);
      setError('');
      onNotice('설정을 저장했습니다.');
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const actions = (
    <div className="crm-inline-actions">
      {dirty && <span className="crm-muted">저장하지 않은 변경이 있습니다.</span>}
      <Button disabled={!dirty} onClick={() => setDraft(structuredClone(settings.data!))}>
        되돌리기
      </Button>
      <Button variant="primary" disabled={!dirty || save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : '저장'}
      </Button>
    </div>
  );

  if (part === 'users')
    return (
      <Card aria-label="내부 담당자">
        <CardHeader title="내부 담당자">{actions}</CardHeader>
        <div className="crm-card-body">
          <p className="lb-help-text lb-help-text--plain">
            작성자는 이 화면에서 선택하며 로그인과 연결되지 않습니다. 선택한 작성자는 이 브라우저에만
            저장됩니다.
          </p>
          <table className="lb-simple-table crm-settings-table">
            <thead>
              <tr>
                <th className="crm-col-id">ID</th>
                <th>이름</th>
                <th>이메일</th>
                <th className="crm-col-flag">사용</th>
                <th className="crm-col-flag">현재 작성자</th>
              </tr>
            </thead>
            <tbody>
              {draft.users.map((user, index) => (
                <tr key={user.id}>
                  <td>{user.id}</td>
                  <td>
                    <TextInput
                      label={`${user.id} 이름`}
                      value={user.name}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          users: draft.users.map((item, i) =>
                            i === index ? { ...item, name: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </td>
                  <td>
                    <TextInput
                      label={`${user.id} 이메일`}
                      value={user.email ?? ''}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          users: draft.users.map((item, i) =>
                            i === index ? { ...item, email: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </td>
                  <td className="crm-col-flag">
                    <input
                      type="checkbox"
                      aria-label={`${user.name} 사용`}
                      checked={user.active}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          users: draft.users.map((item, i) =>
                            i === index ? { ...item, active: event.target.checked } : item,
                          ),
                        })
                      }
                    />
                  </td>
                  <td className="crm-col-flag">
                    <input
                      type="radio"
                      name="crm-current-user"
                      aria-label={`${user.name} 작성자로 선택`}
                      disabled={!user.active}
                      checked={currentUser === user.id}
                      onChange={() => setCurrentUserId(user.id)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button
            variant="add"
            size="sm"
            onClick={() => {
              const next = Math.max(0, ...draft.users.map((user) => Number(user.id.replace(/\D/g, '')) || 0)) + 1;
              setDraft({
                ...draft,
                users: [...draft.users, { id: `US-${String(next).padStart(2, '0')}`, name: '', active: true }],
              });
            }}
          >
            추가
          </Button>
          {error && <InlineMessage>{error}</InlineMessage>}
        </div>
      </Card>
    );

  const items = draft.codes[group];
  const setItems = (next: typeof items) => setDraft({ ...draft, codes: { ...draft.codes, [group]: next } });
  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    setItems(next);
  };
  return (
    <Card aria-label="코드 관리">
      <CardHeader title="코드 관리">
        <div className="crm-inline-actions">
          <Select
            label="코드 그룹"
            width="standard"
            value={group}
            options={codeGroups.map((value) => ({ value, label: codeGroupLabels[value] }))}
            onValueChange={(value) => setGroup(value as CodeGroup)}
          />
          {actions}
        </div>
      </CardHeader>
      <div className="crm-card-body">
        <p className="lb-help-text lb-help-text--plain">
          단계·상태처럼 업무 규칙에 쓰이는 값은 고정이며, 여기서는 선택 목록만 관리합니다. 이름을 바꾸면
          이미 저장된 자료는 이전 이름을 유지합니다.
        </p>
        <table className="lb-simple-table crm-settings-table">
          <thead>
            <tr>
              <th className="crm-col-id">순서</th>
              <th>이름</th>
              <th className="crm-col-flag">사용</th>
              <th className="crm-col-move">이동</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={`${group}-${index}`}>
                <td>{index + 1}</td>
                <td>
                  <TextInput
                    label={`${index + 1}번 코드 이름`}
                    value={item.label}
                    onChange={(event) =>
                      setItems(items.map((entry, i) => (i === index ? { ...entry, label: event.target.value } : entry)))
                    }
                  />
                </td>
                <td className="crm-col-flag">
                  <input
                    type="checkbox"
                    aria-label={`${item.label} 사용`}
                    checked={item.active}
                    onChange={(event) =>
                      setItems(items.map((entry, i) => (i === index ? { ...entry, active: event.target.checked } : entry)))
                    }
                  />
                </td>
                <td className="crm-col-move">
                  <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => move(index, -1)}>
                    위로
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    아래로
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button variant="add" size="sm" onClick={() => setItems([...items, { label: '', active: true }])}>
          추가
        </Button>
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Card>
  );
}

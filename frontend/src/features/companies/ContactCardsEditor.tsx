import { Button, TextInput } from '../../design-system';
import type { Contact } from '../../entities/crm/model';
import './companies.css';

/**
 * 휴대폰용 상대 담당자 입력임. 표(ContactsEditor)는 좁은 폭에서 옆으로 밀어야 하므로 담당자 한 명을 카드 하나로 둠.
 * 항목(이름·직급·이메일·연락처·메신저·주 담당)과 추가·삭제 규칙은 표와 같음.
 */
export function ContactCardsEditor({
  contacts,
  onChange,
}: {
  contacts: Contact[];
  onChange: (contacts: Contact[]) => void;
}) {
  const update = (index: number, patch: Partial<Contact>) =>
    onChange(contacts.map((contact, i) => (i === index ? { ...contact, ...patch } : contact)));
  const field = (
    index: number,
    contact: Contact,
    key: Exclude<keyof Contact, 'primary'>,
    label: string,
    wide = false,
  ) => (
    <TextInput
      label={label}
      showLabel
      className={wide ? 'crm-form-wide' : ''}
      value={contact[key] ?? ''}
      onChange={(event) => update(index, { [key]: event.target.value })}
    />
  );
  return (
    <div className="crm-contact-cards">
      {contacts.map((contact, index) => (
        <div
          key={index}
          role="group"
          aria-label={`${index + 1}번 담당자`}
          className="crm-contact-card"
        >
          {field(index, contact, 'name', '이름')}
          {field(index, contact, 'title', '직급')}
          {field(index, contact, 'email', '이메일', true)}
          {field(index, contact, 'phone', '연락처')}
          {field(index, contact, 'messenger', '메신저')}
          <div className="crm-contact-card-foot">
            <label className="crm-contact-primary">
              <input
                type="checkbox"
                checked={!!contact.primary}
                onChange={(event) => update(index, { primary: event.target.checked })}
              />
              주 담당
            </label>
            <Button
              variant="danger"
              onClick={() => onChange(contacts.filter((_, i) => i !== index))}
            >
              삭제
            </Button>
          </div>
        </div>
      ))}
      {!contacts.length && (
        <p className="lb-help-text lb-help-text--plain">
          등록된 상대 담당자가 없습니다. 추가를 눌러 입력해주세요.
        </p>
      )}
      <Button variant="add" onClick={() => onChange([...contacts, { name: '' }])}>
        추가
      </Button>
    </div>
  );
}

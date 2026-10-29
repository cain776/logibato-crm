import { useState } from 'react';
import { Button, Icon, TextInput } from '../../design-system';
import './brand-editor.css';

/**
 * 업체가 가진 브랜드 목록 편집임(저장 값은 업체의 aliases). 이름을 적고 추가하며 칩의 ×로 지움.
 * 주간 보고 가져오기는 업체명과 함께 브랜드명으로도 업체를 찾음. 같은 이름(대소문자 무시)은 한 번만 둠.
 */
export function BrandEditor({
  brands,
  onChange,
  showLabel,
  className = '',
}: {
  brands: readonly string[];
  onChange: (brands: string[]) => void;
  showLabel: boolean;
  className?: string;
}) {
  const [value, setValue] = useState('');
  const name = value.trim();
  const exists = brands.some((brand) => brand.toLowerCase() === name.toLowerCase());

  function add() {
    if (!name) return;
    if (!exists) onChange([...brands, name]);
    setValue('');
  }

  return (
    <div className={`crm-brand-editor ${className}`.trim()}>
      <div className="crm-brand-add">
        <TextInput
          label="브랜드"
          showLabel={showLabel}
          placeholder="브랜드명을 입력하고 추가"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            add();
          }}
        />
        <Button disabled={!name || exists} onClick={add}>
          추가
        </Button>
      </div>
      {brands.length > 0 && (
        <ul className="crm-brand-list" aria-label="등록한 브랜드">
          {brands.map((brand) => (
            <li key={brand} className="crm-brand-chip">
              <span>{brand}</span>
              <button
                type="button"
                aria-label={`${brand} 삭제`}
                onClick={() => onChange(brands.filter((item) => item !== brand))}
              >
                <Icon name="close" size="sm" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

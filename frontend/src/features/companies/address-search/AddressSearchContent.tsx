import { useEffect, useRef, useState } from 'react';
import { Button, EmptyState } from '../../../design-system';
import { cssTokens } from '../../../design-system/styles/css-tokens';
import { loadPostcode, selectedAddress, type SelectedAddress } from './postcode';
import './address-search.css';

export function AddressSearchContent({
  onSelect,
  embedded = false,
}: {
  onSelect: (address: SelectedAddress) => void;
  embedded?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const complete = useRef(onSelect);
  complete.current = onSelect;
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('주소 검색을 불러오고 있습니다.');
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    const element = container.current!;
    setError('');
    setStatus('주소 검색을 불러오고 있습니다.');
    void loadPostcode()
      .then((Postcode) => {
        if (cancelled) return;
        new Postcode({
          width: '100%',
          height: '100%',
          minWidth: 0,
          theme: {
            // 외부 우편번호 위젯은 CSS 변수를 받지 못하므로 토큰 사본의 면·글자·주색·테두리 값을 넘김.
            bgColor: cssTokens['lb-color-bg'],
            searchBgColor: cssTokens['lb-color-bg-card-header'],
            contentBgColor: cssTokens['lb-color-bg'],
            pageBgColor: cssTokens['lb-color-bg'],
            textColor: cssTokens['lb-color-text'],
            queryTextColor: cssTokens['lb-color-primary'],
            postcodeTextColor: cssTokens['lb-color-primary'],
            emphTextColor: cssTokens['lb-color-primary'],
            outlineColor: cssTokens['lb-color-border'],
          },
          oncomplete: (data) => {
            if (!cancelled) complete.current(selectedAddress(data));
          },
        }).embed(element);
        setStatus('');
      })
      .catch((failure) => {
        if (!cancelled) {
          setError((failure as Error).message);
          setStatus('');
        }
      });
    return () => {
      cancelled = true;
      element.replaceChildren();
    };
  }, [attempt]);
  return (
    <>
      {status && <p role="status">{status}</p>}
      {error && (
        <div role="alert">
          <EmptyState
            title={error}
            action={<Button onClick={() => setAttempt((value) => value + 1)}>다시 시도</Button>}
          />
        </div>
      )}
      <div
        ref={container}
        className={`address-search-widget${embedded ? ' address-search-widget--embedded' : ''}`}
        hidden={!!error}
      />
    </>
  );
}

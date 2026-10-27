import { useState } from 'react';
import { Button, Card, CardHeader, Select } from '../index';

const options = [
  { value: 'normal', label: '일반출고' },
  { value: 'bundle', label: '합포장' },
  { value: 'direct', label: '직배송' },
  { value: 'disabled', label: '선택 불가', disabled: true },
];
const iconOptions = [
  { value: 'qoo10', label: 'Qoo10', desktopIconSrc: '/icons/channels/qoo10.ico' },
  { value: 'rakuten', label: 'Rakuten', desktopIconSrc: '/icons/channels/rakuten.ico' },
  { value: 'amazon', label: 'Amazon', desktopIconSrc: '/icons/channels/amazon.ico' },
  { value: 'shopify', label: 'Shopify', desktopIconSrc: '/icons/channels/shopify.ico' },
  { value: 'tiktok', label: 'TikTok', desktopIconSrc: '/icons/channels/tiktok.ico' },
  { value: 'shopee', label: 'Shopee', desktopIconSrc: '/icons/channels/shopee.png' },
  { value: 'other', label: '기타 쇼핑몰', desktopIconSrc: '/icons/channels/store.svg' },
];
const accountOptions = [
  {
    value: 'qoo10-main',
    label: 'Qoo10 · japan-main',
    desktopIconSrc: '/icons/channels/qoo10.ico',
  },
  {
    value: 'rakuten-main',
    label: 'Rakuten · japan-main-store-account',
    desktopIconSrc: '/icons/channels/rakuten.ico',
  },
];
const largeOptions = Array.from({ length: 1000 }, (_, index) => ({
  value: `item-${index + 1}`,
  label: `상품 ${String(index + 1).padStart(4, '0')}`,
  disabled: index === 999,
}));
const examples = [
  { id: 'standard', title: '일반 셀렉트박스', description: '목록에서 항목을 선택함.' },
  { id: 'search', title: '검색 셀렉트박스', description: '목록 안에서 항목명을 검색함.' },
  {
    id: 'floating',
    title: '플로팅 라벨 셀렉트박스',
    description: '포커스·열림·선택 시 라벨이 위로 이동함.',
  },
] as const;

/** 같은 크기·선택지로 세 가지 Select 표현을 독립적으로 비교함. */
export function SelectComparison() {
  const [values, setValues] = useState({ standard: '', search: '', floating: '' });
  const [iconValue, setIconValue] = useState('qoo10');
  const [accountValue, setAccountValue] = useState('rakuten-main');
  const [largeValue, setLargeValue] = useState('item-900');
  return (
    <>
      <Card aria-label="셀렉트박스 비교">
        <CardHeader
          title="셀렉트박스 비교"
          titleHelp="기본 높이 36px · 데스크톱 너비 136px · 같은 출고유형으로 비교함."
        >
          <Button onClick={() => setValues({ standard: '', search: '', floating: '' })}>
            선택 초기화
          </Button>
        </CardHeader>
        <div className="ds-catalog-row">
          {examples.map((example) => (
            <div
              key={example.id}
              className="ds-catalog-select-example"
              role="group"
              aria-label={example.title}
            >
              <h3>{example.title}</h3>
              <Select
                label="출고유형"
                width="standard"
                value={values[example.id]}
                onValueChange={(value) =>
                  setValues((current) => ({ ...current, [example.id]: value }))
                }
                options={options}
                placeholder="출고유형 선택"
                searchable={example.id === 'search'}
                floatingLabel={example.id === 'floating'}
              />
              <p className="lb-help-text lb-help-text--plain">{example.description}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card aria-label="로고 선택지 기준">
        <CardHeader
          title="로고 선택지"
          titleHelp="데스크톱 쇼핑몰은 136px, 쇼핑몰·판매계정은 240px에 로고·이름·화살표를 표시함. 긴 계정명은 말줄임하며 마우스를 올리면 전체 이름을 확인함. 모바일은 기존 텍스트 표시를 유지함."
        />
        <div className="ds-catalog-row">
          <Select
            label="로고 쇼핑몰"
            width="standard"
            value={iconValue}
            onValueChange={setIconValue}
            options={iconOptions}
            placeholder="쇼핑몰 전체"
          />
          {window.matchMedia('(min-width: 601px)').matches && (
            <Select
              label="로고 판매계정"
              desktopWidth="xlarge"
              value={accountValue}
              onValueChange={setAccountValue}
              options={accountOptions}
              title={accountOptions.find((option) => option.value === accountValue)?.label}
            />
          )}
        </div>
      </Card>
      {window.matchMedia('(min-width: 601px)').matches && (
        <Card aria-label="대량 검색 선택지 기준">
          <CardHeader
            title="대량 검색 선택지"
            titleHelp="1,000개 선택지를 검색·스크롤·키보드로 탐색함. 처음에는 상품 0900을 선택하며 마지막 상품 1000은 선택 불가임."
          >
            <Button onClick={() => setLargeValue('')}>대량 선택 초기화</Button>
          </CardHeader>
          <form
            className="ds-catalog-row"
            aria-label="대량 선택 폼"
            onSubmit={(event) => event.preventDefault()}
          >
            <Select
              label="대량 상품 선택"
              width="large"
              value={largeValue}
              onValueChange={setLargeValue}
              options={largeOptions}
              name="largeItem"
              placeholder="상품 선택"
              searchable
              searchPlaceholder="상품 번호 검색"
            />
          </form>
        </Card>
      )}
    </>
  );
}

import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { BrandEditor } from '../src/features/companies/BrandEditor';

function Harness({ initial }: { initial: string[] }) {
  const [brands, setBrands] = useState(initial);
  return (
    <>
      <BrandEditor brands={brands} onChange={setBrands} showLabel />
      <output>{brands.join('|')}</output>
    </>
  );
}

test('브랜드는 추가 버튼·Enter로 더하고 같은 이름은 한 번만 두며 칩의 ×로 지움', () => {
  render(<Harness initial={['리필드']} />);
  const input = screen.getByRole('textbox', { name: '브랜드' });
  fireEvent.change(input, { target: { value: ' 아이엠닥터 ' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  expect(screen.getByRole('status')).toHaveTextContent('리필드|아이엠닥터');
  expect(input).toHaveValue('');

  fireEvent.change(input, { target: { value: '리필드' } });
  expect(screen.getByRole('button', { name: '추가' })).toBeDisabled();
  fireEvent.change(input, { target: { value: 'Refilled' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByRole('status')).toHaveTextContent('리필드|아이엠닥터|Refilled');

  fireEvent.click(screen.getByRole('button', { name: '아이엠닥터 삭제' }));
  expect(screen.getByRole('status')).toHaveTextContent('리필드|Refilled');
});

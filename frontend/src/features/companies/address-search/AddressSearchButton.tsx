// WMS frontend/src/features/address-search 복사본임. 카카오 우편번호 검색을 팝업으로 띄움. 동작을 바꾸면 WMS 원문과 함께 맞춤.
// WMS 원문과 다른 점: 팝업 안 검색 영역은 embedded로 테두리 없이 그려 상자 안에 상자를 두지 않음.
import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from '../../../design-system';
import { AddressSearchContent } from './AddressSearchContent';
import type { SelectedAddress } from './postcode';

export function AddressSearchButton({
  onSelect,
  detailInputId,
  disabled = false,
  label = '주소 검색',
  id,
  onOpen,
}: {
  onSelect: (address: SelectedAddress) => void;
  detailInputId: string;
  disabled?: boolean;
  label?: string;
  id?: string;
  /** 팝업 안의 단계 전환처럼 검색 영역을 호출부에서 표시할 때 사용함. */
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = useRef(false);
  useEffect(() => {
    if (!open && selected.current) {
      selected.current = false;
      document.getElementById(detailInputId)?.focus();
    }
  }, [open, detailInputId]);
  return (
    <>
      <Button id={id} disabled={disabled} onClick={() => (onOpen ? onOpen() : setOpen(true))}>
        {label}
      </Button>
      {open && (
        <Modal title="주소 검색" size="md" onClose={() => setOpen(false)}>
          <AddressSearchContent
            embedded
            onSelect={(address) => {
              onSelect(address);
              selected.current = true;
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </>
  );
}

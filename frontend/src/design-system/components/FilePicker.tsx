import type { ComponentPropsWithRef } from 'react';

export function FilePicker({
  label,
  fileName,
  emptyText = '선택된 파일 없음',
  className = '',
  ...props
}: Omit<ComponentPropsWithRef<'input'>, 'type' | 'value'> & {
  label: string;
  fileName?: string;
  emptyText?: string;
}) {
  return (
    <label className={`lb-file-picker ${className}`}>
      <span>파일 선택</span>
      <span className={fileName ? '' : 'is-muted'} title={fileName ?? emptyText}>
        {fileName ?? emptyText}
      </span>
      <input {...props} type="file" aria-label={label} />
    </label>
  );
}

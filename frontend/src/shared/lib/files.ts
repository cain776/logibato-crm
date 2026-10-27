import type { Cell, SheetData } from 'write-excel-file/browser';

/** 일시(ISO)의 한국 날짜 YYYY-MM-DD임. 값이 없으면 지금임. */
export function koreanDate(iso?: string): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(
    iso ? new Date(iso) : new Date(),
  );
}

/** 일시(ISO)의 한국 일시 YYYY-MM-DD HH:mm임. */
export function koreanDateTime(iso: string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function today(): string {
  return koreanDate();
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(size?: number): string {
  if (!size) return '';
  if (size < 1024) return `${size}B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)}KB`;
  return `${(size / 1024 / 1024).toFixed(1)}MB`;
}

/** 표시 순서의 제목·값을 XLSX로 내려받음. 값은 모두 문자열로 보존함. */
export async function downloadExcel(
  name: string,
  columns: readonly { title: string; width?: number }[],
  rows: readonly string[][],
) {
  const data: SheetData = [
    columns.map(({ title }): Cell => ({ type: String, value: title, fontWeight: 'bold' })),
    ...rows.map((row) => row.map((value): Cell => ({ type: String, value, wrap: true }))),
  ];
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const blob = await writeExcelFile(data, {
    sheet: name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet1',
    columns: columns.map(({ width }) => ({ width: Math.max(10, (width ?? 120) / 7) })),
  }).toBlob();
  downloadBlob(blob, `${name}_${today()}.xlsx`);
}

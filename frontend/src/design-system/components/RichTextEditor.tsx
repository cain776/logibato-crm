import { useEffect, useRef, useState } from 'react';
import Quill from 'quill';
import { Button, TextInput } from './controls';
import { Select } from './Select';
import 'quill/dist/quill.snow.css';
import './rich-text.css';

export type RichTextValue = { ops: { insert: string; attributes?: Record<string, unknown> }[] };
/** Store Delta text and an allowlist of formats; never export or inject HTML. */
export function RichTextEditor({
  initialValue,
  onChange,
  readOnly = false,
  disabled = false,
}: {
  initialValue: RichTextValue;
  onChange?: (value: RichTextValue) => void;
  readOnly?: boolean;
  disabled?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<Quill>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const initial = useRef(initialValue);
  const [link, setLink] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [formats, setFormats] = useState<Record<string, unknown>>({});
  useEffect(() => {
    const root = document.createElement('div');
    const container = host.current!;
    container.replaceChildren(root);
    const quill = new Quill(root, {
      theme: 'snow',
      readOnly,
      modules: {
        toolbar: false,
        history: { userOnly: true },
        // Quill 기본 Tab 동작은 탭 문자를 넣거나 목록을 들여써 포커스가 편집기에 갇힘. 끄면 Tab이 브라우저
        // 기본대로 다음 입력(저장 버튼 등)으로 이동함. 목록 들여쓰기는 허용 서식에 없어 쓰지 않음.
        keyboard: { bindings: { tab: false, indent: false, outdent: false, 'remove tab': false } },
      },
      formats: ['bold', 'italic', 'underline', 'strike', 'header', 'list', 'align', 'link'],
      placeholder: readOnly ? '' : '공지 내용을 입력하세요.',
    });
    editor.current = quill;
    quill.setContents(initial.current as Parameters<Quill['setContents']>[0]);
    quill.root.setAttribute('role', readOnly ? 'document' : 'textbox');
    quill.root.setAttribute('aria-label', '공지 내용');
    quill.root.setAttribute('aria-multiline', 'true');
    const changed = () => change.current?.(quill.getContents() as RichTextValue);
    // 인자 없는 getFormat()은 getSelection(true)로 편집기에 포커스를 되돌림. 포커스가 제목·링크 입력으로
    // 나갈 때(range=null)도 불리므로 range가 있을 때만 그 범위의 서식을 읽음.
    const selected = (range: { index: number; length: number } | null) => {
      if (range) setFormats(quill.getFormat(range));
    };
    quill.on('text-change', changed);
    quill.on('selection-change', selected);
    return () => {
      quill.off('text-change', changed);
      quill.off('selection-change', selected);
      editor.current = null;
      root.remove();
    };
  }, [readOnly]);
  useEffect(() => {
    editor.current?.enable(!readOnly && !disabled);
  }, [readOnly, disabled]);
  function format(name: string, value: unknown) {
    editor.current?.format(name, value, 'user');
    setFormats(editor.current?.getFormat() ?? {});
  }
  return (
    <div className={`lb-rich-text${readOnly ? ' lb-rich-text--readonly' : ''}`}>
      {!readOnly && (
        <div className="lb-rich-toolbar" role="toolbar" aria-label="본문 서식">
          <Select
            label="제목 서식"
            value={String(formats.header || 'text')}
            disabled={disabled}
            options={[
              { value: 'text', label: '본문' },
              ...[1, 2, 3].map((n) => ({ value: String(n), label: `제목 ${n}` })),
            ]}
            onValueChange={(value) => format('header', value === 'text' ? false : Number(value))}
          />
          {(
            [
              ['bold', '굵게'],
              ['italic', '기울임'],
              ['underline', '밑줄'],
              ['strike', '취소선'],
            ] as const
          ).map(([name, label]) => (
            <Button
              key={name}
              disabled={disabled}
              aria-label={label}
              aria-pressed={!!formats[name]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => format(name, !formats[name])}
            >
              {label}
            </Button>
          ))}
          <Button
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format('list', formats.list === 'bullet' ? false : 'bullet')}
          >
            글머리
          </Button>
          <Button
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format('list', formats.list === 'ordered' ? false : 'ordered')}
          >
            번호 목록
          </Button>
          <Button
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setLinkOpen(!linkOpen);
            }}
          >
            링크
          </Button>
          <Button
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.current?.history.undo()}
          >
            실행 취소
          </Button>
        </div>
      )}
      {linkOpen && !readOnly && (
        <div className="lb-rich-link">
          <TextInput
            label="링크 주소"
            value={link}
            placeholder="https://"
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            disabled={disabled || !/^https?:\/\//.test(link)}
            onClick={() => {
              format('link', link);
              setLinkOpen(false);
            }}
          >
            적용
          </Button>
          <Button
            onClick={() => {
              format('link', false);
              setLinkOpen(false);
            }}
          >
            링크 해제
          </Button>
        </div>
      )}
      <div ref={host} />
    </div>
  );
}

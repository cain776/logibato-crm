import { useState, type ReactNode } from 'react';
import {
  Button,
  InlineMessage,
  Modal,
  Select,
  TextInput,
  type SelectOption,
} from '../../design-system';
import type { NewsArticle } from '../../entities/crm/model';
import { useSave } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import './news.css';

type Preview = {
  link: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
};
const empty = {
  link: '',
  title: '',
  summary: '',
  source: '',
  publishedAt: '',
  companyId: '',
  important: true,
};

/** 휴대폰은 바텀시트, 웹은 팝업으로 엶. */
function Frame({
  footer,
  onClose,
  children,
}: {
  footer: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return useMobile() ? (
    <BottomSheet title="기사 등록" footer={footer} onClose={onClose}>
      {children}
    </BottomSheet>
  ) : (
    <Modal title="기사 등록" size="md" onClose={onClose} footer={footer}>
      {children}
    </Modal>
  );
}

/**
 * 주요 기사 등록 창임(기획 5.9). 원문 주소를 붙여 넣고 '불러오기'로 제목·요약·언론사·기사일자를 채운 뒤 고쳐서 등록함.
 * 업체는 고르거나 비워 둠(비우면 업계 동향 기사). '주요 기사'(초록 ★★★)는 켜 둔 채 시작하며 끄면 일반 기사로 등록함.
 */
export function ArticleDialog({
  companyOptions,
  onClose,
  onSaved,
}: {
  /** '업계 동향'(업체 없음)은 빈 값이며 이 창이 맨 앞에 더함. */
  companyOptions: readonly SelectOption[];
  onClose: () => void;
  onSaved: (article: NewsArticle) => void;
}) {
  const [draft, setDraft] = useState(empty);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const save = useSave((payload: typeof empty) =>
    api<NewsArticle>('POST', '/news/articles', {
      ...payload,
      companyId: payload.companyId || undefined,
    }),
  );
  const change = (patch: Partial<typeof empty>) =>
    setDraft((previous) => ({ ...previous, ...patch }));

  async function load() {
    if (!draft.link.trim()) return setError('원문 주소를 붙여 넣어주세요.');
    setError('');
    setLoading(true);
    try {
      const found = await api<Preview>('POST', '/news/preview', { link: draft.link.trim() });
      // 읽은 값만 채우고, 이미 적은 값은 읽지 못한 칸에서 지우지 않음.
      setDraft((previous) => ({
        ...previous,
        link: found.link,
        title: found.title || previous.title,
        summary: found.summary || previous.summary,
        source: found.source || previous.source,
        publishedAt: found.publishedAt || previous.publishedAt,
      }));
      if (!found.publishedAt) setError('기사일자를 찾지 못했습니다. 직접 골라주세요.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!/^https?:\/\//i.test(draft.link.trim()))
      return setError('원문 주소는 http(s)로 시작하는 주소여야 합니다.');
    if (!draft.title.trim()) return setError('기사제목을 입력해주세요.');
    if (!draft.publishedAt) return setError('기사일자를 골라주세요.');
    try {
      onSaved(await save.mutateAsync({ ...draft, link: draft.link.trim() }));
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Frame
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? '등록 중' : '등록'}
          </Button>
        </>
      }
    >
      <div className="crm-news-article-form">
        <div className="crm-news-article-link">
          <TextInput
            label="원문 주소"
            showLabel
            placeholder="https://"
            value={draft.link}
            onChange={(event) => change({ link: event.target.value })}
          />
          <Button disabled={loading} onClick={() => void load()}>
            {loading ? '불러오는 중' : '불러오기'}
          </Button>
        </div>
        <TextInput
          label="기사제목"
          showLabel
          showRequired
          value={draft.title}
          onChange={(event) => change({ title: event.target.value })}
        />
        <TextArea
          label="요약"
          rows={4}
          value={draft.summary}
          onChange={(event) => change({ summary: event.target.value })}
        />
        <div className="crm-news-article-row">
          <TextInput
            label="언론사"
            showLabel
            placeholder="비우면 원문 주소의 도메인"
            value={draft.source}
            onChange={(event) => change({ source: event.target.value })}
          />
          <TextInput
            label="기사일자"
            showLabel
            showRequired
            type="date"
            value={draft.publishedAt}
            onChange={(event) => change({ publishedAt: event.target.value })}
          />
        </div>
        <Select
          label="업체"
          showLabel
          searchable
          value={draft.companyId}
          options={[{ value: '', label: '업계 동향 (업체 없음)' }, ...companyOptions]}
          onValueChange={(companyId) => change({ companyId })}
        />
        <label className="crm-news-article-important">
          <input
            type="checkbox"
            checked={draft.important}
            onChange={(event) => change({ important: event.target.checked })}
          />
          <span className="crm-news-stars" aria-hidden>
            ★★★
          </span>
          주요 기사로 표시
        </label>
        <p className="lb-help-text lb-help-text--plain">
          업체를 비우면 업계 동향 기사로 함께 보입니다.
        </p>
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Frame>
  );
}

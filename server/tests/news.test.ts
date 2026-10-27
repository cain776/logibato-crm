import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeNews, newsUrl, parseNewsItems } from '../src/news.ts';

const article = (title: string, publishedAt: string, link = `https://news.example.com/${encodeURIComponent(title)}`) => ({
  id: title,
  title,
  summary: '',
  source: 'news.example.com',
  publishedAt,
  link,
});

test('업체명을 따옴표로 묶어 관련도순 100건을 검색함', () => {
  const url = new URL(newsUrl('콘스탄트'));
  assert.equal(url.searchParams.get('query'), '"콘스탄트"');
  assert.equal(url.searchParams.get('sort'), 'sim');
  assert.equal(url.searchParams.get('display'), '100');
});

test('강조 태그·문자 참조를 풀고 원문 도메인을 언론사로 두며 http 링크가 없는 기사는 버림', () => {
  const items = parseNewsItems({
    items: [
      {
        title: '<b>무신사</b>, &quot;오사카&quot; 진출',
        originallink: 'https://www.news1.kr/a/1',
        link: 'https://n.news.naver.com/1',
        description: '패션 플랫폼 <b>무신사</b>가   일본에&#46;',
        pubDate: 'Tue, 27 Oct 2026 15:04:00 +0900',
      },
      {
        title: '네이버 링크만 있는 기사',
        originallink: '',
        link: 'https://n.news.naver.com/2',
        description: '',
        pubDate: 'Tue, 27 Oct 2026 10:00:00 +0900',
      },
      { title: '링크 없음', originallink: 'javascript:alert(1)', pubDate: 'Tue, 27 Oct 2026 10:00:00 +0900' },
    ],
  });
  assert.equal(items.length, 2);
  assert.deepEqual(
    { ...items[0], id: undefined },
    {
      id: undefined,
      title: '무신사, "오사카" 진출',
      summary: '패션 플랫폼 무신사가 일본에.',
      source: 'news1.kr',
      publishedAt: '2026-10-27T06:04:00.000Z',
      link: 'https://www.news1.kr/a/1',
    },
  );
  assert.match(items[0].id, /^[0-9a-f]{12}$/);
  assert.equal(items[1].source, 'n.news.naver.com');
});

test('items가 없는 응답은 기사 없음이 아니라 형식 오류로 거절함', () => {
  assert.throws(() => parseNewsItems({ errorMessage: '차단' }), { status: 502 });
  assert.deepEqual(parseNewsItems({ items: [] }), []);
});

test('저장 기사와 합쳐 30일 지난 기사·같은 링크·같은 제목을 빼고 최신순 5건만 남김', () => {
  const now = new Date('2026-10-27T00:00:00Z');
  const merged = mergeNews(
    [
      article('이전 기사', '2026-10-10T00:00:00Z'),
      article('지난달 기사', '2026-09-20T00:00:00Z'),
      article('링크 같은 예전 제목', '2026-10-20T00:00:00Z', 'https://news.example.com/same'),
    ],
    [
      article('새 기사 1', '2026-10-26T00:00:00Z'),
      article('새 기사, 1!', '2026-10-25T00:00:00Z'),
      article('링크 같은 새 제목', '2026-10-24T12:00:00Z', 'https://news.example.com/same'),
      article('새 기사 2', '2026-10-24T00:00:00Z'),
      article('새 기사 3', '2026-10-23T00:00:00Z'),
      article('새 기사 4', '2026-10-22T00:00:00Z'),
    ],
    now,
  );
  assert.deepEqual(
    merged.map((item) => item.title),
    ['새 기사 1', '링크 같은 새 제목', '새 기사 2', '새 기사 3', '새 기사 4'],
  );
  assert.deepEqual(
    mergeNews([article('이전 기사', '2026-10-10T00:00:00Z')], [], now).map((item) => item.title),
    ['이전 기사'],
  );
});

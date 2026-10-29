import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  capMonthly,
  dropSimilar,
  saveNews,
  mergeNews,
  newsUrl,
  parseNewsItems,
  readPeriod,
  titleSimilarity,
} from '../src/news.ts';
import { readArticle } from '../src/news-article.ts';

const article = (
  title: string,
  publishedAt: string,
  link = `https://news.example.com/${encodeURIComponent(title)}`,
) => ({
  id: title,
  title,
  summary: '',
  source: 'news.example.com',
  publishedAt,
  link,
});

test('업체명을 따옴표로 묶어 관련도순 100건씩 쪽을 넘겨 검색함', () => {
  const url = new URL(newsUrl('콘스탄트', 201));
  assert.equal(url.searchParams.get('start'), '201');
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
      {
        title: '링크 없음',
        originallink: 'javascript:alert(1)',
        pubDate: 'Tue, 27 Oct 2026 10:00:00 +0900',
      },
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

test('저장 기사와 합쳐 같은 링크·같은 제목은 최신 1건만 남기고 기간이 지나도 지우지 않음', () => {
  const merged = mergeNews(
    [
      article('지난 분기 기사', '2026-07-10T00:00:00Z'),
      article('링크 같은 예전 제목', '2026-10-20T00:00:00Z', 'https://news.example.com/same'),
    ],
    [
      article('새 기사 1', '2026-10-26T00:00:00Z'),
      article('새 기사, 1!', '2026-10-25T00:00:00Z'),
      article('링크 같은 새 제목', '2026-10-24T12:00:00Z', 'https://news.example.com/same'),
    ],
  );
  assert.deepEqual(
    merged.map((item) => item.title),
    ['새 기사 1', '링크 같은 새 제목', '지난 분기 기사'],
  );
});

test('삭제한 기사와 링크·제목이 같은 기사는 기한 없이 다시 넣지 않음', () => {
  const merged = mergeNews(
    [article('남는 기사', '2026-10-20T00:00:00Z')],
    [
      article('지운 기사', '2026-10-26T00:00:00Z'),
      article('지운, 기사!', '2026-10-25T00:00:00Z', 'https://news.example.com/other'),
      article('새 기사', '2026-10-24T00:00:00Z'),
      article('오래전 지운 기사', '2026-07-03T00:00:00Z'),
    ],
    [
      article('지운 기사', '2026-10-26T00:00:00Z'),
      article('오래전 지운 기사', '2026-07-03T00:00:00Z'),
    ],
  );
  assert.deepEqual(
    merged.map((item) => item.title),
    ['새 기사', '남는 기사'],
  );
});

test('제목 유사도는 공백·문장부호를 무시한 글자 두 개 묶음의 겹침 비율임', () => {
  assert.equal(titleSimilarity('무신사, 오사카 진출', '무신사 오사카 진출!'), 1);
  assert.ok(
    titleSimilarity(
      "아성다이소, 6000억원 투자 '양주허브센터' 착공…2029년 완공",
      '아성다이소, 6000억원 투자해 양주허브센터 착공… 2029년 완공 목표',
    ) >= 0.6,
  );
  assert.ok(titleSimilarity('메이크샵 AI 쇼핑몰 무료 출시', '무신사 오사카 팝업스토어 개점') < 0.6);
});

test('제목이 60% 이상 같은 기사는 업체와 관계없이 최신 1건만 남김', () => {
  const groups = dropSimilar([
    {
      id: 'A',
      articles: [
        article('뉴스상사 인천 물류센터 신규 개소 채용 확대', '2026-08-05T00:00:00Z'),
        article('매출 증가', '2026-08-03T00:00:00Z'),
      ],
    },
    {
      id: 'B',
      articles: [
        article('뉴스상사, 인천 물류센터 신규 개소…채용 나서', '2026-08-06T00:00:00Z'),
        article('전혀 다른 소식', '2026-08-01T00:00:00Z'),
      ],
    },
  ]);
  assert.deepEqual(
    groups.map((group) => group.articles.map((item) => item.title)),
    [['매출 증가'], ['뉴스상사, 인천 물류센터 신규 개소…채용 나서', '전혀 다른 소식']],
  );
});

test('업체 기사는 한국 기준 달마다 최신 5건만 남김', () => {
  const august = [1, 2, 3, 4, 5, 6].map((day) =>
    article(`8월 기사 ${day}`, `2026-08-0${day}T03:00:00Z`),
  );
  // 2026-07-31T16:00Z는 한국 시각 8월 1일 01시라 8월로 셈.
  const edge = article('경계 기사', '2026-07-31T16:00:00Z');
  const july = article('7월 기사', '2026-07-20T00:00:00Z');
  assert.deepEqual(
    capMonthly([...august, edge, july]).map((item) => item.title),
    ['8월 기사 6', '8월 기사 5', '8월 기사 4', '8월 기사 3', '8월 기사 2', '7월 기사'],
  );
});

test('수집 기간은 없으면 최근 30일이고 순서·오늘 이후·1년 초과는 거절함', () => {
  const now = new Date('2026-10-27T03:00:00Z');
  assert.deepEqual(readPeriod({}, now), { from: '2026-09-28', to: '2026-10-27' });
  assert.deepEqual(readPeriod({ from: '2026-07-01', to: '2026-09-30' }, now), {
    from: '2026-07-01',
    to: '2026-09-30',
  });
  assert.throws(() => readPeriod({ from: '2026-09-30', to: '2026-07-01' }, now), { status: 400 });
  assert.throws(() => readPeriod({ from: '2026-10-01', to: '2026-10-28' }, now), { status: 400 });
  assert.throws(() => readPeriod({ from: '2025-01-01', to: '2026-10-27' }, now), { status: 400 });
  assert.throws(() => readPeriod({ from: '2026-10-01' }, now), { status: 400 });
});

test('유사 제목 정리는 수집 대상 업체끼리만 해 종료 업체의 예전 기사가 진행 중 업체 기사를 지우지 않음', () => {
  const stamp = '2026-08-01T00:00:00Z';
  const base = { createdAt: stamp, updatedAt: stamp, createdBy: 'US-01', collectedAt: stamp };
  const article = (link: string, publishedAt: string) => ({
    id: link.slice(-1),
    title: '물류센터 신규 개소 발표',
    summary: '',
    source: 'example.com',
    publishedAt,
    link,
  });
  const closedNews = {
    ...base,
    id: 'CO-closed',
    articles: [article('https://a.com/1', '2026-08-09T00:00:00Z')],
  };
  const saved = saveNews(
    { items: [closedNews] },
    [{ id: 'CO-open', articles: [article('https://b.com/2', '2026-08-05T00:00:00Z')] }],
    new Set(['CO-open']),
  );
  assert.deepEqual(
    saved.changed.map((group) => [group.id, group.articles.map((item) => item.link)]),
    [['CO-open', ['https://b.com/2']]],
  );
});

test('원문 페이지에서 og 제목·이중 이스케이프된 요약·날짜 칸의 일자를 읽음', () => {
  const html = `<html><head><title>사이트 이름</title>
    <meta property="og:title" content="일본 화장품 유통 구조와 온&amp;middot;오프라인 통합 트렌드" />
    <meta property="description" content="&amp;#39;수입 벤더-도매상&amp;#39;을 거치는 유통구조" /></head>
    <body><ul><li class="date">
      2026-10-01
    </li></ul></body></html>`;
  assert.deepEqual(readArticle(html), {
    title: '일본 화장품 유통 구조와 온·오프라인 통합 트렌드',
    summary: "'수입 벤더-도매상'을 거치는 유통구조",
    publishedAt: '2026-10-01',
  });
  // 게시 일시 메타가 있으면 그 시각을 한국 날짜로 씀.
  assert.equal(
    readArticle('<meta property="article:published_time" content="2026-10-21T20:00:00Z" />')
      .publishedAt,
    '2026-10-22',
  );
});

test('주요 기사는 달별 5건 정리·유사 제목 정리에서 지우지 않고, 다시 수집돼도 주요 표시를 유지함', () => {
  const article = (id: string, publishedAt: string, title = `기사 ${id}`, important?: boolean) => ({
    id,
    title,
    summary: '',
    source: 'example.com',
    publishedAt,
    link: `https://example.com/${id}`,
    ...(important ? { important } : {}),
  });
  const october = Array.from({ length: 6 }, (_, index) =>
    article(`n${index}`, `2026-10-2${index}T00:00:00Z`, `서로 다른 제목 ${'가나다라마바'[index]}`),
  );
  const pinned = article('old', '2026-10-01T00:00:00Z', '주요 기사 제목', true);
  const kept = capMonthly([...october, pinned]).map((item) => item.id);
  assert.equal(kept.includes('old'), true);
  assert.equal(kept.length, 6);

  const groups = dropSimilar([
    { articles: [article('new', '2026-10-09T00:00:00Z', '물류센터 신규 개소 발표')] },
    { articles: [article('pin', '2026-10-01T00:00:00Z', '물류센터 신규 개소 발표', true)] },
  ]);
  assert.deepEqual(
    groups.map((group) => group.articles.map((item) => item.id)),
    [[], ['pin']],
  );

  const merged = mergeNews([pinned], [{ ...pinned }]);
  assert.equal(merged[0].important, true);
});

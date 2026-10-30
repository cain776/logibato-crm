import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';
import {
  GENERAL_NEWS_ID,
  type CompanyNews,
  type ExcludedArticle,
  type NewsArticle,
} from './domain.ts';
import { companies, companyNews } from './db.ts';
import { badRequest, date, type Request, type Router } from './http.ts';
import { HttpError, serialize } from './store.ts';

// 업체 뉴스(기획 5.9)임. NAVER API HUB 뉴스 검색으로 종료 업체를 뺀 화주·플랫폼의 기사를 기간을 정해 수집함.
// 기사는 지우기 전까지 쌓고, 업체·달마다 최신 5건만 남김. 제목이 60% 이상 같은 기사는 업체와 관계없이 최신 1건만 남김.
// 삭제한 기사는 업체별 제외 목록에 남겨 다시 수집해도 같은 링크·같은 제목은 넣지 않음.

const PER_MONTH = 5;
const RECENT_DAYS = 30;
const MAX_DAYS = 366;
const DISPLAY = 100;
/** 지난 기간은 관련도순 결과 뒤쪽에 있어 최대 1,000건(10쪽)까지 넘겨 봄. 최근 30일은 첫 쪽으로 충분함. */
const MAX_PAGES = 10;
const SIMILAR = 0.6;
const TIMEOUT_MS = 10_000;
const PAUSE_MS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;
const KST_MS = 9 * 60 * 60 * 1000;
/** 테스트는 가짜 검색 서버 주소로 바꿈. */
const apiUrl =
  process.env.CRM_NEWS_API_URL ?? 'https://naverapihub.apigw.ntruss.com/search/v1/news';
const envFile = path.resolve(import.meta.dirname, '..', '..', '.local', 'naver-news.env');

export type NaverNewsItem = {
  title?: string;
  originallink?: string;
  link?: string;
  description?: string;
  pubDate?: string;
};
/** 수집 기간임. 한국 날짜 YYYY-MM-DD이며 양 끝을 포함함. */
export type NewsPeriod = { from: string; to: string };

/** 키는 수집할 때마다 읽어 재발급 뒤 파일만 바꾸면 되게 함. 환경 변수가 파일보다 앞섬. */
async function apiKey() {
  let file: Record<string, string | undefined> = {};
  try {
    file = parseEnv(await readFile(envFile, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const id = process.env.CRM_NAVER_API_KEY_ID || file.CRM_NAVER_API_KEY_ID;
  const secret = process.env.CRM_NAVER_API_KEY || file.CRM_NAVER_API_KEY;
  if (!id || !secret)
    throw new HttpError(
      503,
      'NEWS_KEY_MISSING',
      '네이버 API 키가 설정되지 않았습니다. .local/naver-news.env를 확인해주세요.',
    );
  return { id, secret };
}

/** 일시의 한국 날짜(YYYY-MM-DD)임. */
const kstDate = (time: number) => new Date(time + KST_MS).toISOString().slice(0, 10);
const kstStart = (day: string) => Date.parse(`${day}T00:00:00+09:00`);

/** 기간을 검사함. 둘 다 없으면 오늘까지 최근 30일임. 종료일은 오늘을 넘을 수 없고 기간은 366일까지임. */
export function readPeriod(
  body: { from?: unknown; to?: unknown } | undefined,
  now = new Date(),
): NewsPeriod {
  const today = kstDate(now.getTime());
  if (!body?.from && !body?.to)
    return { from: kstDate(now.getTime() - (RECENT_DAYS - 1) * DAY_MS), to: today };
  const from = date(body.from, '시작일', true)!;
  const to = date(body.to, '종료일', true)!;
  if (from > to) throw badRequest('시작일이 종료일보다 늦습니다.');
  if (to > today) throw badRequest('종료일은 오늘까지 고를 수 있습니다.');
  if ((kstStart(to) - kstStart(from)) / DAY_MS + 1 > MAX_DAYS)
    throw badRequest('수집 기간은 1년(366일)까지 고를 수 있습니다.');
  return { from, to };
}

export function newsUrl(name: string, start = 1) {
  return `${apiUrl}?${new URLSearchParams({
    query: `"${name}"`,
    display: String(DISPLAY),
    start: String(start),
    sort: 'sim',
  })}`;
}

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
};

/** `<b>` 강조를 지우고 문자 참조를 풂. 연속 공백은 하나로 줄임. */
export function clean(value = '') {
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] !== '#') return entities[code.toLowerCase()] ?? whole;
      const point =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(point) ? String.fromCodePoint(point) : whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function httpLink(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** 검색 결과 배열임. 형식이 다르면 '기사 없음'과 구분해 거절함. */
function resultItems(body: unknown): NaverNewsItem[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items))
    throw new HttpError(502, 'NEWS_FORMAT', '네이버 뉴스 응답 형식이 올바르지 않습니다.');
  return items as NaverNewsItem[];
}

/** 검색 결과를 저장 형태로 바꿈. 원문 링크가 없으면 네이버 링크를 쓰고, 언론사는 원문 도메인으로 둠. */
export function parseNewsItems(body: unknown): NewsArticle[] {
  const articles: NewsArticle[] = [];
  for (const item of resultItems(body)) {
    const title = clean(item.title);
    const link = httpLink(item.originallink) ?? httpLink(item.link);
    const published = new Date(item.pubDate ?? '');
    if (!title || !link || Number.isNaN(published.getTime())) continue;
    articles.push({
      id: createHash('sha1').update(link.href).digest('hex').slice(0, 12),
      title,
      summary: clean(item.description),
      source: link.hostname.replace(/^www\./, ''),
      publishedAt: published.toISOString(),
      link: link.href,
    });
  }
  return articles;
}

/** 제목 비교 키임. 공백·문장부호·기호·대소문자를 무시함. */
const titleKey = (title: string) => title.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

function bigrams(title: string) {
  const key = titleKey(title);
  const grams = new Map<string, number>();
  for (let index = 0; index < key.length - 1; index++) {
    const gram = key.slice(index, index + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  return grams;
}

/** 두 제목이 얼마나 같은지 0~1로 냄(글자 두 개씩 묶어 겹치는 비율, Dice 계수). */
export function titleSimilarity(a: string, b: string) {
  const left = bigrams(a);
  const right = bigrams(b);
  const total = [...left.values(), ...right.values()].reduce((sum, count) => sum + count, 0);
  if (!total) return titleKey(a) === titleKey(b) ? 1 : 0;
  let shared = 0;
  for (const [gram, count] of left) shared += Math.min(count, right.get(gram) ?? 0);
  return (2 * shared) / total;
}

const newestFirst = (a: NewsArticle, b: NewsArticle) => b.publishedAt.localeCompare(a.publishedAt);

/**
 * 한 업체의 저장 기사와 새 기사를 합침. 같은 링크·같은 제목은 최신 1건만 남기고,
 * 삭제한 기사(excluded)와 링크나 제목이 같은 기사는 넣지 않음. 기간이 지나도 지우지 않음.
 */
export function mergeNews(
  previous: NewsArticle[],
  fresh: NewsArticle[],
  excluded: ExcludedArticle[] = [],
) {
  const keysOf = (article: ExcludedArticle) => [article.link, titleKey(article.title)];
  const seen = new Set(excluded.flatMap(keysOf));
  // 저장 기사의 주요 표시·직접 등록 값은 같은 기사를 다시 수집해도 유지함.
  const flags = new Map<string, Pick<NewsArticle, 'important' | 'manual'>>();
  for (const article of previous)
    if (article.important || article.manual)
      keysOf(article).forEach((key) =>
        flags.set(key, { important: article.important, manual: article.manual }),
      );
  return [...fresh, ...previous]
    .sort(newestFirst)
    .filter((article) => {
      const keys = keysOf(article);
      if (keys.some((key) => seen.has(key))) return false;
      keys.forEach((key) => seen.add(key));
      return true;
    })
    .map((article) => {
      const flag = keysOf(article)
        .map((key) => flags.get(key))
        .find(Boolean);
      return flag ? { ...article, ...flag } : article;
    });
}

/**
 * 업체와 관계없이 제목이 60% 이상 같은 기사는 최신 1건만 남김. 같은 일시면 앞의 업체가 남음.
 * 주요 기사는 늘 남기고, 주요 기사와 비슷한 다른 기사를 지움.
 */
export function dropSimilar<T extends { articles: NewsArticle[] }>(groups: T[]): T[] {
  const all = groups
    .flatMap((group, order) => group.articles.map((article) => ({ article, order })))
    .sort(
      (a, b) =>
        Number(!!b.article.important) - Number(!!a.article.important) ||
        newestFirst(a.article, b.article) ||
        a.order - b.order,
    );
  const kept: string[] = [];
  const keep = new Set<NewsArticle>();
  for (const { article } of all) {
    if (
      !article.important &&
      kept.some((title) => titleSimilarity(title, article.title) >= SIMILAR)
    )
      continue;
    kept.push(article.title);
    keep.add(article);
  }
  return groups.map((group) => ({
    ...group,
    articles: group.articles.filter((article) => keep.has(article)),
  }));
}

/** 업체 한 곳의 기사를 한국 기준 달마다 최신 5건만 남김. 주요 기사는 세지 않고 늘 남김. */
export function capMonthly(articles: NewsArticle[]) {
  const perMonth = new Map<string, number>();
  return [...articles].sort(newestFirst).filter((article) => {
    if (article.important) return true;
    const month = kstDate(Date.parse(article.publishedAt)).slice(0, 7);
    const count = perMonth.get(month) ?? 0;
    perMonth.set(month, count + 1);
    return count < PER_MONTH;
  });
}

async function fetchPage(name: string, start: number, key: { id: string; secret: string }) {
  let response: Response;
  try {
    response = await fetch(newsUrl(name, start), {
      headers: { 'X-NCP-APIGW-API-KEY-ID': key.id, 'X-NCP-APIGW-API-KEY': key.secret },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(502, 'NEWS_UNAVAILABLE', '네이버 뉴스 검색에 연결하지 못했습니다.');
  }
  if (response.status === 401 || response.status === 403)
    throw new HttpError(
      502,
      'NEWS_KEY_INVALID',
      '네이버 API 키가 올바르지 않습니다. .local/naver-news.env의 키를 확인해주세요.',
    );
  if (!response.ok)
    throw new HttpError(
      502,
      'NEWS_UNAVAILABLE',
      `네이버 뉴스 응답 오류(${response.status})입니다.`,
    );
  const body = await response.json().catch(() => undefined);
  return { count: resultItems(body).length, articles: parseNewsItems(body) };
}

/** 한 업체의 기간 안 기사를 받음. 지난 기간이면 결과가 끝나거나 1,000건이 될 때까지 쪽을 넘김. */
async function fetchNews(
  name: string,
  key: { id: string; secret: string },
  period: NewsPeriod,
  now: Date,
) {
  const start = kstStart(period.from);
  const end = kstStart(period.to) + DAY_MS;
  const pages = period.from >= kstDate(now.getTime() - RECENT_DAYS * DAY_MS) ? 1 : MAX_PAGES;
  const found: NewsArticle[] = [];
  for (let page = 0; page < pages; page++) {
    if (page) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    const { count, articles } = await fetchPage(name, page * DISPLAY + 1, key);
    found.push(
      ...articles.filter((article) => {
        const time = Date.parse(article.publishedAt);
        return time >= start && time < end;
      }),
    );
    if (count < DISPLAY) break;
  }
  return found;
}

/**
 * 저장 뉴스에 새 기사를 합쳐 다시 정리함. 업체별 합치기 → 업체 무관 유사 제목 정리 → 업체·달별 5건 순서임.
 * 유사 제목 정리는 수집 대상 업체(종료 제외, active)의 기사끼리만 함. 화면에 나오지 않는 종료 업체의 예전 기사가
 * 더 최신이라는 이유로 진행 중 업체의 기사를 지우지 않게 함. 바뀐 업체만 저장함.
 */
export function saveNews(
  draft: { items: readonly CompanyNews[] },
  results: { id: string; articles: NewsArticle[] }[],
  active: ReadonlySet<string>,
) {
  const fresh = new Map(results.map((result) => [result.id, result.articles]));
  const ids = [
    ...new Set([
      ...draft.items.map((item) => item.id).filter((id) => active.has(id)),
      ...fresh.keys(),
    ]),
  ];
  const groups = dropSimilar(
    ids.map((id) => {
      const current = draft.items.find((item) => item.id === id);
      return {
        id,
        current,
        articles: mergeNews(current?.articles ?? [], fresh.get(id) ?? [], current?.excluded),
      };
    }),
  ).map((group) => ({ ...group, articles: capMonthly(group.articles) }));
  let added = 0;
  let removed = 0;
  const changed: { id: string; current?: CompanyNews; articles: NewsArticle[] }[] = [];
  for (const group of groups) {
    const before = new Set((group.current?.articles ?? []).map((article) => article.link));
    const after = new Set(group.articles.map((article) => article.link));
    const gained = [...after].filter((link) => !before.has(link)).length;
    const lost = [...before].filter((link) => !after.has(link)).length;
    added += gained;
    removed += lost;
    if (gained || lost || fresh.has(group.id)) changed.push(group);
  }
  return { changed, added, removed };
}

/**
 * 종료 업체를 뺀 화주·플랫폼을 기간을 정해 순서대로 수집함. 일부 업체가 실패하면 나머지만 저장하고 실패 업체를 돌려줌.
 * 키 오류나 전체 실패는 저장 값을 바꾸지 않고 거절함. 동시에 누른 수집은 차례로 실행함.
 */
export function collectNews(user: string, period: NewsPeriod, now = new Date()) {
  return serialize('news-collect', async () => {
    const key = await apiKey();
    const targets = (await companies.all()).filter(
      (item) => item.status !== 'closed' && ['화주', '플랫폼'].includes(item.category),
    );
    const results: { id: string; articles: NewsArticle[] }[] = [];
    const failed: { name: string; message: string }[] = [];
    for (const [index, company] of targets.entries()) {
      if (index) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      try {
        results.push({ id: company.id, articles: await fetchNews(company.name, key, period, now) });
      } catch (error) {
        if (error instanceof HttpError && error.code === 'NEWS_KEY_INVALID') throw error;
        failed.push({ name: company.name, message: (error as Error).message });
      }
    }
    if (targets.length && !results.length)
      throw new HttpError(
        502,
        'NEWS_UNAVAILABLE',
        failed[0]?.message ?? '뉴스를 수집하지 못했습니다.',
      );
    const collectedAt = new Date().toISOString();
    const { added, removed } = await companyNews.transact((draft) => {
      const saved = saveNews(draft, results, new Set(targets.map((item) => item.id)));
      for (const group of saved.changed) {
        const next = { collectedAt, articles: group.articles, excluded: group.current?.excluded };
        if (group.current) draft.update(group.id, next);
        else draft.insert(next, user, group.id);
      }
      return saved;
    });
    return {
      ...period,
      companies: targets.length,
      collected: results.length,
      added,
      removed,
      failed,
    };
  });
}

/** 기사 한 건을 한 줄로 펼침. 종료 업체의 예전 기사는 보여주지 않음. 업체 없음 기사(GENERAL)는 업체명을 비움. */
async function newsList() {
  const [allCompanies, allNews] = await Promise.all([companies.all(), companyNews.all()]);
  const open = new Map(
    allCompanies.filter((item) => item.status !== 'closed').map((item) => [item.id, item.name]),
  );
  open.set(GENERAL_NEWS_ID, '');
  const shown = allNews.filter((news) => open.has(news.id));
  return {
    collectedAt: shown
      .filter((news) => news.id !== GENERAL_NEWS_ID)
      .map((news) => news.collectedAt)
      .sort()
      .at(-1),
    items: shown
      .flatMap((news) =>
        news.articles.map((article) => ({
          ...article,
          companyId: news.id,
          companyName: open.get(news.id) ?? '',
        })),
      )
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
  };
}

/** 기사 한 건을 지움. 지운 기사는 제외 목록에 남겨 다시 수집해도 돌아오지 않게 함. */
function removeArticle(companyId: string, articleId: string) {
  return companyNews.transact((draft) => {
    const current = draft.items.find((item) => item.id === companyId);
    const article = current?.articles.find((item) => item.id === articleId);
    if (!current || !article)
      throw new HttpError(
        404,
        'NOT_FOUND',
        '삭제할 기사를 찾을 수 없습니다. 다시 수집하면서 목록에서 빠졌을 수 있습니다.',
      );
    const { title, link, publishedAt } = article;
    draft.update(companyId, {
      articles: current.articles.filter((item) => item !== article),
      excluded: [...(current.excluded ?? []), { title, link, publishedAt }],
    });
    return article;
  });
}

/** 업체 삭제 때 그 업체의 뉴스도 지움. */
export function removeCompanyNews(id: string) {
  return companyNews.transact((draft) => {
    if (draft.items.some((item) => item.id === id)) draft.remove(id);
  });
}

export function registerNewsRoutes(router: Router) {
  router
    .get('/api/news', newsList)
    // 본문의 from·to(한국 날짜)로 기간을 정함. 없으면 최근 30일임.
    .post('/api/news/collect', async (request: Request) =>
      collectNews(request.user, readPeriod(await request.json<{ from?: unknown; to?: unknown }>())),
    )
    // 기사 한 건 삭제임. 기사 ID로 지우므로 updatedAt 기준은 받지 않고 없는 기사는 404로 거절함.
    .delete('/api/news/:companyId/articles/:articleId', ({ params }) =>
      removeArticle(params.companyId, params.articleId),
    );
}

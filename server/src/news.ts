import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';
import type { NewsArticle } from './domain.ts';
import { companies, companyNews } from './db.ts';
import type { Request, Router } from './http.ts';
import { HttpError, serialize } from './store.ts';

// 업체 뉴스(기획 5.9)임. NAVER API HUB 뉴스 검색으로 종료 업체를 뺀 전체 업체의 최근 30일 기사를 업체당 5건 저장함.

const KEEP = 5;
const DAYS = 30;
const DISPLAY = 100;
const TIMEOUT_MS = 10_000;
const PAUSE_MS = 120;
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

export function newsUrl(name: string) {
  return `${apiUrl}?${new URLSearchParams({ query: `"${name}"`, display: String(DISPLAY), sort: 'sim' })}`;
}

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** `<b>` 강조를 지우고 문자 참조를 풂. 연속 공백은 하나로 줄임. */
function clean(value = '') {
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

function httpLink(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** 검색 결과를 저장 형태로 바꿈. 원문 링크가 없으면 네이버 링크를 쓰고, 언론사는 원문 도메인으로 둠. */
export function parseNewsItems(body: unknown): NewsArticle[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items))
    throw new HttpError(502, 'NEWS_FORMAT', '네이버 뉴스 응답 형식이 올바르지 않습니다.');
  const articles: NewsArticle[] = [];
  for (const item of items as NaverNewsItem[]) {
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

/** 제목 중복 판정 키임. 공백·문장부호·기호·대소문자를 무시함. */
const titleKey = (title: string) => title.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

/** 저장 기사와 새 기사를 합쳐 최근 30일·같은 링크·같은 제목 제외·최신순 5건을 남김. */
export function mergeNews(previous: NewsArticle[], fresh: NewsArticle[], now = new Date()) {
  const since = now.getTime() - DAYS * 24 * 60 * 60 * 1000;
  const seen = new Set<string>();
  return [...fresh, ...previous]
    .filter((article) => Date.parse(article.publishedAt) >= since)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .filter((article) => {
      const keys = [article.link, titleKey(article.title)];
      if (keys.some((key) => seen.has(key))) return false;
      keys.forEach((key) => seen.add(key));
      return true;
    })
    .slice(0, KEEP);
}

async function fetchNews(name: string, key: { id: string; secret: string }) {
  let response: Response;
  try {
    response = await fetch(newsUrl(name), {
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
    throw new HttpError(502, 'NEWS_UNAVAILABLE', `네이버 뉴스 응답 오류(${response.status})입니다.`);
  return parseNewsItems(await response.json().catch(() => undefined));
}

/**
 * 종료 업체를 뺀 전체 업체를 순서대로 수집함. 일부 업체가 실패하면 나머지만 저장하고 실패 업체를 돌려줌.
 * 키 오류나 전체 실패는 저장 값을 바꾸지 않고 거절함. 동시에 누른 수집은 차례로 실행함.
 */
function collectAll(user: string) {
  return serialize('news-collect', async () => {
    const key = await apiKey();
    const targets = (await companies.all()).filter((item) => item.status !== 'closed');
    const results: { id: string; articles: NewsArticle[] }[] = [];
    const failed: { name: string; message: string }[] = [];
    for (const [index, company] of targets.entries()) {
      if (index) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      try {
        results.push({ id: company.id, articles: await fetchNews(company.name, key) });
      } catch (error) {
        if (error instanceof HttpError && error.code === 'NEWS_KEY_INVALID') throw error;
        failed.push({ name: company.name, message: (error as Error).message });
      }
    }
    if (targets.length && !results.length)
      throw new HttpError(502, 'NEWS_UNAVAILABLE', failed[0]?.message ?? '뉴스를 수집하지 못했습니다.');
    const collectedAt = new Date().toISOString();
    const articles = await companyNews.transact((draft) => {
      let count = 0;
      for (const result of results) {
        const current = draft.items.find((item) => item.id === result.id);
        const merged = mergeNews(current?.articles ?? [], result.articles, new Date(collectedAt));
        count += merged.length;
        if (current) draft.update(result.id, { collectedAt, articles: merged });
        else draft.insert({ collectedAt, articles: merged }, user, result.id);
      }
      return count;
    });
    return { companies: targets.length, collected: results.length, articles, failed };
  });
}

/** 기사 한 건을 한 줄로 펼침. 종료 업체의 예전 기사는 보여주지 않음. */
async function newsList() {
  const [allCompanies, allNews] = await Promise.all([companies.all(), companyNews.all()]);
  const open = new Map(
    allCompanies.filter((item) => item.status !== 'closed').map((item) => [item.id, item.name]),
  );
  const shown = allNews.filter((news) => open.has(news.id));
  return {
    collectedAt: shown.map((news) => news.collectedAt).sort().at(-1),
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

/** 업체 삭제 때 그 업체의 뉴스도 지움. */
export function removeCompanyNews(id: string) {
  return companyNews.transact((draft) => {
    if (draft.items.some((item) => item.id === id)) draft.remove(id);
  });
}

export function registerNewsRoutes(router: Router) {
  router
    .get('/api/news', newsList)
    .post('/api/news/collect', (request: Request) => collectAll(request.user));
}

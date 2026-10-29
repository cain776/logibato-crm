import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { companies, companyNews } from './db.ts';
import { GENERAL_NEWS_ID, type NewsArticle } from './domain.ts';
import { badRequest, date, text, type Request, type Router } from './http.ts';
import { clean, httpLink } from './news.ts';
import { HttpError } from './store.ts';

// 주요 기사(기획 5.9)임. 원문 주소로 기사를 직접 등록하고(업체는 골라도 비워도 됨), 어느 기사든 주요로 표시함.

type Body = Record<string, unknown>;

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const KST_MS = 9 * 60 * 60 * 1000;
const unavailable = (message: string) => new HttpError(502, 'ARTICLE_UNAVAILABLE', message);

/** 내부망·로컬·Tailscale(100.64.0.0/10) 주소임. 서버가 사내 주소를 대신 불러오지 않게 함. */
function privateAddress(address: string): boolean {
  const value = address.toLowerCase();
  if (value.startsWith('::ffff:')) return privateAddress(value.slice(7));
  if (value.includes(':'))
    return (
      value === '::' ||
      value === '::1' ||
      value.startsWith('fc') ||
      value.startsWith('fd') ||
      value.startsWith('fe80')
    );
  const [a, b] = value.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

async function assertPublic(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host)
    ? [host]
    : (
        await lookup(host, { all: true }).catch(() => {
          throw badRequest('원문 주소의 사이트를 찾지 못했습니다. 주소를 확인해주세요.');
        })
      ).map((entry) => entry.address);
  if (!addresses.length || addresses.some(privateAddress))
    throw badRequest('내부망·로컬 주소는 불러올 수 없습니다.');
}

async function readLimited(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** 응답 헤더나 문서 앞부분의 charset으로 글자를 풂(EUC-KR 사이트 포함). 모르는 charset은 UTF-8로 읽음. */
function decode(bytes: Uint8Array, contentType: string | null) {
  const head = Buffer.from(bytes.subarray(0, 4096)).toString('latin1');
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType ?? '')?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** 원문 페이지를 받음. 넘겨주기(redirect)는 매번 주소를 다시 확인하며 세 번까지 따라감. */
async function fetchPage(link: URL) {
  let url = link;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': 'Mozilla/5.0 (Logibato CRM)', accept: 'text/html,*/*' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw unavailable('원문을 불러오지 못했습니다. 제목·요약을 직접 입력해주세요.');
    }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      const next = httpLink(new URL(location, url).href);
      if (!next) throw unavailable('원문 주소가 http(s)가 아닌 곳으로 넘어갑니다.');
      url = next;
      continue;
    }
    if (!response.ok)
      throw unavailable(`원문 응답 오류(${response.status})입니다. 제목·요약을 직접 입력해주세요.`);
    return decode(await readLimited(response), response.headers.get('content-type'));
  }
  throw unavailable('원문 주소가 너무 여러 번 넘어갑니다. 제목·요약을 직접 입력해주세요.');
}

/** 이중으로 이스케이프된 값(&amp;middot; 등)도 풂. */
const plain = (value: string | undefined) => {
  const once = clean(value);
  return /&(#x?[0-9a-f]+|[a-z]+);/i.test(once) ? clean(once) : once;
};

const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return found ? (found[1] ?? found[2]) : undefined;
};

/** meta 태그를 이름(property·name·itemprop) → 내용으로 모음. 같은 이름은 처음 값을 씀. */
function metaTags(html: string) {
  const values = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (
      attribute(tag, 'property') ??
      attribute(tag, 'name') ??
      attribute(tag, 'itemprop') ??
      ''
    ).toLowerCase();
    const content = attribute(tag, 'content');
    if (key && content && !values.has(key)) values.set(key, content);
  }
  return values;
}

const kstDate = (time: number) => new Date(time + KST_MS).toISOString().slice(0, 10);

/** 게시 일시를 한국 날짜로 바꿈. 시각이 있으면 시각대를 반영하고, 날짜만 있으면 그대로 씀. */
function toKstDate(value: string | undefined): string {
  if (!value) return '';
  const parts = /(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})/.exec(value);
  if (!parts) return '';
  if (/\d{1,2}:\d{2}/.test(value) && !Number.isNaN(Date.parse(value)))
    return kstDate(Date.parse(value));
  const day = `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`;
  return Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? '' : day;
}

/**
 * 원문 페이지에서 제목·요약·기사일자를 읽음.
 * 제목은 og:title → twitter:title → title, 요약은 og:description → description,
 * 일자는 게시 일시 메타 → JSON-LD datePublished → 화면의 날짜 칸(class에 date) 순서임.
 */
export function readArticle(html: string) {
  const meta = metaTags(html);
  const pick = (...keys: string[]) => keys.map((key) => meta.get(key)).find(Boolean);
  const dateClass =
    /<[^>]+class=["'][^"']*\bdate\b[^"']*["'][^>]*>\s*(?:<[^>]+>\s*)*([^<]{6,40})/i.exec(html)?.[1];
  return {
    title: plain(
      pick('og:title', 'twitter:title') ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1],
    ),
    summary: plain(pick('og:description', 'description', 'twitter:description')),
    publishedAt:
      toKstDate(
        pick(
          'article:published_time',
          'og:published_time',
          'datepublished',
          'pubdate',
          'publishdate',
          'date',
          'dc.date',
        ) ?? /"datePublished"\s*:\s*"([^"]+)"/.exec(html)?.[1],
      ) || toKstDate(dateClass),
  };
}

const sourceOf = (url: URL) => url.hostname.replace(/^www\./, '');

function readLink(value: unknown) {
  const link = httpLink(text(value, '원문 주소', true, 1000));
  if (!link) throw badRequest('원문 주소는 http(s)로 시작하는 주소여야 합니다.');
  return link;
}

/** 원문 주소로 제목·요약·언론사·기사일자를 채움. 값은 등록 전에 화면에서 고칠 수 있음. */
async function preview(body: Body) {
  const link = readLink(body.link);
  const found = readArticle(await fetchPage(link));
  return { link: link.href, source: sourceOf(link), ...found };
}

/** 기사 한 건을 직접 등록함. 업체를 비우면 업계 동향(GENERAL) 기사임. 주요 여부(important)를 보내지 않으면 주요로 등록함. */
async function register(body: Body, user: string) {
  const link = readLink(body.link);
  const companyId = text(body.companyId, '업체', false, 50);
  const day = date(body.publishedAt, '기사일자', true)!;
  const article: NewsArticle = {
    id: createHash('sha1').update(link.href).digest('hex').slice(0, 12),
    title: text(body.title, '기사제목', true, 300)!,
    summary: text(body.summary, '요약', false, 2000) ?? '',
    source: text(body.source, '언론사', false, 100) ?? sourceOf(link),
    publishedAt: new Date(`${day}T00:00:00+09:00`).toISOString(),
    link: link.href,
    important: body.important === false ? undefined : true,
    manual: true,
  };
  const company = companyId
    ? await companies.get(companyId).catch(() => {
        throw badRequest('선택한 업체를 찾을 수 없습니다.');
      })
    : undefined;
  const id = company?.id ?? GENERAL_NEWS_ID;
  await companyNews.transact((draft) => {
    const owner = draft.items.find((item) =>
      item.articles.some((entry) => entry.link === link.href),
    );
    if (owner)
      throw new HttpError(
        409,
        'DUPLICATE',
        '이미 등록된 기사입니다. 같은 원문 주소가 목록에 있습니다.',
      );
    const current = draft.items.find((item) => item.id === id);
    if (!current) return draft.insert({ collectedAt: '', articles: [article] }, user, id);
    return draft.update(id, {
      articles: [article, ...current.articles].sort((a, b) =>
        b.publishedAt.localeCompare(a.publishedAt),
      ),
      // 예전에 지운 같은 기사를 다시 등록하면 제외 목록에서 뺌.
      excluded: current.excluded?.filter((item) => item.link !== link.href),
    });
  });
  return { ...article, companyId: id, companyName: company?.name ?? '' };
}

/** 주요 표시를 켜고 끔. 값을 정해 보내므로 updatedAt 기준 없이 받고 없는 기사는 404임. */
function markImportant(companyId: string, articleId: string, body: Body) {
  if (typeof body.important !== 'boolean') throw badRequest('주요 여부를 보내주세요.');
  const important = body.important;
  return companyNews.transact((draft) => {
    const current = draft.items.find((item) => item.id === companyId);
    const article = current?.articles.find((item) => item.id === articleId);
    if (!current || !article)
      throw new HttpError(404, 'NOT_FOUND', '기사를 찾을 수 없습니다. 목록을 새로 불러와주세요.');
    const next = { ...article, important: important || undefined };
    draft.update(companyId, {
      articles: current.articles.map((item) => (item === article ? next : item)),
    });
    return next;
  });
}

export function registerNewsArticleRoutes(router: Router) {
  router
    .post('/api/news/preview', async (request: Request) => preview(await request.json<Body>()))
    .post('/api/news/articles', async (request: Request) =>
      register(await request.json<Body>(), request.user),
    )
    .put('/api/news/:companyId/articles/:articleId/important', async (request: Request) =>
      markImportant(request.params.companyId, request.params.articleId, await request.json<Body>()),
    );
}

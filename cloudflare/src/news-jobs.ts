import { companies, companyNews } from "../../server/src/db.ts";
import type { CompanyNews, NewsArticle } from "../../server/src/domain.ts";
import {
  readPeriod,
  fetchPage,
  type NewsPeriod,
  titleGrams,
  titleKey,
} from "../../server/src/news.ts";
import { HttpError } from "../../server/src/storage-errors.ts";
import { database } from "./d1.ts";
import { stageSQL, stageCheck } from "./store.ts";
import { newsCredentials } from "./news-config.ts";
import { Router } from "./router.ts";

type Target = { id: string; name: string };
type Job = {
  id: string;
  createdBy: string;
  from: string;
  to: string;
  phase: "fetch" | "prepare" | "within" | "similar" | "finalize" | "done";
  targets: Target[];
  index: number;
  page: number;
  preparedPage: number;
  preparedOffset: number;
  collected: string[];
  failed: { name: string; message: string }[];
  baseRevision?: number;
  collectedAt: string;
  added: number;
  removed: number;
  error?: string;
};
type SavedJob = {
  id: string;
  status: "running" | "done" | "failed";
  revision: number;
  body: string;
  updated_at: string;
};
const retention = 24 * 60 * 60 * 1000;
const sql = (statement: string, ...args: (string | number | null)[]) =>
  database()
    .prepare(statement)
    .bind(...args);
function write(statement: string, ...args: (string | number | null)[]) {
  stageSQL(sql(statement, ...args));
}
function checkpoint(
  row: SavedJob,
  job: Job,
  status: SavedJob["status"] = "running",
) {
  write(
    "INSERT INTO commit_checks(ok) VALUES(COALESCE((SELECT revision FROM news_jobs WHERE id=? AND status='running'),0)=?)",
    row.id,
    row.revision,
  );
  write(
    "UPDATE news_jobs SET status=?,revision=revision+1,body=?,updated_at=? WHERE id=?",
    status,
    JSON.stringify(job),
    new Date().toISOString(),
    row.id,
  );
  write("DELETE FROM commit_checks");
}
function result(
  job: Job,
  status = "running",
  progress?: { completed: number; total: number },
) {
  return {
    from: job.from,
    to: job.to,
    companies: job.targets.length,
    collected: job.collected.length,
    added: job.added,
    removed: job.removed,
    failed: job.failed,
    job: {
      id: job.id,
      status,
      phase: job.phase,
      completed: job.index,
      total: job.targets.length,
      progress,
    },
    error: job.error,
  };
}
async function articleProgress(
  job: Job,
  column: "within_keep" | "kept",
  processing: number,
) {
  const count = await sql(
    `SELECT count(*) AS total,coalesce(sum(${column} IS NOT NULL),0) AS completed FROM news_candidates WHERE job_id=? ${column === "kept" ? "AND within_keep=1" : ""}`,
    job.id,
  ).first<{ total: number; completed: number }>();
  if (!count) throw new Error("뉴스 처리 건수를 확인하지 못함");
  // 현재 요청의 SQL은 체크포인트와 함께 커밋되므로 이번 처리량까지 포함함.
  return {
    total: Number(count.total),
    completed: Number(count.completed) + processing,
  };
}
async function start(period: NewsPeriod, user: string) {
  await newsCredentials();
  const old = await sql(
    "SELECT * FROM news_jobs WHERE status='running'",
  ).first<SavedJob>();
  if (old && Date.parse(old.updated_at) > Date.now() - 30 * 60 * 1000)
    return result(JSON.parse(old.body));
  if (old) write("UPDATE news_jobs SET status='failed' WHERE id=?", old.id);
  const expired = new Date(Date.now() - retention).toISOString();
  write(
    "DELETE FROM news_jobs WHERE status!='running' AND updated_at<?",
    expired,
  );
  const targets = (await companies.all())
    .filter(
      (item) =>
        item.status !== "closed" && ["화주", "플랫폼"].includes(item.category),
    )
    .map(({ id, name }) => ({ id, name }));
  const existing = await sql(
    "SELECT id FROM company_news ORDER BY position",
  ).all<{ id: string }>();
  const order = new Map(
    existing.results.map((item, index) => [item.id, index]),
  );
  targets.sort(
    (a, b) =>
      (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
  const job: Job = {
    id: crypto.randomUUID(),
    createdBy: user,
    ...period,
    phase: "fetch",
    targets,
    index: 0,
    page: 0,
    preparedPage: -1,
    preparedOffset: 0,
    collected: [],
    failed: [],
    collectedAt: new Date().toISOString(),
    added: 0,
    removed: 0,
  };
  write(
    "INSERT INTO news_jobs(id,status,revision,body,updated_at) VALUES(?,'running',1,?,?)",
    job.id,
    JSON.stringify(job),
    new Date().toISOString(),
  );
  return result(job);
}
async function fetchStep(row: SavedJob, job: Job) {
  if (job.index >= job.targets.length) {
    if (job.targets.length && !job.collected.length) {
      job.error = job.failed[0]?.message ?? "뉴스를 수집하지 못했습니다.";
      checkpoint(row, job, "failed");
      return result(job, "failed");
    }
    job.phase = "prepare";
    job.index = 0;
    job.page = 0;
    checkpoint(row, job);
    return result(job);
  }
  const target = job.targets[job.index];
  try {
    const key = await newsCredentials();
    const { count, articles } = await fetchPage(
      target.name,
      job.page * 100 + 1,
      key,
    );
    const start = Date.parse(`${job.from}T00:00:00+09:00`),
      end = Date.parse(`${job.to}T00:00:00+09:00`) + 86_400_000;
    const found = articles.filter((article) => {
      const time = Date.parse(article.publishedAt);
      return time >= start && time < end;
    });
    write(
      "INSERT INTO news_job_pages(job_id,company_id,page,body) VALUES(?,?,?,?)",
      job.id,
      target.id,
      job.page,
      JSON.stringify(found),
    );
    if (!job.collected.includes(target.id)) job.collected.push(target.id);
    const recent =
      job.from >=
      new Date(Date.now() - 30 * 86_400_000 + 9 * 3_600_000)
        .toISOString()
        .slice(0, 10);
    if (count < 100 || recent || job.page >= 9) {
      job.index++;
      job.page = 0;
    } else job.page++;
  } catch (error) {
    const message = (error as Error).message;
    job.failed.push({ name: target.name, message });
    write(
      "DELETE FROM news_job_pages WHERE job_id=? AND company_id=?",
      job.id,
      target.id,
    );
    job.collected = job.collected.filter((id) => id !== target.id);
    if (
      error instanceof HttpError &&
      ["NEWS_KEY_INVALID", "NEWS_KEY_MISSING"].includes(error.code)
    ) {
      job.error = message;
      checkpoint(row, job, "failed");
      return result(job, "failed");
    }
    job.index++;
    job.page = 0;
  }
  checkpoint(row, job);
  return result(job);
}
function append(
  job: Job,
  company: Target,
  companyOrder: number,
  articles: NewsArticle[],
  old: CompanyNews | undefined,
  fresh: boolean,
  offset: number,
) {
  const excluded = new Set(
    (old?.excluded ?? []).flatMap((article) => [
      article.link,
      titleKey(article.title),
    ]),
  );
  const flags = new Map<string, { important?: boolean; manual?: boolean }>();
  for (const article of old?.articles ?? [])
    if (article.important || article.manual)
      for (const key of [article.link, titleKey(article.title)])
        flags.set(key, {
          important: article.important,
          manual: article.manual,
        });
  for (const [index, source] of articles.entries()) {
    const title = titleKey(source.title);
    if (excluded.has(source.link) || excluded.has(title)) continue;
    const flag = flags.get(source.link) ?? flags.get(title);
    const article = flag ? { ...source, ...flag } : source;
    const grams = titleGrams(article.title);
    const total = Object.values(grams).reduce((sum, count) => sum + count, 0);
    const month = new Date(Date.parse(article.publishedAt) + 9 * 3_600_000)
      .toISOString()
      .slice(0, 7);
    write(
      "INSERT INTO news_candidates(job_id,company_id,company_order,source_order,fresh,important,published_at,month,link,title_key,grams,gram_total,body) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
      job.id,
      company.id,
      companyOrder,
      offset + index,
      Number(fresh),
      Number(Boolean(article.important)),
      article.publishedAt,
      month,
      article.link,
      title,
      JSON.stringify(grams),
      total,
      JSON.stringify(article),
    );
  }
}
async function prepareStep(row: SavedJob, job: Job) {
  const revision = await sql(
    "SELECT revision FROM store_state WHERE name='company-news'",
  ).first<{
    revision: number;
  }>();
  const currentRevision = Number(revision?.revision ?? 0);
  if (job.baseRevision !== undefined && job.baseRevision !== currentRevision) {
    write("DELETE FROM news_candidates WHERE job_id=?", job.id);
    job.index = 0;
    job.preparedPage = -1;
    job.preparedOffset = 0;
    job.baseRevision = currentRevision;
    checkpoint(row, job);
    return result(job);
  }
  job.baseRevision = currentRevision;
  if (job.index >= job.targets.length) {
    job.phase = "within";
    checkpoint(row, job);
    return result(job);
  }
  const target = job.targets[job.index];
  const oldRow = await sql(
    "SELECT body FROM company_news WHERE id=?",
    target.id,
  ).first<{
    body: string;
  }>();
  const old: CompanyNews | undefined = oldRow
    ? JSON.parse(oldRow.body)
    : undefined;
  if (job.preparedPage === -1) {
    const articles = old?.articles ?? [];
    append(
      job,
      target,
      job.index,
      articles.slice(job.preparedOffset, job.preparedOffset + 20),
      old,
      false,
      job.preparedOffset,
    );
    job.preparedOffset += 20;
    if (job.preparedOffset >= articles.length) {
      job.preparedPage = 0;
      job.preparedOffset = 0;
    }
    checkpoint(row, job);
    return result(job);
  }
  const page = await sql(
    "SELECT body FROM news_job_pages WHERE job_id=? AND company_id=? AND page=?",
    job.id,
    target.id,
    job.preparedPage,
  ).first<{ body: string }>();
  if (page) {
    const articles = JSON.parse(page.body) as NewsArticle[];
    append(
      job,
      target,
      job.index,
      articles.slice(job.preparedOffset, job.preparedOffset + 20),
      old,
      true,
      job.preparedPage * 100 + job.preparedOffset,
    );
    job.preparedOffset += 20;
    if (job.preparedOffset >= articles.length) {
      job.preparedPage++;
      job.preparedOffset = 0;
    }
  } else {
    job.index++;
    job.preparedPage = -1;
    job.preparedOffset = 0;
  }
  // 위에서 읽은 뉴스 버전과 본문이 한 단계 안에서도 달라지면 체크포인트를 남기지 않음.
  stageCheck(
    sql(
      "INSERT INTO commit_checks(ok) VALUES(COALESCE((SELECT revision FROM store_state WHERE name='company-news'),0)=?)",
      currentRevision,
    ),
  );
  checkpoint(row, job);
  return result(job);
}
async function withinStep(row: SavedJob, job: Job) {
  const { results } = await sql(
    "SELECT id FROM news_candidates WHERE job_id=? AND within_keep IS NULL ORDER BY published_at DESC,fresh DESC,company_order,source_order,id LIMIT 20",
    job.id,
  ).all<{ id: number }>();
  if (!results.length) {
    job.phase = "similar";
    checkpoint(row, job);
    return result(job);
  }
  for (const candidate of results)
    write(
      `UPDATE news_candidates AS target SET within_keep=NOT EXISTS (
    SELECT 1 FROM news_candidates AS previous WHERE previous.job_id=target.job_id AND previous.company_id=target.company_id AND previous.within_keep=1 AND (previous.link=target.link OR previous.title_key=target.title_key)
  ) WHERE id=?`,
      candidate.id,
    );
  checkpoint(row, job);
  return result(
    job,
    "running",
    await articleProgress(job, "within_keep", results.length),
  );
}
async function similarStep(row: SavedJob, job: Job) {
  const { results } = await sql(
    "SELECT id FROM news_candidates WHERE job_id=? AND within_keep=1 AND kept IS NULL ORDER BY important DESC,published_at DESC,company_order,fresh DESC,source_order,id LIMIT 10",
    job.id,
  ).all<{ id: number }>();
  if (!results.length) {
    job.phase = "finalize";
    checkpoint(row, job);
    return result(job);
  }
  for (const candidate of results) {
    write(
      `UPDATE news_candidates AS target SET kept=(important=1 OR NOT (
      (gram_total=0 AND EXISTS(SELECT 1 FROM news_candidates previous WHERE previous.job_id=target.job_id AND previous.kept=1 AND previous.gram_total=0 AND previous.title_key=target.title_key))
      OR EXISTS(SELECT previous.id FROM json_each(target.grams) fresh
        JOIN news_job_grams grams ON grams.job_id=target.job_id AND grams.gram=fresh.key
        JOIN news_candidates previous ON previous.id=grams.candidate_id
        GROUP BY previous.id HAVING 2.0*SUM(min(grams.count,CAST(fresh.value AS INTEGER)))>=0.6*(target.gram_total+previous.gram_total))
    )) WHERE id=?`,
      candidate.id,
    );
    write(
      "INSERT INTO news_job_grams(job_id,candidate_id,gram,count) SELECT target.job_id,target.id,gram.key,CAST(gram.value AS INTEGER) FROM news_candidates target,json_each(target.grams) gram WHERE target.id=? AND target.kept=1",
      candidate.id,
    );
  }
  checkpoint(row, job);
  return result(
    job,
    "running",
    await articleProgress(job, "kept", results.length),
  );
}
async function finalizeStep(row: SavedJob, job: Job) {
  const currentRevision = await sql(
    "SELECT revision FROM store_state WHERE name='company-news'",
  ).first<{ revision: number }>();
  if (Number(currentRevision?.revision ?? 0) !== job.baseRevision) {
    write("DELETE FROM news_candidates WHERE job_id=?", job.id);
    job.phase = "prepare";
    job.index = 0;
    job.preparedPage = -1;
    job.preparedOffset = 0;
    job.baseRevision = undefined;
    checkpoint(row, job);
    return result(job);
  }
  const { results } = await sql(
    `SELECT company_id,body FROM (
    SELECT company_id,body,important,published_at,company_order,fresh,source_order,
      row_number() OVER (PARTITION BY company_id,month,important ORDER BY published_at DESC,fresh DESC,source_order,id) AS monthly_rank
    FROM news_candidates WHERE job_id=? AND kept=1
  ) WHERE important=1 OR monthly_rank<=5 ORDER BY company_order,published_at DESC,fresh DESC,source_order`,
    job.id,
  ).all<{ company_id: string; body: string }>();
  const groups = new Map<string, NewsArticle[]>();
  for (const item of results) {
    const list = groups.get(item.company_id) ?? [];
    list.push(JSON.parse(item.body));
    groups.set(item.company_id, list);
  }
  const existingCompanies = new Set(
    (await companies.all())
      .filter(
        (item) =>
          item.status !== "closed" &&
          ["화주", "플랫폼"].includes(item.category),
      )
      .map((item) => item.id),
  );
  await companyNews.transact((draft) => {
    for (const target of job.targets) {
      if (!existingCompanies.has(target.id)) continue;
      const current = draft.items.find((item) => item.id === target.id);
      const articles = groups.get(target.id) ?? [];
      const before = new Set(
        (current?.articles ?? []).map((article) => article.link),
      );
      const after = new Set(articles.map((article) => article.link));
      const gained = [...after].filter((link) => !before.has(link)).length;
      const lost = [...before].filter((link) => !after.has(link)).length;
      job.added += gained;
      job.removed += lost;
      if (gained || lost || job.collected.includes(target.id)) {
        const patch = {
          collectedAt: job.collectedAt,
          articles,
          excluded: current?.excluded,
        };
        if (current) draft.update(target.id, patch);
        else draft.insert(patch, job.createdBy, target.id);
      }
    }
  });
  stageCheck(
    sql(
      "INSERT INTO commit_checks(ok) VALUES(COALESCE((SELECT revision FROM store_state WHERE name='company-news'),0)=?)",
      job.baseRevision!,
    ),
  );
  job.phase = "done";
  job.index = job.targets.length;
  checkpoint(row, job, "done");
  return result(job, "done");
}
export function registerNewsJobs(router: Router) {
  router
    .post("/api/news/collect", async (request) =>
      start(readPeriod(await request.json()), request.user),
    )
    .post("/api/news/collect/:jobId/step", async (request) => {
      const row = await sql(
        "SELECT * FROM news_jobs WHERE id=?",
        request.params.jobId,
      ).first<SavedJob>();
      if (!row)
        throw new HttpError(
          404,
          "NOT_FOUND",
          "뉴스 수집 작업을 찾을 수 없습니다.",
        );
      const job = JSON.parse(row.body) as Job;
      if (row.status !== "running") return result(job, row.status);
      if (job.phase === "fetch") return fetchStep(row, job);
      if (job.phase === "prepare") return prepareStep(row, job);
      if (job.phase === "within") return withinStep(row, job);
      if (job.phase === "similar") return similarStep(row, job);
      return finalizeStep(row, job);
    });
}

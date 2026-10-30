CREATE TABLE news_jobs (
  id TEXT PRIMARY KEY, status TEXT NOT NULL, revision INTEGER NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body)), updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX news_jobs_running ON news_jobs(status) WHERE status='running';
CREATE TABLE news_job_pages (
  job_id TEXT NOT NULL REFERENCES news_jobs(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL, page INTEGER NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(job_id,company_id,page)
) STRICT;
CREATE TABLE news_candidates (
  id INTEGER PRIMARY KEY, job_id TEXT NOT NULL REFERENCES news_jobs(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL, company_order INTEGER NOT NULL, source_order INTEGER NOT NULL,
  fresh INTEGER NOT NULL, important INTEGER NOT NULL, published_at TEXT NOT NULL,
  month TEXT NOT NULL, link TEXT NOT NULL, title_key TEXT NOT NULL,
  grams TEXT NOT NULL CHECK(json_valid(grams)), gram_total INTEGER NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body)), within_keep INTEGER, kept INTEGER
) STRICT;
CREATE INDEX news_candidates_within ON news_candidates(job_id,within_keep,published_at DESC,fresh DESC,company_order,source_order);
CREATE INDEX news_candidates_global ON news_candidates(job_id,within_keep,kept,important DESC,published_at DESC,company_order,source_order);
CREATE INDEX news_candidates_link ON news_candidates(job_id,company_id,within_keep,link);
CREATE INDEX news_candidates_title ON news_candidates(job_id,company_id,within_keep,title_key);
CREATE INDEX news_candidates_zero ON news_candidates(job_id,kept,gram_total,title_key);
CREATE TABLE news_job_grams (
  job_id TEXT NOT NULL REFERENCES news_jobs(id) ON DELETE CASCADE,
  candidate_id INTEGER NOT NULL REFERENCES news_candidates(id) ON DELETE CASCADE,
  gram TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(job_id,gram,candidate_id)
) STRICT;

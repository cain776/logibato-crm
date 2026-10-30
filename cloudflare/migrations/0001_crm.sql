CREATE TABLE store_state (
      name TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('collection','document')),
      revision INTEGER NOT NULL, next_seq INTEGER, updated_at TEXT NOT NULL
    ) STRICT;

CREATE TABLE documents (
      name TEXT PRIMARY KEY REFERENCES store_state(name), body TEXT NOT NULL CHECK(json_valid(body))
    ) STRICT;

CREATE TABLE change_backups (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, stamp TEXT NOT NULL,
      body TEXT NOT NULL CHECK(json_valid(body))
    ) STRICT;

CREATE INDEX change_backups_name ON change_backups(name, id DESC);

CREATE TABLE storage_migrations (
      version INTEGER PRIMARY KEY, migrated_at TEXT NOT NULL, manifest TEXT NOT NULL
    ) STRICT;

CREATE TABLE companies (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX companies_company ON companies(company_id);

CREATE INDEX companies_updated ON companies(updated_at);

CREATE TABLE prospects (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX prospects_company ON prospects(company_id);

CREATE INDEX prospects_updated ON prospects(updated_at);

CREATE TABLE cases (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX cases_company ON cases(company_id);

CREATE INDEX cases_updated ON cases(updated_at);

CREATE TABLE activities (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX activities_company ON activities(company_id);

CREATE INDEX activities_updated ON activities(updated_at);

CREATE TABLE weekly_reports (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX weekly_reports_company ON weekly_reports(company_id);

CREATE INDEX weekly_reports_updated ON weekly_reports(updated_at);

CREATE TABLE quotes (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX quotes_company ON quotes(company_id);

CREATE INDEX quotes_updated ON quotes(updated_at);

CREATE TABLE targets (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX targets_company ON targets(company_id);

CREATE INDEX targets_updated ON targets(updated_at);

CREATE TABLE company_news (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;

CREATE INDEX company_news_company ON company_news(company_id);

CREATE INDEX company_news_updated ON company_news(updated_at);
CREATE TABLE IF NOT EXISTS commit_checks (ok INTEGER NOT NULL CONSTRAINT crm_revision_conflict CHECK(ok=1)) STRICT;

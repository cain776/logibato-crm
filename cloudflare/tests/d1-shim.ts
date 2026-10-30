import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

/** D1 batch의 전부 성공 또는 전부 롤백 동작을 SQLite로 재현함. */
export class D1Shim {
  sqlite = new DatabaseSync(":memory:");
  queries = 0;
  constructor() {
    this.sqlite.exec("PRAGMA foreign_keys=ON");
    for (const name of ["0001_crm.sql", "0002_news_jobs.sql"])
      this.sqlite.exec(
        readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"),
      );
  }
  prepare(query: string) {
    return new Statement(this, query);
  }
  async batch(statements: Statement[]) {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => statement.execute());
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}
class Statement {
  db: D1Shim;
  query: string;
  values: (string | number | null)[] = [];
  constructor(db: D1Shim, query: string) {
    this.db = db;
    this.query = query;
  }
  bind(...values: (string | number | null)[]) {
    const statement = new Statement(this.db, this.query);
    statement.values = values;
    return statement;
  }
  execute() {
    if (++this.db.queries > 50)
      throw new Error("D1 무료 요청당 50개 쿼리 제한 초과");
    const results = this.db.sqlite.prepare(this.query).all(...this.values);
    return { success: true, results, meta: {} };
  }
  async all() {
    return this.execute();
  }
  async run() {
    return this.execute();
  }
  async first(column?: string) {
    const row = this.execute().results[0];
    return row ? (column ? row[column] : row) : null;
  }
}

import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

export function sql<T>(directory: string, work: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(path.join(directory, 'crm.sqlite'), { timeout: 5000 });
  try {
    return work(db);
  } finally {
    db.close();
  }
}
export function savedDocument(directory: string, name: string): any {
  return sql(directory, (db) =>
    JSON.parse(String(db.prepare('SELECT body FROM documents WHERE name=?').get(name)!.body)),
  );
}
export function savedCollection(directory: string, name: string): any {
  if (!/^[a-z-]+$/.test(name)) throw new Error('잘못된 컬렉션 이름');
  return sql(directory, (db) => {
    const state = db.prepare('SELECT * FROM store_state WHERE name=?').get(name)!;
    return {
      collection: name,
      version: 1,
      nextSeq: state.next_seq,
      updatedAt: state.updated_at,
      items: db
        .prepare(`SELECT body FROM ${name.replaceAll('-', '_')} ORDER BY position`)
        .all()
        .map((row) => JSON.parse(String(row.body))),
    };
  });
}
export function savedBackups(directory: string, name: string): any[] {
  return sql(directory, (db) =>
    db
      .prepare('SELECT body FROM change_backups WHERE name=? ORDER BY id')
      .all(name)
      .map((row) => JSON.parse(String(row.body))),
  );
}

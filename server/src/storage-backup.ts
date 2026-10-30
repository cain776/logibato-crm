import { chmod, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { backup } from 'node:sqlite';
import { database, dataRoot } from './sqlite.ts';

let active: Promise<string> | undefined;
/** WAL을 포함한 일관된 전체 DB 사본임. 계정 해시도 포함되므로 관리자만 내려받음. */
export function backupDatabase(destination?: string): Promise<string> {
  if (!destination && active) return active;
  const work = (async () => {
    const directory = path.join(dataRoot, 'backups', 'sqlite');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const filename =
      destination ?? path.join(directory, `${stamp}-${randomUUID().slice(0, 8)}.sqlite`);
    if (existsSync(filename))
      throw new Error('백업 대상 파일이 이미 있음. 새 파일 경로를 지정해야 함');
    await mkdir(path.dirname(filename), { recursive: true });
    await backup(database(), filename);
    await chmod(filename, 0o600);
    if (!destination) {
      const old = (await readdir(directory))
        .filter((name) => name.endsWith('.sqlite'))
        .sort()
        .slice(0, -30);
      for (const name of old) await rm(path.join(directory, name));
    }
    return filename;
  })();
  if (!destination) {
    active = work;
    void work
      .finally(() => {
        active = undefined;
      })
      .catch(() => {});
  }
  return work;
}

export async function startDatabaseBackups() {
  await backupDatabase();
  const timer = setInterval(
    () => {
      void backupDatabase().catch((error) => console.error('SQLite 자동 백업 실패:', error));
    },
    24 * 60 * 60 * 1000,
  );
  timer.unref();
}

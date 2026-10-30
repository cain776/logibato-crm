import type { Base } from "./domain.ts";
import { HttpError, storageConflict } from "./storage-errors.ts";

export type FileShape<T> = {
  collection: string;
  version: 1;
  nextSeq: number;
  updatedAt: string;
  items: T[];
};
export const stamp = (previous = "") =>
  new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();

/** Node·D1에서 같은 ID 생성·수정 기준·입력 자료 보호를 사용함. */
export class Draft<T extends Base> {
  changed = false;
  private file: FileShape<T>;
  private prefix: string;
  constructor(file: FileShape<T>, prefix: string) {
    this.file = file;
    this.prefix = prefix;
  }
  get items(): readonly T[] {
    return this.file.items;
  }
  find(id: string, expectedUpdatedAt?: string): T {
    const item = this.file.items.find((entry) => entry.id === id);
    if (!item)
      throw new HttpError(404, "NOT_FOUND", `${id} 자료를 찾을 수 없습니다.`);
    if (expectedUpdatedAt && expectedUpdatedAt !== item.updatedAt)
      throw storageConflict();
    return item;
  }
  insert(values: Omit<T, keyof Base>, user: string, id?: string): T {
    const now = stamp();
    const nextId =
      id ?? `${this.prefix}-${String(this.file.nextSeq++).padStart(4, "0")}`;
    if (this.file.items.some((item) => item.id === nextId))
      throw new HttpError(409, "DUPLICATE", `${nextId} 자료가 이미 있습니다.`);
    const item = {
      ...values,
      id: nextId,
      createdAt: now,
      updatedAt: now,
      createdBy: user,
    } as T;
    this.file.items.push(item);
    this.changed = true;
    return item;
  }
  update(id: string, patch: Partial<T>, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    const { id: _id, createdAt: _c, createdBy: _b, ...rest } = patch;
    Object.assign(item, rest, { updatedAt: stamp(item.updatedAt) });
    this.changed = true;
    return item;
  }
  remove(id: string, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    this.file.items = this.file.items.filter((entry) => entry !== item);
    this.changed = true;
    return item;
  }
}

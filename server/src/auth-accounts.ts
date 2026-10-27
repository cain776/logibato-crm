import { randomUUID } from 'node:crypto';
import { settings } from './db.ts';
import type { Settings, User } from './domain.ts';
import {
  hashPassword,
  validatePassword,
  verifyPassword,
  type PasswordHash,
} from './auth-password.ts';
import { HttpError, JsonDocument, serialize } from './store.ts';

export type AuthUser = {
  id: string;
  username: string;
  userId: string;
  name: string;
  role: 'admin' | 'member';
  active: boolean;
  updatedAt: string;
  passwordSet?: boolean;
  settingsUpdatedAt?: string;
};
export type StoredAccount = Omit<AuthUser, 'name' | 'passwordSet' | 'settingsUpdatedAt'> &
  PasswordHash;
type AccountsFile = { updatedAt: string; accounts: StoredAccount[] };
type Body = Record<string, unknown>;

const accountsDocument = new JsonDocument<AccountsFile>('auth-accounts', () => ({
  updatedAt: '',
  accounts: [],
}));
const conflict = () =>
  new HttpError(409, 'CONFLICT', '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.');
const invalid = (message: string) => new HttpError(400, 'VALIDATION', message);
const lock = <T>(work: () => Promise<T>) => serialize('auth-maintenance', work);
const nextStamp = (previous = '') =>
  new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();

function username(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,49}$/.test(value.trim()))
    throw invalid('아이디는 영문·숫자·점·밑줄·하이픈으로 3~50자 입력해주세요.');
  return value.trim();
}

function role(value: unknown): AuthUser['role'] {
  if (value !== 'admin' && value !== 'member') throw invalid('계정 권한을 선택해주세요.');
  return value;
}

function linkedUser(value: unknown, users: User[]): User {
  if (typeof value !== 'string') throw invalid('연결할 담당자를 선택해주세요.');
  const found = users.find((user) => user.id === value && user.active);
  if (!found) throw invalid('사용 중인 담당자를 선택해주세요.');
  return found;
}

export const hasPassword = (account: PasswordHash) =>
  /^[a-f0-9]{32}$/.test(account.salt) && /^[a-f0-9]{128}$/.test(account.hash);

export function publicAccount(
  account: StoredAccount,
  users: User[],
  settingsUpdatedAt = '',
): AuthUser {
  const user = users.find((item) => item.id === account.userId);
  return {
    id: account.id,
    username: account.username,
    userId: account.userId,
    name: user?.name ?? account.userId,
    role: account.role,
    active: account.active && Boolean(user?.active) && hasPassword(account),
    updatedAt: account.updatedAt,
    passwordSet: hasPassword(account),
    settingsUpdatedAt,
  };
}

export async function accountState() {
  const [file, currentSettings] = await Promise.all([accountsDocument.read(), settings.read()]);
  return { file, users: currentSettings.users, currentSettings };
}

export async function setupRequired(): Promise<boolean> {
  const { file, users } = await accountState();
  return !file.accounts.some(
    (account) => account.role === 'admin' && publicAccount(account, users).active,
  );
}

export async function listAccounts(): Promise<AuthUser[]> {
  const { file, users, currentSettings } = await accountState();
  return file.accounts.map((account) => publicAccount(account, users, currentSettings.updatedAt));
}

export async function resolveAccount(id: string): Promise<AuthUser | undefined> {
  const { file, users, currentSettings } = await accountState();
  const account = file.accounts.find((item) => item.id === id);
  const result = account && publicAccount(account, users, currentSettings.updatedAt);
  return result?.active ? result : undefined;
}

export async function authenticate(
  usernameInput: unknown,
  passwordInput: unknown,
): Promise<AuthUser> {
  if (
    typeof usernameInput !== 'string' ||
    usernameInput.trim().length > 50 ||
    typeof passwordInput !== 'string' ||
    !passwordInput ||
    [...passwordInput].length > 128
  )
    throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호를 확인해주세요.');
  const { file, users, currentSettings } = await accountState();
  const account = file.accounts.find(
    (item) => item.username.toLowerCase() === usernameInput.trim().toLowerCase(),
  );
  const matched = await verifyPassword(passwordInput, account);
  const user = account && publicAccount(account, users, currentSettings.updatedAt);
  if (!matched || !user?.active)
    throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호를 확인해주세요.');
  return user;
}

function assertAvailable(accounts: StoredAccount[], login: string, userId: string, id?: string) {
  if (
    accounts.some((item) => item.id !== id && item.username.toLowerCase() === login.toLowerCase())
  )
    throw new HttpError(409, 'DUPLICATE_USERNAME', '이미 사용 중인 아이디입니다.');
  if (accounts.some((item) => item.id !== id && item.userId === userId))
    throw new HttpError(409, 'DUPLICATE_USER', '이 담당자에게 연결된 계정이 이미 있습니다.');
}

function assertAdminRemains(accounts: StoredAccount[], users: User[]) {
  if (!accounts.some((item) => item.role === 'admin' && publicAccount(item, users).active))
    throw invalid('사용 중인 관리자 계정을 한 개 이상 유지해주세요.');
}

/** 본문을 기다리는 동안 세션이 폐기되었을 수 있으므로 쓰기 큐 안에서 다시 확인함. */
function freshActor(
  file: AccountsFile,
  users: User[],
  actor: AuthUser,
  adminOnly = true,
): StoredAccount {
  const current = file.accounts.find((item) => item.id === actor.id);
  if (
    !current ||
    !publicAccount(current, users).active ||
    current.updatedAt !== actor.updatedAt ||
    current.userId !== actor.userId
  )
    throw new HttpError(401, 'UNAUTHENTICATED', '다시 로그인해주세요.');
  if (adminOnly && current.role !== 'admin')
    throw new HttpError(403, 'FORBIDDEN', '관리자만 사용할 수 있습니다.');
  return current;
}

function accountName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 50)
    throw invalid('이름은 1~50자로 입력해주세요.');
  return value.trim();
}

function nextUserId(users: User[]): string {
  let sequence =
    Math.max(
      0,
      ...users
        .map((user) => /^US-(\d+)$/.exec(user.id))
        .map((match) => (match ? Number(match[1]) : 0)),
    ) + 1;
  while (users.some((user) => user.id === `US-${String(sequence).padStart(2, '0')}`)) sequence += 1;
  return `US-${String(sequence).padStart(2, '0')}`;
}

function activeValue(value: unknown, fallback?: boolean): boolean {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'boolean') throw invalid('계정 사용 여부를 선택해주세요.');
  return value;
}

/** 담당자 저장 후 계정 저장이 실패하면 담당자를 되돌림. 복구 실패도 명시적으로 보고함. */
async function saveAccountChanges(
  accounts: StoredAccount[],
  users: User[],
  previous: Settings,
  file: AccountsFile,
) {
  let savedSettings: Settings | undefined;
  if (JSON.stringify(users) !== JSON.stringify(previous.users))
    savedSettings = await settings.replace({ users }, previous.updatedAt || undefined);
  try {
    await accountsDocument.replace({ accounts }, file.updatedAt || undefined);
  } catch (failure) {
    if (savedSettings) {
      try {
        await settings.replace({ users: previous.users }, savedSettings.updatedAt);
      } catch (rollbackFailure) {
        console.error('계정 저장 실패:', failure, '담당자 복구 실패:', rollbackFailure);
        throw new HttpError(
          500,
          'ACCOUNT_ROLLBACK_FAILED',
          '계정 저장과 담당자 복구에 실패했습니다. 관리자에게 확인해주세요.',
        );
      }
    }
    throw failure;
  }
  return savedSettings?.updatedAt ?? previous.updatedAt;
}

/** 로컬 초기 관리자 생성과 관리자 화면의 계정 생성을 같은 저장 경로로 처리함. */
async function insertAccount(body: Body, initial: boolean, actor?: AuthUser): Promise<AuthUser> {
  return lock(async () => {
    const { file, users, currentSettings } = await accountState();
    if (!initial) {
      if (!actor) throw new HttpError(401, 'UNAUTHENTICATED', '다시 로그인해주세요.');
      freshActor(file, users, actor);
    }
    if (
      initial &&
      file.accounts.some((item) => item.role === 'admin' && publicAccount(item, users).active)
    )
      throw invalid('이미 관리자 계정이 있습니다. 로그인 후 계정 관리에서 추가해주세요.');
    const login = username(body.username);
    const named = !initial && body.name !== undefined && body.userId === undefined;
    const user: User = named
      ? { id: nextUserId(users), name: accountName(body.name), active: true }
      : linkedUser(body.userId, users);
    assertAvailable(file.accounts, login, user.id);
    const password =
      named && (body.password === undefined || body.password === '')
        ? { salt: '', hash: '' }
        : await hashPassword(validatePassword(body.password));
    const active = initial ? true : activeValue(body.active, hasPassword(password));
    if (active && !hasPassword(password))
      throw invalid('비밀번호를 설정한 뒤 계정을 사용으로 변경해주세요.');
    const account: StoredAccount = {
      id: `AU-${randomUUID()}`,
      username: login,
      userId: user.id,
      role: initial ? 'admin' : role(body.role),
      active,
      updatedAt: nextStamp(),
      ...password,
    };
    const nextUsers = named
      ? [...users, { ...user, active: hasPassword(password) ? active : user.active }]
      : users;
    const settingsStamp = await saveAccountChanges(
      [...file.accounts, account],
      nextUsers,
      currentSettings,
      file,
    );
    return publicAccount(account, nextUsers, settingsStamp);
  });
}

export const createAccount = (body: Body, actor: AuthUser) => insertAccount(body, false, actor);
export const createInitialAdmin = (body: { username: string; password: string; userId: string }) =>
  insertAccount(body, true);

export async function updateAccount(id: string, body: Body, actor: AuthUser): Promise<AuthUser> {
  return lock(async () => {
    const { file, users, currentSettings } = await accountState();
    freshActor(file, users, actor);
    const current = file.accounts.find((item) => item.id === id);
    if (!current) throw new HttpError(404, 'NOT_FOUND', '계정을 찾을 수 없습니다.');
    if (!body.updatedAt || body.updatedAt !== current.updatedAt) throw conflict();
    // 기존 클라이언트의 userId 기반 요청은 이름 변경 없이 호환함.
    const named = body.name !== undefined && body.userId === undefined;
    if (
      named &&
      (typeof body.settingsUpdatedAt !== 'string' ||
        body.settingsUpdatedAt !== currentSettings.updatedAt)
    )
      throw conflict();
    if (body.userId !== undefined && body.userId !== current.userId)
      throw invalid('계정에 연결된 담당자는 변경할 수 없습니다.');
    const login = username(body.username);
    const user = named
      ? users.find((item) => item.id === current.userId)
      : linkedUser(body.userId, users);
    if (!user) throw invalid('계정에 연결된 담당자를 찾을 수 없습니다.');
    const name = named ? accountName(body.name) : user.name;
    const nextRole = role(body.role);
    const active = activeValue(body.active);
    if (id === actor.id && (!active || nextRole !== 'admin' || user.id !== actor.userId))
      throw invalid('현재 로그인한 관리자의 담당자·권한·사용 여부는 변경할 수 없습니다.');
    assertAvailable(file.accounts, login, user.id, id);
    const password =
      body.password === undefined || body.password === ''
        ? { salt: current.salt, hash: current.hash }
        : await hashPassword(validatePassword(body.password));
    if (active && !hasPassword(password))
      throw invalid('비밀번호를 설정한 뒤 계정을 사용으로 변경해주세요.');
    const next: StoredAccount = {
      ...current,
      username: login,
      userId: user.id,
      role: nextRole,
      active,
      ...password,
      updatedAt: nextStamp(current.updatedAt),
    };
    const accounts = file.accounts.map((item) => (item.id === id ? next : item));
    const nextUsers = named
      ? users.map((item) =>
          item.id === user.id
            ? { ...item, name, active: hasPassword(password) ? active : item.active }
            : item,
        )
      : users;
    assertAdminRemains(accounts, nextUsers);
    const settingsStamp = await saveAccountChanges(accounts, nextUsers, currentSettings, file);
    return publicAccount(next, nextUsers, settingsStamp);
  });
}

export async function changeOwnPassword(actor: AuthUser, body: Body): Promise<AuthUser> {
  return lock(async () => {
    const { file, users, currentSettings } = await accountState();
    const current = freshActor(file, users, actor, false);
    if (!body.updatedAt || body.updatedAt !== current.updatedAt) throw conflict();
    if (
      typeof body.currentPassword !== 'string' ||
      [...body.currentPassword].length > 128 ||
      !(await verifyPassword(body.currentPassword, current))
    )
      throw invalid('현재 비밀번호를 확인해주세요.');
    const password = await hashPassword(validatePassword(body.password));
    const next = { ...current, ...password, updatedAt: nextStamp(current.updatedAt) };
    await accountsDocument.replace(
      { accounts: file.accounts.map((item) => (item.id === current.id ? next : item)) },
      file.updatedAt,
    );
    return publicAccount(next, users, currentSettings.updatedAt);
  });
}

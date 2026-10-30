import { settings } from "../../server/src/db.ts";
import { text, oneOf, badRequest } from "../../server/src/http.ts";
import { HttpError, storageConflict } from "../../server/src/storage-errors.ts";
import { stamp } from "../../server/src/store-draft.ts";
import type { AuthUser } from "../../server/src/auth-accounts.ts";
import { StoredDocument } from "./store.ts";

type RecordAccount = Omit<
  AuthUser,
  "name" | "passwordSet" | "settingsUpdatedAt"
> & {
  email?: string;
};
export type AccessAccount = AuthUser & { email?: string };
const accounts = new StoredDocument<{
  updatedAt: string;
  accounts: RecordAccount[];
}>("auth-accounts", () => ({ updatedAt: "", accounts: [] }));
async function state() {
  const [file, currentSettings] = await Promise.all([
    accounts.read(),
    settings.read(),
  ]);
  return { file, currentSettings };
}
function publicAccount(
  account: RecordAccount,
  current: Awaited<ReturnType<typeof settings.read>>,
): AccessAccount {
  const user = current.users.find((user) => user.id === account.userId);
  return {
    id: account.id,
    username: account.username,
    userId: account.userId,
    name: user?.name ?? account.userId,
    role: account.role,
    active: account.active && Boolean(user?.active),
    updatedAt: account.updatedAt,
    settingsUpdatedAt: current.updatedAt,
    email: account.email,
    passwordSet: true,
  };
}
export async function accountForEmail(email: string) {
  const { file, currentSettings } = await state();
  const account = file.accounts.find(
    (item) => item.email?.toLowerCase() === email,
  );
  return account && publicAccount(account, currentSettings).active
    ? publicAccount(account, currentSettings)
    : undefined;
}
export async function listAccounts() {
  const { file, currentSettings } = await state();
  return file.accounts.map((account) =>
    publicAccount(account, currentSettings),
  );
}
export async function saveAccount(
  id: string | undefined,
  body: Record<string, unknown>,
  actor: AccessAccount,
) {
  const { file, currentSettings } = await state();
  const fresh = file.accounts.find((account) => account.id === actor.id);
  if (
    !fresh ||
    fresh.updatedAt !== actor.updatedAt ||
    fresh.role !== "admin" ||
    !fresh.active
  )
    throw new HttpError(
      403,
      "FORBIDDEN",
      "계정 관리 권한을 다시 확인해주세요.",
    );
  const current = id
    ? file.accounts.find((account) => account.id === id)
    : undefined;
  if (id && !current)
    throw new HttpError(404, "NOT_FOUND", "계정을 찾을 수 없습니다.");
  if (
    current &&
    (body.updatedAt !== current.updatedAt ||
      body.settingsUpdatedAt !== currentSettings.updatedAt)
  )
    throw storageConflict();
  const username = text(body.username, "계정", true, 50)!;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,49}$/.test(username))
    throw badRequest(
      "계정은 영문·숫자·점·밑줄·하이픈으로 3~50자 입력해주세요.",
    );
  const name = text(body.name, "이름", true, 50)!;
  const email = text(body.email, "로그인 이메일", false, 254)?.toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw badRequest("이메일 주소를 확인해주세요.");
  const role = oneOf(body.role, ["admin", "member"] as const, "권한", true)!;
  if (typeof body.active !== "boolean")
    throw badRequest("사용 여부를 선택해주세요.");
  const active = body.active;
  if (active && !email)
    throw badRequest("계정을 사용하려면 로그인 이메일을 연결해주세요.");
  if (
    file.accounts.some(
      (item) =>
        item.id !== id &&
        (item.username.toLowerCase() === username.toLowerCase() ||
          (email && item.email?.toLowerCase() === email)),
    )
  )
    throw badRequest("이미 사용 중인 계정 또는 이메일입니다.");
  if (id === actor.id && (!active || role !== "admin" || email !== actor.email))
    throw badRequest(
      "현재 관리자의 이메일·권한·사용 여부는 다른 관리자가 변경해야 합니다.",
    );
  const userId =
    current?.userId ??
    `US-${String(Math.max(0, ...currentSettings.users.map((user) => Number(user.id.replace(/^US-/, "")) || 0)) + 1).padStart(2, "0")}`;
  const users = currentSettings.users.map((user) =>
    user.id === userId ? { ...user, name, active } : user,
  );
  if (!current) users.push({ id: userId, name, active });
  const savedSettings = await settings.replace(
    { users },
    currentSettings.updatedAt || undefined,
  );
  const account: RecordAccount = {
    id: current?.id ?? `AU-${crypto.randomUUID()}`,
    username,
    userId,
    email,
    role,
    active,
    updatedAt: stamp(current?.updatedAt),
  };
  const next = current
    ? file.accounts.map((item) => (item.id === id ? account : item))
    : [...file.accounts, account];
  await accounts.replace({ accounts: next }, file.updatedAt || undefined);
  return publicAccount(account, savedSettings);
}

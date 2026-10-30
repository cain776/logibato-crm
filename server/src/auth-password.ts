import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { HttpError } from '#crm-store';

const SCRYPT_OPTIONS = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
let running = 0;

export type PasswordHash = { salt: string; hash: string };

/** 비밀번호는 자르거나 공백을 제거하지 않음. */
export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || [...value].length < 4 || [...value].length > 128)
    throw new HttpError(400, 'VALIDATION', '비밀번호는 4~128자로 입력해주세요.');
  return value;
}

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  // scrypt 한 작업에 약 128MiB를 사용하므로 동시에 두 작업만 허용함.
  if (running >= 2)
    throw new HttpError(429, 'AUTH_BUSY', '로그인 요청이 많습니다. 잠시 후 다시 시도해주세요.');
  running += 1;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, SCRYPT_OPTIONS, (error, result) => {
        if (error) reject(error);
        else resolve(result);
      });
    });
  } finally {
    running -= 1;
  }
}

/** OWASP scrypt 권장 비용(N=2^17, r=8, p=1)과 계정별 난수 salt를 사용함. */
export async function hashPassword(password: string): Promise<PasswordHash> {
  validatePassword(password);
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

/** 없는 계정도 같은 비용의 해시를 계산해 계정 존재 여부를 감추는 데 도움을 줌. */
export async function verifyPassword(password: string, saved?: PasswordHash): Promise<boolean> {
  const valid = saved && /^[a-f0-9]{32}$/.test(saved.salt) && /^[a-f0-9]{128}$/.test(saved.hash);
  const salt = valid ? Buffer.from(saved.salt, 'hex') : Buffer.alloc(16);
  const expected = valid ? Buffer.from(saved.hash, 'hex') : Buffer.alloc(64);
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected) && Boolean(valid);
}

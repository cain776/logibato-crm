import { createHash, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { currentRuntime } from "./runtime.ts";
import { HttpError } from "../../server/src/storage-errors.ts";
import { accountForEmail, type AccessAccount } from "./accounts.ts";

type Identity = { email: string; csrfToken: string };
type AccessContext = {
  access?: {
    aud: string;
    getIdentity(): Promise<{ email?: string } | undefined>;
  };
};
let certificates:
  { issuer: string; expires: number; keys: JsonWebKey[] } | undefined;
const denied = () =>
  new HttpError(
    401,
    "ACCESS_REQUIRED",
    "Cloudflare Access로 다시 로그인해주세요.",
  );
const parsePart = (value: string) =>
  JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
async function keys(issuer: string, force = false) {
  if (
    !force &&
    certificates?.issuer === issuer &&
    certificates.expires > Date.now()
  )
    return certificates.keys;
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok)
    throw new HttpError(
      503,
      "ACCESS_UNAVAILABLE",
      "로그인 인증서를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.",
    );
  const body = (await response.json()) as { keys?: JsonWebKey[] };
  if (!Array.isArray(body.keys))
    throw new Error("Access 공개 키 응답 형식 오류");
  certificates = { issuer, expires: Date.now() + 300_000, keys: body.keys };
  return body.keys;
}
/** 이메일 헤더를 신뢰하지 않고 Access 서명·발급자·대상 앱·만료를 검증함. */
export async function verifyAccessToken(
  token: string,
  issuer: string,
  audience: string,
): Promise<string> {
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 32_768) throw denied();
  let header: any, payload: any;
  try {
    header = parsePart(parts[0]);
    payload = parsePart(parts[1]);
  } catch {
    throw denied();
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw denied();
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const now = Date.now() / 1000;
  if (
    payload.iss !== issuer ||
    !audiences.includes(audience) ||
    typeof payload.exp !== "number" ||
    payload.exp <= now ||
    (typeof payload.nbf === "number" && payload.nbf > now + 30) ||
    typeof payload.email !== "string"
  )
    throw denied();
  let jwk = (await keys(issuer)).find(
    (key) => (key as JsonWebKey & { kid?: string }).kid === header.kid,
  );
  if (!jwk)
    jwk = (await keys(issuer, true)).find(
      (key) => (key as JsonWebKey & { kid?: string }).kid === header.kid,
    );
  if (!jwk) throw denied();
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    Buffer.from(parts[2], "base64url"),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw denied();
  return payload.email.trim().toLowerCase();
}
export async function identity(
  request: Request,
  context: AccessContext,
): Promise<Identity> {
  const env = currentRuntime().env;
  const token = request.headers.get("cf-access-jwt-assertion");
  let email: string;
  if (context.access?.aud === env.ACCESS_AUD) {
    const trusted = await context.access.getIdentity();
    if (!trusted?.email) throw denied();
    email = trusted.email.trim().toLowerCase();
  } else {
    if (!token) throw denied();
    email = await verifyAccessToken(token, env.ACCESS_ISSUER, env.ACCESS_AUD);
  }
  // 브라우저가 읽지 못하는 인증 토큰에 연결된 값임. API 응답으로만 전달함.
  const csrfToken = createHash("sha256")
    .update(token ?? `${env.ACCESS_AUD}:${email}`)
    .digest("base64url");
  const value = { email, csrfToken };
  currentRuntime().identity = value;
  return value;
}
export function assertMutation(request: Request, expected: string) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    (site && site !== "same-origin" && site !== "none")
  )
    throw new HttpError(403, "CSRF", "같은 사이트에서 다시 요청해주세요.");
  const actual = request.headers.get("x-csrf-token") ?? "";
  const actualBytes = Buffer.from(actual),
    expectedBytes = Buffer.from(expected);
  if (
    actualBytes.length !== expectedBytes.length ||
    !timingSafeEqual(actualBytes, expectedBytes)
  )
    throw new HttpError(403, "CSRF", "화면을 새로고침한 뒤 다시 시도해주세요.");
}
export async function authorize(
  request: Request,
  context: AccessContext,
): Promise<AccessAccount> {
  const value = await identity(request, context);
  assertMutation(request, value.csrfToken);
  const account = await accountForEmail(value.email);
  if (!account)
    throw new HttpError(
      403,
      "ACCOUNT_NOT_ALLOWED",
      "이 이메일에 연결된 CRM 계정이 없거나 사용이 중지되었습니다. 관리자에게 확인해주세요.",
    );
  return account;
}

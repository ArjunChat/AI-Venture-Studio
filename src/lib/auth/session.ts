import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { getEnv } from "@/lib/config/env";

export const SESSION_COOKIE = "vos_session";
export const ORG_COOKIE = "vos_org";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

let secretKey: Uint8Array | null = null;

/**
 * Local-auth signing key. Uses SESSION_SECRET when set; in development only,
 * falls back to a random secret persisted under .data/ (git-ignored).
 */
function getSecret(): Uint8Array {
  if (secretKey) return secretKey;
  const env = getEnv();
  let secret = env.SESSION_SECRET;
  if (!secret) {
    if (env.NODE_ENV === "production") throw new Error("SESSION_SECRET is required in production.");
    const file = path.resolve(process.cwd(), ".data", "session-secret");
    if (existsSync(file)) secret = readFileSync(file, "utf8").trim();
    else {
      mkdirSync(path.dirname(file), { recursive: true });
      secret = randomBytes(48).toString("base64url");
      writeFileSync(file, secret, { mode: 0o600 });
      console.warn("[auth] SESSION_SECRET not set — generated a development secret in .data/session-secret");
    }
  }
  secretKey = new TextEncoder().encode(secret);
  return secretKey;
}

export async function createSessionToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setIssuer("ventureos")
    .setAudience("ventureos-web")
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
      issuer: "ventureos",
      audience: "ventureos-web",
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

/**
 * Short-lived bearer token for programmatic API access in local-auth mode
 * (e.g. the Python agent runtime). Distinct audience: a web session cookie
 * cannot be replayed as an API token and vice versa.
 */
export const API_TOKEN_TTL_SECONDS = 60 * 60;

export async function createApiToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setIssuer("ventureos")
    .setAudience("ventureos-api")
    .setExpirationTime(`${API_TOKEN_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifyApiToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"], issuer: "ventureos", audience: "ventureos-api" });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

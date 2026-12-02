// `auth generate` cannot load this file while the server-only import is present.
// Remove it only for that command, then restore it.
import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import { db } from "@/db";
import * as authSchema from "@/db/schema/auth";
import { getEnv } from "@/lib/env";

const env = getEnv();
const authOrigin = new URL(env.BETTER_AUTH_URL).origin;

/**
 * The Next.js server never sets BOOTSTRAP_SIGN_UP, so public sign-up stays
 * off. The seed sets that flag only in its own process, after it has refused
 * production and a non-local database. Production ignores the flag.
 */
function isSignUpDisabled(): boolean {
  if (process.env.NODE_ENV === "production") {
    return true;
  }

  return process.env.BOOTSTRAP_SIGN_UP !== "1";
}

/**
 * Dev binds to 127.0.0.1 while BETTER_AUTH_URL uses localhost. Both names are
 * this machine. Production trusts only the configured origin.
 */
function trustedAuthOrigins(origin: string): string[] {
  const origins = [origin];
  if (process.env.NODE_ENV === "production") {
    return origins;
  }
  const url = new URL(origin);
  const alias = url.hostname === "localhost" ? "127.0.0.1" : url.hostname === "127.0.0.1" ? "localhost" : null;
  if (alias === null) {
    return origins;
  }
  origins.push(`${url.protocol}//${alias}${url.port.length > 0 ? `:${url.port}` : ""}`);
  return origins;
}

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: trustedAuthOrigins(authOrigin),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: authSchema,
  }),
  advanced: {
    database: {
      joins: true,
    },
    // Ignore client-supplied IP headers until a reverse proxy is configured.
    // Otherwise each forged X-Forwarded-For value gets its own rate-limit bucket.
    ipAddress: {
      ipAddressHeaders: [],
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: isSignUpDisabled(),
    minPasswordLength: 12,
  },
  rateLimit: {
    enabled: true,
    storage: "memory",
    customRules: {
      "/sign-in/email": {
        window: 10,
        max: 3,
      },
      "/sign-up/email": {
        window: 10,
        max: 3,
      },
    },
  },
  plugins: [nextCookies()],
});

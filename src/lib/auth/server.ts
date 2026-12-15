import "server-only";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { twoFactor } from "better-auth/plugins/two-factor";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";
import { waitUntil } from "@vercel/functions";
import { isOwner } from "./steps";
import { sendResetEmail } from "./email";
import { STUDIO_SCHEMA } from "@/lib/studio/schema";

/**
 * The studio's own login, stored in its own Neon Postgres database.
 * One account only (OWNER_EMAIL). Sign-up is off; the owner's account is made
 * the first time they ask for a set-password email. After the password, an
 * authenticator app (TOTP) is required before any studio page opens.
 */
const databaseUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;

function baseURL() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

/** One small pool for the whole app (login tables and studio tables live in the same Neon database). */
export const pool = new Pool({ connectionString: databaseUrl, max: 3 });

const options = {
  appName: "Faceless Studio",
  baseURL: baseURL(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 30,
    sendResetPassword: async ({ user, url }) => {
      if (!isOwner(user.email)) return;
      await sendResetEmail(user.email, url);
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
  // Emails are sent after the response; waitUntil keeps the Vercel function alive until they go out.
  advanced: { backgroundTasks: { handler: waitUntil } },
  rateLimit: { enabled: true, window: 60, max: 20 },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!isOwner(user.email)) throw new APIError("FORBIDDEN", { message: "Not allowed" });
          return { data: user };
        },
      },
    },
  },
  plugins: [
    twoFactor({ issuer: "Faceless Studio", backupCodeOptions: { amount: 8 } }),
    nextCookies(),
  ],
} satisfies BetterAuthOptions;

export const auth = betterAuth(options);

let ready: Promise<void> | null = null;
/** Creates the login tables in Neon the first time (and adds any new columns after an upgrade). */
export function ensureDb() {
  ready ??= (async () => {
    const { runMigrations } = await getMigrations(options);
    await runMigrations();
    await pool.query(STUDIO_SCHEMA);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export function configured() {
  return !!(databaseUrl && process.env.BETTER_AUTH_SECRET && process.env.OWNER_EMAIL);
}

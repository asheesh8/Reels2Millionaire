import { toNextJsHandler } from "better-auth/next-js";
import { auth, ensureDb } from "@/lib/auth/server";

const handler = toNextJsHandler(auth);

export async function GET(req: Request) {
  await ensureDb();
  return handler.GET(req);
}
export async function POST(req: Request) {
  await ensureDb();
  return handler.POST(req);
}

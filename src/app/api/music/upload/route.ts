import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { auth, ensureDb } from "@/lib/auth/server";
import { isOwner } from "@/lib/auth/steps";

/**
 * Hands the browser a short-lived token to upload a song straight to private
 * storage (songs are bigger than a normal request allows). Owner only.
 */
export const dynamic = "force-dynamic";

const AUDIO = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/flac", "audio/ogg"];

export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        await ensureDb();
        const s = await auth.api.getSession({ headers: await headers() });
        const u = s?.user as { email?: string; twoFactorEnabled?: boolean } | undefined;
        if (!u || !isOwner(u.email) || !u.twoFactorEnabled) throw new Error("Not signed in");
        if (!/^studio\/music\/[A-Za-z0-9][\w\-. ]{0,150}$/.test(pathname) || pathname.includes("..")) throw new Error("Bad file name");
        return { allowedContentTypes: AUDIO, maximumSizeInBytes: 60 * 1024 * 1024, addRandomSuffix: true };
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

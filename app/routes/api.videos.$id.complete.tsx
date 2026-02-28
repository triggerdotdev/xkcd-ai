import type { Route } from "./+types/api.videos.$id.complete";
import { db } from "~/lib/db.server";
import { videos } from "~/lib/schema.server";
import { eq } from "drizzle-orm";

export async function action({ request, params }: Route.ActionArgs) {
  // Verify webhook secret
  const secret = request.headers.get("x-webhook-secret");
  if (secret !== process.env.WEBHOOK_SECRET) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const videoId = params.id;
  const body = await request.json() as {
    videoUrl?: string;
    error?: string;
    status: "completed" | "failed";
  };

  if (body.status === "completed" && body.videoUrl) {
    await db
      .update(videos)
      .set({
        status: "completed",
        videoUrl: body.videoUrl,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(videos.id, videoId));
  } else {
    await db
      .update(videos)
      .set({
        status: "failed",
        errorMessage: body.error ?? "Unknown error",
        updatedAt: new Date().toISOString(),
      })
      .where(eq(videos.id, videoId));
  }

  return Response.json({ ok: true });
}

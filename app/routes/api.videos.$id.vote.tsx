import type { Route } from "./+types/api.videos.$id.vote";
import { db } from "~/lib/db.server";
import { videos } from "~/lib/schema.server";
import { eq, sql } from "drizzle-orm";

export async function action({ params }: Route.ActionArgs) {
  const videoId = params.id;

  await db
    .update(videos)
    .set({
      thumbsUp: sql`${videos.thumbsUp} + 1`,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(videos.id, videoId));

  return Response.json({ ok: true });
}

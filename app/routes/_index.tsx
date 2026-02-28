import { ThumbsUp } from "lucide-react";
import { Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/_index";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { db } from "~/lib/db.server";
import { parseComicInput } from "~/lib/xkcd.server";
import { videos } from "~/lib/schema.server";
import { desc, eq } from "drizzle-orm";
import { getThemeLabel } from "~/lib/themes";

export function meta() {
  return [
    { title: "xkcd AI — Comic Video Generator" },
    {
      name: "description",
      content: "Turn xkcd comics into AI-generated themed videos",
    },
  ];
}

export async function loader() {
  const topVideos = await db
    .select()
    .from(videos)
    .where(eq(videos.status, "completed"))
    .orderBy(desc(videos.thumbsUp))
    .limit(20);

  return { topVideos };
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const input = String(formData.get("comic") ?? "").trim();

  const comicId = parseComicInput(input);
  if (!comicId || comicId < 1) {
    return { error: "Please enter a valid xkcd comic number or URL." };
  }

  return redirect(`/comic/${comicId}`);
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
  const { topVideos } = loaderData;
  const navigation = useNavigation();
  const isNavigating = navigation.state !== "idle";

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <div className="flex flex-col items-center justify-center px-4 py-20 text-center">
        <h1 className="text-5xl font-bold tracking-tight mb-3">xkcd AI</h1>
        <p className="text-muted-foreground text-lg mb-10 max-w-md">
          Transform your favourite xkcd comics into AI-generated themed videos
        </p>

        <Form method="post" className="w-full max-w-lg flex gap-2">
          <Input
            name="comic"
            type="text"
            placeholder="Enter a comic number or xkcd URL…"
            className="flex-1 h-12 text-base"
            autoFocus
          />
          <Button
            type="submit"
            size="lg"
            disabled={isNavigating}
            className="shrink-0"
          >
            {isNavigating ? "Loading…" : "Go"}
          </Button>
        </Form>

        <p className="text-xs text-muted-foreground mt-3">
          Try{" "}
          {[353, 927, 1481, 2173].map((num, i) => (
            <span key={num}>
              {i > 0 && ", "}
              <Link
                to={`/comic/${num}`}
                className="underline underline-offset-2"
              >
                #{num}
              </Link>
            </span>
          ))}
        </p>
      </div>

      {/* Top Videos */}
      {topVideos.length > 0 && (
        <div className="px-4 pb-16 max-w-7xl mx-auto">
          <h2 className="text-2xl font-semibold mb-6">Top Videos</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {topVideos.map((video) => (
              <TopVideoCard key={video.id} video={video} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TopVideoCard({
  video,
}: {
  video: {
    id: string;
    comicId: number;
    comicTitle: string;
    theme: string;
    videoUrl: string | null;
    thumbsUp: number;
  };
}) {
  return (
    <Link to={`/comic/${video.comicId}`} className="group block">
      <div className="rounded-lg border bg-card overflow-hidden hover:shadow-md transition-shadow">
        {video.videoUrl && (
          <div className="aspect-video bg-black">
            <video
              src={video.videoUrl}
              className="w-full h-full object-cover"
              muted
              loop
              playsInline
              onMouseEnter={(e) => e.currentTarget.play()}
              onMouseLeave={(e) => {
                e.currentTarget.pause();
                e.currentTarget.currentTime = 0;
              }}
            />
          </div>
        )}
        <div className="p-3">
          <p className="font-medium text-sm truncate">
            #{video.comicId} — {video.comicTitle}
          </p>
          <div className="flex items-center justify-between mt-1">
            <span className="text-xs text-muted-foreground">
              {getThemeLabel(video.theme)}
            </span>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <ThumbsUp className="h-3 w-3" />
              {video.thumbsUp}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

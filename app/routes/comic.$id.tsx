import { ThumbsUp, Loader2, Film } from "lucide-react";
import { useEffect, useState } from "react";
import { Form, redirect, useSubmit } from "react-router";
import type { Route } from "./+types/comic.$id";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Badge } from "~/components/ui/badge";
import { db } from "~/lib/db.server";
import { videos } from "~/lib/schema.server";
import { getComic, parseComicInput } from "~/lib/xkcd.server";
import { THEMES, getThemeLabel } from "~/lib/themes";
import { desc, eq } from "drizzle-orm";
import { tasks, auth } from "@trigger.dev/sdk/v3";
import type { generateVideo } from "../../trigger/video-generation";
import { useRealtimeRun } from "@trigger.dev/react-hooks";

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "xkcd AI" }];
  return [
    { title: `xkcd #${data.comic.num} — ${data.comic.title} | xkcd AI` },
  ];
}

export async function loader({ params }: Route.LoaderArgs) {
  const comicId = parseInt(params.id, 10);
  if (isNaN(comicId) || comicId < 1) {
    throw new Response("Invalid comic ID", { status: 400 });
  }

  const [comic, comicVideos] = await Promise.all([
    getComic(comicId),
    db
      .select()
      .from(videos)
      .where(eq(videos.comicId, comicId))
      .orderBy(desc(videos.thumbsUp)),
  ]);

  return { comic, videos: comicVideos };
}

export async function action({ request, params }: Route.ActionArgs) {
  const comicId = parseInt(params.id, 10);
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  // Navigate to a different comic
  if (intent === "navigate") {
    const input = String(formData.get("comic") ?? "").trim();
    const id = parseComicInput(input);
    if (!id || id < 1) {
      return { error: "Invalid comic number or URL" };
    }
    return redirect(`/comic/${id}`);
  }

  // Generate a video
  if (intent === "generate") {
    const theme = String(formData.get("theme") ?? "").trim();
    const customTheme = String(formData.get("customTheme") ?? "").trim();
    const finalTheme = customTheme || theme;

    if (!finalTheme) {
      return { error: "Please select or enter a theme." };
    }

    const comic = await getComic(comicId);
    const videoId = crypto.randomUUID();
    const appUrl = process.env.APP_URL ?? `http://localhost:5173`;

    // Create pending record
    await db.insert(videos).values({
      id: videoId,
      comicId,
      comicTitle: comic.title,
      comicImageUrl: comic.img,
      theme: finalTheme,
      status: "pending",
    });

    // Trigger the video generation task
    const handle = await tasks.trigger<typeof generateVideo>("generate-video", {
      videoId,
      comicId,
      theme: finalTheme,
      imageUrl: comic.img,
      comicAlt: comic.alt,
      callbackUrl: `${appUrl}/api/videos/${videoId}/complete`,
    });

    // Generate a scoped public access token for this specific run
    const publicToken = await auth.createPublicToken({
      scopes: {
        read: {
          runs: [handle.id],
        },
      },
    });

    // Update record with run ID
    await db
      .update(videos)
      .set({ runId: handle.id, status: "generating" })
      .where(eq(videos.id, videoId));

    return { videoId, runId: handle.id, publicToken };
  }

  return { error: "Unknown action" };
}

export default function ComicPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { comic, videos: comicVideos } = loaderData;

  const [selectedTheme, setSelectedTheme] = useState<string>(THEMES[0].id);
  const [customTheme, setCustomTheme] = useState("");
  const [activeRun, setActiveRun] = useState<{
    runId: string;
    videoId: string;
    publicToken: string;
  } | null>(null);
  const [localVideos, setLocalVideos] = useState(comicVideos);
  const submit = useSubmit();

  // Sync videos when loader data changes
  useEffect(() => {
    setLocalVideos(comicVideos);
  }, [comicVideos]);

  // Handle generate action response
  useEffect(() => {
    if (
      actionData &&
      "runId" in actionData &&
      actionData.runId &&
      actionData.publicToken
    ) {
      setActiveRun({
        runId: actionData.runId,
        videoId: actionData.videoId ?? "",
        publicToken: actionData.publicToken,
      });
    }
  }, [actionData]);

  function handleVote(videoId: string, currentThumbsUp: number) {
    submit(new FormData(), {
      method: "post",
      action: `/api/videos/${videoId}/vote`,
    });
    setLocalVideos((prev) =>
      prev.map((v) =>
        v.id === videoId ? { ...v, thumbsUp: currentThumbsUp + 1 } : v
      )
    );
  }

  function handleVideoComplete(videoId: string, videoUrl: string) {
    setActiveRun(null);
    setLocalVideos((prev) => {
      const exists = prev.find((v) => v.id === videoId);
      if (exists) {
        return prev
          .map((v) =>
            v.id === videoId
              ? { ...v, status: "completed" as const, videoUrl }
              : v
          )
          .sort((a, b) => b.thumbsUp - a.thumbsUp);
      }
      return prev;
    });
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b sticky top-0 bg-background/95 backdrop-blur z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          <a href="/" className="font-bold text-lg shrink-0">
            xkcd AI
          </a>
          <Form method="post" className="flex gap-2 flex-1 max-w-sm">
            <input type="hidden" name="intent" value="navigate" />
            <Input
              name="comic"
              type="text"
              defaultValue={String(comic.num)}
              placeholder="Comic # or URL"
              className="h-9 text-sm"
            />
            <Button type="submit" size="sm">
              Go
            </Button>
          </Form>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* Comic Display */}
        <section className="mb-8">
          <h1 className="text-3xl font-bold mb-1">
            #{comic.num} — {comic.title}
          </h1>
          <p className="text-sm text-muted-foreground mb-4">
            {comic.year}-{comic.month.padStart(2, "0")}-
            {comic.day.padStart(2, "0")}
          </p>
          <div className="flex justify-center bg-white rounded-lg border p-4">
            <img
              src={comic.img}
              alt={comic.alt}
              title={comic.alt}
              className="max-w-full max-h-[500px] object-contain"
            />
          </div>
          {comic.alt && (
            <p className="text-xs text-muted-foreground mt-2 italic text-center px-4">
              {comic.alt}
            </p>
          )}
        </section>

        {/* Video Generation Controls */}
        <section className="border rounded-lg p-5 mb-8">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Film className="h-5 w-5" /> Generate a Video
          </h2>
          <Form method="post">
            <input type="hidden" name="intent" value="generate" />
            <div className="flex flex-col sm:flex-row gap-3">
              <Select
                name="theme"
                value={selectedTheme}
                onValueChange={setSelectedTheme}
                disabled={!!customTheme || !!activeRun}
              >
                <SelectTrigger className="sm:w-64">
                  <SelectValue placeholder="Select a theme" />
                </SelectTrigger>
                <SelectContent>
                  {THEMES.map((theme) => (
                    <SelectItem key={theme.id} value={theme.id}>
                      {theme.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                name="customTheme"
                placeholder="…or type a custom theme"
                value={customTheme}
                onChange={(e) => setCustomTheme(e.target.value)}
                disabled={!!activeRun}
                className="flex-1"
              />

              <Button
                type="submit"
                disabled={!!activeRun}
                className="shrink-0"
              >
                {activeRun ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating…
                  </>
                ) : (
                  "Generate Video"
                )}
              </Button>
            </div>
          </Form>

          {/* Realtime progress */}
          {activeRun && (
            <GenerationProgress
              runId={activeRun.runId}
              videoId={activeRun.videoId}
              publicToken={activeRun.publicToken}
              onComplete={handleVideoComplete}
            />
          )}

          {actionData && "error" in actionData && actionData.error && (
            <p className="text-destructive text-sm mt-3">{actionData.error}</p>
          )}
        </section>

        {/* Video Grid */}
        {localVideos.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold mb-4">
              Generated Videos ({localVideos.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {localVideos.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  onVote={() => handleVote(video.id, video.thumbsUp)}
                />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

// --- Realtime progress component ---

interface PanelStatus {
  status: "queued" | "generating_image" | "generating_video" | "done";
  label: string;
}

type RunMetadata = {
  status?: string;
  progress?: number;
  totalPanels?: number;
  [key: `panel_${number}`]: PanelStatus;
};

const PANEL_STATUS_ICON: Record<PanelStatus["status"], string> = {
  queued: "○",
  generating_image: "◑",
  generating_video: "◑",
  done: "●",
};

function GenerationProgress({
  runId,
  videoId,
  publicToken,
  onComplete,
}: {
  runId: string;
  videoId: string;
  publicToken: string;
  onComplete: (videoId: string, videoUrl: string) => void;
}) {
  const { run, error } = useRealtimeRun<typeof generateVideo>(runId, {
    accessToken: publicToken,
    onComplete: (completedRun) => {
      if (completedRun.output?.videoUrl) {
        onComplete(videoId, completedRun.output.videoUrl);
      }
    },
  });

  const meta = (run?.metadata ?? {}) as unknown as RunMetadata;
  const statusMsg = meta.status ?? "Queued…";
  const progress = meta.progress ?? 0;
  const totalPanels = meta.totalPanels ?? 0;
  const isFailed =
    run?.status === "FAILED" ||
    run?.status === "CRASHED" ||
    run?.status === "TIMED_OUT";

  // Extract per-panel statuses from metadata
  const panelStatuses: Array<{ index: number } & PanelStatus> = [];
  for (let i = 0; i < totalPanels; i++) {
    const panel = meta[`panel_${i}`];
    if (panel) {
      panelStatuses.push({ index: i, ...panel });
    }
  }

  if (error) {
    return (
      <div className="mt-4 p-4 bg-destructive/10 rounded-lg text-sm text-destructive">
        Failed to connect to generation service.
      </div>
    );
  }

  return (
    <div className="mt-4 p-4 bg-muted rounded-lg space-y-3">
      {/* Overall status */}
      <div className="flex items-center gap-2">
        {!isFailed && (
          <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
        )}
        <span className="text-sm font-medium">
          {isFailed ? "Generation failed" : statusMsg}
        </span>
      </div>

      {/* Overall progress bar */}
      {progress > 0 && !isFailed && (
        <div className="w-full bg-background rounded-full h-1.5">
          <div
            className="bg-primary h-1.5 rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      )}

      {/* Per-panel status list */}
      {panelStatuses.length > 0 && (
        <div className="space-y-1 pt-1">
          {panelStatuses.map((panel) => {
            const isDone = panel.status === "done";
            const isActive =
              panel.status === "generating_image" ||
              panel.status === "generating_video";
            return (
              <div
                key={panel.index}
                className="flex items-center gap-2 text-xs text-muted-foreground"
              >
                {isActive ? (
                  <Loader2 className="h-3 w-3 animate-spin text-primary shrink-0" />
                ) : (
                  <span
                    className={
                      isDone ? "text-primary" : "text-muted-foreground"
                    }
                  >
                    {PANEL_STATUS_ICON[panel.status]}
                  </span>
                )}
                <span className={isDone ? "text-foreground" : undefined}>
                  {panel.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {isFailed && (
        <p className="text-destructive text-xs">
          Something went wrong. Please try again.
        </p>
      )}
    </div>
  );
}

// --- Video card component ---
function VideoCard({
  video,
  onVote,
}: {
  video: {
    id: string;
    theme: string;
    status: string;
    videoUrl: string | null;
    thumbsUp: number;
  };
  onVote: () => void;
}) {
  const isCompleted = video.status === "completed" && video.videoUrl;
  const isPending =
    video.status === "pending" || video.status === "generating";
  const isFailed = video.status === "failed";

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      {isCompleted && (
        <div className="aspect-video bg-black">
          <video
            src={video.videoUrl!}
            className="w-full h-full object-cover"
            controls
            playsInline
          />
        </div>
      )}

      {isPending && (
        <div className="aspect-video bg-muted flex items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" />
            <span className="text-sm">Generating…</span>
          </div>
        </div>
      )}

      {isFailed && (
        <div className="aspect-video bg-muted flex items-center justify-center">
          <p className="text-sm text-muted-foreground">Generation failed</p>
        </div>
      )}

      <div className="p-3 flex items-center justify-between">
        <Badge variant="secondary" className="text-xs">
          {getThemeLabel(video.theme)}
        </Badge>
        <button
          onClick={onVote}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Thumbs up"
        >
          <ThumbsUp className="h-4 w-4" />
          <span>{video.thumbsUp}</span>
        </button>
      </div>
    </div>
  );
}

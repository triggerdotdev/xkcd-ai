import { task, metadata, logger } from "@trigger.dev/sdk/v3";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getThemePrompt } from "../app/lib/themes";

export interface GenerateVideoPayload {
  videoId: string;
  comicId: number;
  theme: string;
  imageUrl: string;
  comicAlt: string;
  callbackUrl: string;
}

export interface GenerateVideoOutput {
  videoUrl: string;
}

export const generateVideo = task({
  id: "generate-video",
  maxDuration: 300, // 5 minutes
  run: async (payload: GenerateVideoPayload): Promise<GenerateVideoOutput> => {
    const { videoId, comicId, theme, imageUrl, comicAlt, callbackUrl } =
      payload;

    logger.info("Starting video generation", { videoId, comicId, theme });

    metadata.set("status", "Preparing…");
    metadata.set("progress", 5);

    // Build the prompt based on theme
    const prompt = getThemePrompt(theme, comicAlt);
    logger.info("Generated prompt", { prompt });

    metadata.set("status", "Generating video with xAI…");
    metadata.set("progress", 15);

    // Step 1: Submit video generation request to xAI
    const generationId = await submitVideoGeneration(imageUrl, prompt);
    logger.info("Submitted generation request", { generationId });

    // Step 2: Poll for completion
    metadata.set("status", "Processing video…");
    metadata.set("progress", 30);

    const videoData = await pollForCompletion(generationId);
    logger.info("Video generation complete, downloading…");

    metadata.set("status", "Downloading video…");
    metadata.set("progress", 70);

    // Step 3: Download the video
    const videoBuffer = await downloadVideo(videoData.url);
    logger.info("Downloaded video", { size: videoBuffer.byteLength });

    // Step 4: Upload to R2
    metadata.set("status", "Uploading to storage…");
    metadata.set("progress", 85);

    const r2Key = `videos/${comicId}/${videoId}.mp4`;
    const videoUrl = await uploadToR2(videoBuffer, r2Key);
    logger.info("Uploaded to R2", { videoUrl });

    // Step 5: Notify the app via callback
    metadata.set("status", "Finalizing…");
    metadata.set("progress", 95);

    await notifyCallback(callbackUrl, { status: "completed", videoUrl });

    metadata.set("status", "Complete!");
    metadata.set("progress", 100);

    return { videoUrl };
  },
});

// --- xAI Grok Video API ---

interface VideoSubmitResponse {
  request_id: string;
}

interface VideoPollResponse {
  status: "pending" | "done" | "expired";
  video?: {
    url: string;
    duration: number;
    respect_moderation: boolean;
  };
  model?: string;
}

async function submitVideoGeneration(
  imageUrl: string,
  prompt: string,
): Promise<string> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new Error("XAI_API_KEY is not set");

  const response = await fetch("https://api.x.ai/v1/videos/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-imagine-video",
      prompt,
      image: { url: imageUrl },
      duration: 5,
      aspect_ratio: "16:9",
      resolution: "720p",
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`xAI video generation failed: ${response.status} ${error}`);
  }

  const data = (await response.json()) as VideoSubmitResponse;
  return data.request_id;
}

async function pollForCompletion(
  generationId: string,
): Promise<{ url: string }> {
  const apiKey = process.env.XAI_API_KEY;
  const maxAttempts = 60; // 5 minutes with 5s intervals
  const interval = 5000;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(interval);

    const response = await fetch(
      `https://api.x.ai/v1/videos/${generationId}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error(`Failed to poll generation status: ${response.status}`);
    }

    const data = (await response.json()) as VideoPollResponse;
    logger.info("Poll result", { status: data.status, attempt });

    if (data.status === "done" && data.video?.url) {
      return { url: data.video.url };
    }

    if (data.status === "expired") {
      throw new Error("Video generation request expired");
    }

    // Update progress based on time elapsed
    const progressPct = Math.min(
      30 + Math.floor((attempt / maxAttempts) * 40),
      68,
    );
    await metadata.set("progress", progressPct);
  }

  throw new Error("Video generation timed out");
}

async function downloadVideo(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download video: ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function uploadToR2(videoBuffer: Buffer, key: string): Promise<string> {
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME ?? "xkcd-ai-videos";
  const publicUrl = process.env.R2_PUBLIC_URL ?? "";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("R2 credentials are not configured");
  }

  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: videoBuffer,
      ContentType: "video/mp4",
    }),
  );

  return `${publicUrl}/${key}`;
}

async function notifyCallback(
  callbackUrl: string,
  body: { status: "completed" | "failed"; videoUrl?: string; error?: string },
): Promise<void> {
  const secret = process.env.WEBHOOK_SECRET;

  const response = await fetch(callbackUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-secret": secret ?? "",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    logger.warn("Callback notification failed", {
      status: response.status,
      url: callbackUrl,
    });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

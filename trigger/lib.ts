import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// --- R2 ---

export function getR2Client(): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    },
  });
}

export async function uploadToR2(
  data: Buffer,
  key: string,
  contentType = "video/mp4",
): Promise<string> {
  if (
    !process.env.R2_ENDPOINT ||
    !process.env.R2_ACCESS_KEY_ID ||
    !process.env.R2_SECRET_ACCESS_KEY
  ) {
    throw new Error("R2 credentials are not configured");
  }

  const client = getR2Client();
  const bucket = process.env.R2_BUCKET_NAME ?? "xkcd-ai-videos";
  const publicUrl = process.env.R2_PUBLIC_URL ?? "";

  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: contentType }),
  );

  return `${publicUrl}/${key}`;
}

// --- HTTP helpers ---

export async function downloadFile(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download from ${url}: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- xAI Video API ---

interface VideoSubmitResponse {
  request_id: string;
}

interface VideoPollResponse {
  status: "pending" | "done" | "expired";
  video?: { url: string; duration: number };
}

export async function submitVideoGeneration(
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
    throw new Error(`xAI video submission failed: ${response.status} ${error}`);
  }

  const data = (await response.json()) as VideoSubmitResponse;
  return data.request_id;
}

export async function pollVideoCompletion(generationId: string): Promise<string> {
  const apiKey = process.env.XAI_API_KEY;
  const maxAttempts = 72; // 6 minutes at 5s intervals

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(5000);

    const response = await fetch(`https://api.x.ai/v1/videos/${generationId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      throw new Error(`Poll failed: ${response.status}`);
    }

    const data = (await response.json()) as VideoPollResponse;

    if (data.status === "done" && data.video?.url) return data.video.url;
    if (data.status === "expired") throw new Error("Video generation expired");
  }

  throw new Error("Video generation timed out after 6 minutes");
}

// --- xAI Image API ---

export async function generateStyledImage(prompt: string): Promise<string> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new Error("XAI_API_KEY is not set");

  const response = await fetch("https://api.x.ai/v1/images/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "grok-2-image",
      prompt,
      n: 1,
      response_format: "url",
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Image generation failed: ${response.status} ${err}`);
  }

  const data = (await response.json()) as { data: Array<{ url: string }> };
  return data.data[0].url;
}

// --- App callback ---

export async function notifyCallback(
  callbackUrl: string,
  body: { status: "completed" | "failed"; videoUrl?: string; error?: string },
): Promise<void> {
  const response = await fetch(callbackUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-secret": process.env.WEBHOOK_SECRET ?? "",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    // Log but don't throw — don't fail the task over a callback issue
    console.warn(`Callback to ${callbackUrl} failed: ${response.status}`);
  }
}

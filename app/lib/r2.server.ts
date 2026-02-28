import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

function getR2Client() {
  return new S3Client({
    region: "auto",
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    },
  });
}

export async function uploadVideoToR2(
  videoData: Buffer | Uint8Array,
  key: string,
  contentType = "video/mp4"
): Promise<string> {
  const client = getR2Client();
  const bucket = process.env.R2_BUCKET_NAME ?? "xkcd-ai-videos";

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: videoData,
      ContentType: contentType,
    })
  );

  const publicUrl = process.env.R2_PUBLIC_URL ?? "";
  return `${publicUrl}/${key}`;
}

import { logger, metadata, task } from "@trigger.dev/sdk/v3";
import { exec } from "node:child_process";
import { mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { analyzeComic } from "./analyze-comic";
import { generatePanelClip } from "./generate-panel-clip";
import { downloadFile, notifyCallback, uploadToR2 } from "./lib";

const execAsync = promisify(exec);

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
  maxDuration: 900, // 15 min — panels run in parallel but we still need headroom
  run: async (payload: GenerateVideoPayload): Promise<GenerateVideoOutput> => {
    const { videoId, comicId, theme, imageUrl, comicAlt, callbackUrl } = payload;

    logger.info("Starting multi-panel video generation", { videoId, comicId, theme });

    // ------------------------------------------------------------------ //
    // Step 1: Analyse the comic to identify panels                        //
    // ------------------------------------------------------------------ //
    metadata.set("status", "Analysing comic panels…");
    metadata.set("progress", 5);

    const panels = await analyzeComic.triggerAndWait({ imageUrl, comicAlt }).unwrap();

    logger.info(`Comic has ${panels.length} panel(s)`, {
      panels: panels.map((p) => p.mood),
    });

    metadata.set("status", `${panels.length} panel(s) identified — generating clips…`);
    metadata.set("progress", 15);
    metadata.set("totalPanels", panels.length);

    // Initialise per-panel status in metadata so the UI can show them
    for (const panel of panels) {
      metadata.set(`panel_${panel.panelIndex}`, {
        status: "queued",
        label: `Panel ${panel.panelIndex + 1}: queued`,
      });
    }

    // ------------------------------------------------------------------ //
    // Step 2: Generate a video clip for each panel — all in parallel      //
    // ------------------------------------------------------------------ //
    const clipResults = await generatePanelClip.batchTriggerAndWait(
      panels.map((panel) => ({
        payload: {
          panelIndex: panel.panelIndex,
          totalPanels: panels.length,
          description: panel.description,
          dialogue: panel.dialogue,
          mood: panel.mood,
          theme,
          comicId,
          videoId,
        },
      })),
    );

    // Collect successful clips, ordered by panelIndex
    const successfulClips = clipResults.runs
      .filter((run) => run.ok)
      .map((run) => (run as typeof run & { ok: true }).output)
      .sort((a, b) => a.panelIndex - b.panelIndex);

    if (successfulClips.length === 0) {
      throw new Error("All panel clip generations failed");
    }

    logger.info(
      `${successfulClips.length}/${panels.length} panel clip(s) generated successfully`,
    );

    // ------------------------------------------------------------------ //
    // Step 3: Download all clips to a temp directory                      //
    // ------------------------------------------------------------------ //
    metadata.set("status", "Stitching panels into final video…");
    metadata.set("progress", 80);

    const workDir = `/tmp/xkcd-${videoId}`;
    await mkdir(workDir, { recursive: true });

    try {
      const clipPaths: string[] = [];

      for (const clip of successfulClips) {
        const clipPath = join(workDir, `panel-${clip.panelIndex}.mp4`);
        logger.info(`Downloading clip ${clip.panelIndex}`, { clipUrl: clip.clipUrl });
        const buffer = await downloadFile(clip.clipUrl);
        await writeFile(clipPath, buffer);
        clipPaths.push(clipPath);
      }

      // ---------------------------------------------------------------- //
      // Step 4: Stitch with ffmpeg                                        //
      // ---------------------------------------------------------------- //
      const finalVideoPath = join(workDir, "output.mp4");

      if (clipPaths.length === 1) {
        // Single panel — just re-encode for consistency
        const { stderr } = await execAsync(
          `ffmpeg -i "${clipPaths[0]}" -c:v libx264 -c:a aac -movflags +faststart "${finalVideoPath}" -y`,
        );
        logger.info("ffmpeg single clip", { stderr: stderr.slice(-500) });
      } else {
        // Multiple panels — concat via the concat demuxer
        const concatList = clipPaths.map((p) => `file '${p}'`).join("\n");
        const concatPath = join(workDir, "concat.txt");
        await writeFile(concatPath, concatList);

        const { stderr } = await execAsync(
          `ffmpeg -f concat -safe 0 -i "${concatPath}" -c:v libx264 -c:a aac -movflags +faststart "${finalVideoPath}" -y`,
        );
        logger.info("ffmpeg concat complete", { stderr: stderr.slice(-500) });
      }

      // ---------------------------------------------------------------- //
      // Step 5: Upload stitched video to R2                               //
      // ---------------------------------------------------------------- //
      metadata.set("status", "Uploading final video…");
      metadata.set("progress", 92);

      const finalBuffer = await readFile(finalVideoPath);
      const r2Key = `videos/${comicId}/${videoId}.mp4`;
      const videoUrl = await uploadToR2(finalBuffer, r2Key);
      logger.info("Final video uploaded", { videoUrl });

      // ---------------------------------------------------------------- //
      // Step 6: Notify the app                                            //
      // ---------------------------------------------------------------- //
      metadata.set("status", "Finalising…");
      metadata.set("progress", 97);

      await notifyCallback(callbackUrl, { status: "completed", videoUrl });

      metadata.set("status", "Complete!");
      metadata.set("progress", 100);

      return { videoUrl };
    } finally {
      // Always clean up temp files, even on error
      await rm(workDir, { recursive: true, force: true });
    }
  },
});

import { logger, metadata, task } from "@trigger.dev/sdk/v3";
import {
  generateStyledImage,
  pollVideoCompletion,
  submitVideoGeneration,
} from "./lib";

export interface PanelClipPayload {
  panelIndex: number;
  totalPanels: number;
  description: string;
  dialogue: string[];
  mood: string;
  theme: string;
  comicId: number;
  videoId: string;
}

export interface PanelClipOutput {
  panelIndex: number;
  /** Direct URL to the generated clip (temporary xAI URL — orchestrator downloads it) */
  clipUrl: string;
}

export const generatePanelClip = task({
  id: "generate-panel-clip",
  maxDuration: 360, // 6 minutes per panel
  run: async (payload: PanelClipPayload): Promise<PanelClipOutput> => {
    const {
      panelIndex,
      totalPanels,
      description,
      dialogue,
      mood,
      theme,
      comicId,
      videoId,
    } = payload;

    logger.info(`Panel ${panelIndex + 1}/${totalPanels}: starting`, {
      theme,
      mood,
    });

    // --- Step 1: Generate a cinematic still image for this panel ---
    // Notify the parent run so the UI can show per-panel progress
    metadata.parent.set(`panel_${panelIndex}`, {
      status: "generating_image",
      label: `Panel ${panelIndex + 1}: generating styled image…`,
    });

    const imagePrompt = buildImagePrompt(description, dialogue, mood, theme);
    logger.info(`Panel ${panelIndex + 1}: image prompt built`, { imagePrompt });

    const styledImageUrl = await generateStyledImage(imagePrompt);
    logger.info(`Panel ${panelIndex + 1}: styled image ready`, { styledImageUrl });

    // --- Step 2: Animate the styled still into a short video clip ---
    metadata.parent.set(`panel_${panelIndex}`, {
      status: "generating_video",
      label: `Panel ${panelIndex + 1}: generating video clip…`,
    });

    const videoPrompt = buildVideoPrompt(description, dialogue, theme);
    const generationId = await submitVideoGeneration(styledImageUrl, videoPrompt);

    logger.info(`Panel ${panelIndex + 1}: video submitted`, { generationId });

    const clipUrl = await pollVideoCompletion(generationId);
    logger.info(`Panel ${panelIndex + 1}: video clip ready`, { clipUrl });

    metadata.parent.set(`panel_${panelIndex}`, {
      status: "done",
      label: `Panel ${panelIndex + 1}: done`,
    });

    return { panelIndex, clipUrl };
  },
});

// --- Prompt builders ---

const IMAGE_STYLE: Record<string, string> = {
  "oscar-bait": "Dramatic cinematic still, warm golden-hour lighting, shallow depth of field, Oscar-drama aesthetic.",
  "christopher-nolan": "IMAX cinematic still, epic scale, muted tones, Christopher Nolan aesthetic.",
  "90s-sitcom": "Bright studio-lit scene, warm colorful set, 90s sitcom aesthetic.",
  "bbc-documentary": "Natural lighting, BBC documentary aesthetic, sweeping wide shot.",
  "cyberpunk-anime": "Neon-lit cyberpunk anime still, cel-shaded, rain-slicked streets.",
  "black-mirror": "Cold desaturated still, eerie near-future aesthetic, Black Mirror mood.",
};

const MAX_PROMPT_LENGTH = 1024;

function buildImagePrompt(
  description: string,
  dialogue: string[],
  mood: string,
  theme: string,
): string {
  const style = IMAGE_STYLE[theme] ?? `Cinematic still in ${theme} style.`;
  const suffix = "No comic panels, no speech bubbles, no text overlays.";

  const dialogueLine =
    dialogue.length > 0 ? `Characters say: "${dialogue[0]}"` : "";

  const budget = MAX_PROMPT_LENGTH - style.length - suffix.length - 10;
  const scene = `${description}. ${mood} mood. ${dialogueLine}`.slice(0, budget);

  return `${style} ${scene} ${suffix}`;
}

function buildVideoPrompt(
  description: string,
  dialogue: string[],
  theme: string,
): string {
  const dialogueLine =
    dialogue.length > 0 ? ` ${dialogue.join(". ")}.` : "";
  return `${description}.${dialogueLine} Smooth cinematic camera motion in ${theme} style.`;
}

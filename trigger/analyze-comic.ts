import { logger, task } from "@trigger.dev/sdk/v3";

export interface ComicPanel {
  panelIndex: number;
  /** Detailed visual description of the scene — used to generate the styled image */
  description: string;
  /** Any speech bubble or caption text, e.g. "Cueball: That's recursive." */
  dialogue: string[];
  /** Emotional tone of the panel, e.g. "tense", "comedic", "melancholic" */
  mood: string;
}

export const analyzeComic = task({
  id: "analyze-comic",
  maxDuration: 60,
  run: async ({
    imageUrl,
    comicAlt,
  }: {
    imageUrl: string;
    comicAlt: string;
  }): Promise<ComicPanel[]> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) throw new Error("XAI_API_KEY is not set");

    logger.info("Analyzing comic panels via vision", { imageUrl });

    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "grok-2-vision-1212",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: { url: imageUrl },
              },
              {
                type: "text",
                text: `Analyze this xkcd comic image and identify each panel in reading order (left to right, top to bottom).

For each panel provide:
- panelIndex: 0-based index
- description: a rich, cinematic description of the visual scene (characters, setting, objects, actions) — write it as a scene description for a movie director, not as "a stick figure comic"
- dialogue: array of strings with any speech bubble or caption text, including who's speaking if identifiable (e.g. "Cueball: That makes no sense.")
- mood: the emotional tone (e.g. "tense", "comedic", "melancholic", "triumphant", "absurdist")

IMPORTANT:
- Translate the minimalist xkcd art style into a rich, real-world description. A stick figure becomes a person. A white background becomes an appropriate setting.
- Respond with ONLY a valid JSON array, no markdown fences, no other text.

Example format:
[{"panelIndex":0,"description":"A software engineer sits at a cluttered desk late at night, staring at a glowing monitor","dialogue":["Engineer: It works on my machine."],"mood":"comedic"}]

Alt text context (may help): ${comicAlt || "none"}`,
              },
            ],
          },
        ],
        temperature: 0,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Vision API failed: ${response.status} ${err}`);
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };
    const content = data.choices[0]?.message?.content?.trim() ?? "";

    logger.info("Vision response received", { contentLength: content.length });

    try {
      // Strip any accidental markdown fences
      const cleaned = content.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
      const panels = JSON.parse(cleaned) as ComicPanel[];
      logger.info(`Identified ${panels.length} panel(s)`, {
        panels: panels.map((p) => ({ panelIndex: p.panelIndex, mood: p.mood })),
      });
      return panels;
    } catch (e) {
      logger.warn("Failed to parse panel JSON, falling back to single panel", {
        content,
        error: String(e),
      });
      // Graceful fallback: treat the whole comic as one scene
      return [
        {
          panelIndex: 0,
          description:
            comicAlt ||
            "A scene from an xkcd comic strip with characters in conversation",
          dialogue: [],
          mood: "comedic",
        },
      ];
    }
  },
});

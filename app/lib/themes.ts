export const THEMES = [
  { id: "oscar-bait", label: "🎭 Oscar Bait" },
  { id: "christopher-nolan", label: "🎬 Christopher Nolan" },
  { id: "90s-sitcom", label: "📺 90s Sitcom" },
  { id: "bbc-documentary", label: "🇬🇧 BBC Documentary" },
  { id: "cyberpunk-anime", label: "🎮 Cyberpunk Anime" },
  { id: "black-mirror", label: "🧪 Black Mirror" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export function getThemeLabel(id: string): string {
  return THEMES.find((t) => t.id === id)?.label ?? id;
}

export function getThemePrompt(themeId: string, comicAlt: string): string {
  const baseContext = comicAlt
    ? `The comic depicts: ${comicAlt}. `
    : "";

  const styleMap: Record<string, string> = {
    "oscar-bait":
      "Create a dramatic, emotionally stirring cinematic video in the style of an Oscar-winning drama. Slow motion, sweeping orchestral score, meaningful glances, profound symbolism.",
    "christopher-nolan":
      "Create a mind-bending, visually stunning video in Christopher Nolan's distinctive style. Non-linear narrative hints, IMAX-worthy visuals, Hans Zimmer-esque tones, practical effects aesthetic.",
    "90s-sitcom":
      "Create a warm, laugh-track-ready video in the style of a 1990s American sitcom. Studio lighting, live audience energy, upbeat jazz theme music, colorful sets.",
    "bbc-documentary":
      "Create a thoughtful, educational video in the style of a BBC nature or history documentary. David Attenborough-esque narration feel, natural lighting, sweeping establishing shots.",
    "cyberpunk-anime":
      "Create a high-energy cyberpunk anime video. Neon lights, rain-slicked streets, fast cuts, electronic soundtrack, cel-shaded aesthetic, dramatic poses.",
    "black-mirror":
      "Create an unsettling, thought-provoking video in the style of Black Mirror. Cold desaturated colors, slow dread building, near-future technology gone wrong, haunting score.",
  };

  const style = styleMap[themeId] ?? `Create a video in the style of: ${themeId}.`;
  return `${baseContext}${style} Transform this xkcd comic panel into a short video clip.`;
}

export interface XkcdComic {
  num: number;
  title: string;
  img: string;
  alt: string;
  transcript: string;
  year: string;
  month: string;
  day: string;
  safe_title: string;
}

export async function getComic(id: number): Promise<XkcdComic> {
  const response = await fetch(`https://xkcd.com/${id}/info.0.json`);
  if (!response.ok) {
    if (response.status === 404) {
      throw new Response("Comic not found", { status: 404 });
    }
    throw new Error(`Failed to fetch comic: ${response.statusText}`);
  }
  return response.json() as Promise<XkcdComic>;
}

export async function getLatestComic(): Promise<XkcdComic> {
  const response = await fetch("https://xkcd.com/info.0.json");
  if (!response.ok) {
    throw new Error(`Failed to fetch latest comic: ${response.statusText}`);
  }
  return response.json() as Promise<XkcdComic>;
}

/**
 * Parses an xkcd URL or comic number string to extract the comic ID.
 * Accepts:
 *   - Plain numbers: "614"
 *   - xkcd URLs: "https://xkcd.com/614/" or "https://xkcd.com/614"
 */
export function parseComicInput(input: string): number | null {
  const trimmed = input.trim();

  // Try plain number first
  const num = parseInt(trimmed, 10);
  if (!isNaN(num) && String(num) === trimmed) {
    return num;
  }

  // Try URL pattern
  const urlMatch = trimmed.match(/xkcd\.com\/(\d+)/);
  if (urlMatch) {
    return parseInt(urlMatch[1], 10);
  }

  return null;
}

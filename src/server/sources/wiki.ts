import "server-only";
import { readJson } from "./web";

interface Search {
  query?: { search?: { title: string }[] };
}
interface Summary {
  type?: string;
  title: string;
  extract?: string;
  thumbnail?: { source: string };
  content_urls?: { desktop?: { page?: string } };
}

export interface Article {
  title: string;
  text: string;
  image: string | null;
  url: string;
}

/** The French Wikipedia article that best answers a subject. */
export async function article(subject: string): Promise<Article | null> {
  const found = await readJson<Search>(
    `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(subject)}&srlimit=3&format=json`
  );
  for (const { title } of found.query?.search ?? []) {
    const s = await readJson<Summary>(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
    if (s.type === "disambiguation" || !s.extract) continue;
    const image = s.thumbnail?.source ?? null;
    return {
      title: s.title,
      text: s.extract,
      image: image?.startsWith("https://upload.wikimedia.org/") ? image : null,
      url: s.content_urls?.desktop?.page ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    };
  }
  return null;
}

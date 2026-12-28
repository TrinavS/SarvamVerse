/**
 * Court judgments from the Indian Kanoon API. It is paid and needs your own token in INDIANKANOON_TOKEN.
 * Results are listed as found. Nothing here checks whether a judgment was later overruled.
 */
export interface Judgment {
  title: string;
  court: string;
  date: string;
  snippet: string;
  url: string;
}

const API = "https://api.indiankanoon.org/search/";

export async function searchJudgments(query: string, token: string, signal: AbortSignal, fetchFn: typeof fetch = fetch): Promise<Judgment[]> {
  const response = await fetchFn(`${API}?${new URLSearchParams({ formInput: query, pagenum: "0" })}`, {
    method: "POST", headers: { Authorization: `Token ${token}`, Accept: "application/json" }, signal,
  });
  if (!response.ok) throw new Error(`Indian Kanoon replied ${response.status}`);
  const { docs } = (await response.json()) as { docs?: Record<string, unknown>[] };
  const plain = (value: unknown) => (typeof value === "string" ? value.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() : "");
  return (docs ?? []).filter((doc) => Number.isInteger(doc.tid)).slice(0, 5).map((doc) => ({
    title: plain(doc.title), court: plain(doc.docsource), date: plain(doc.publishdate), snippet: plain(doc.headline).slice(0, 300),
    url: `https://indiankanoon.org/doc/${doc.tid}/`,
  }));
}

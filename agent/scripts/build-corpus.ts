/**
 * Downloads the Acts used by legal research from India Code (indiacode.gov.in), the government's own
 * repository. Section numbers and headings come from its section records, which hold only the first
 * paragraph, so the full wording is cut from the official PDF of each Act. Needs `pdftotext`.
 * Run `npm run corpus` to refresh. The text is never edited by hand.
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = "https://indiacode.gov.in/server/api";
const API = `${SITE}/discover/search/objects`;
const ACTS = [
  ["consumer", "AC_CEN_21_44_00007_201935_1596441164903", "Consumer Protection Act, 2019"],
  ["bns", "AC_CEN_5_23_00048_2023-45_1719292564123", "Bharatiya Nyaya Sanhita, 2023"],
  ["bnss", "AC_CEN_5_23_00049_202346_1719552320687", "Bharatiya Nagarik Suraksha Sanhita, 2023"],
  ["it", "AC_CEN_45_76_00001_200021_1517807324077", "Information Technology Act, 2000"],
  ["rera", "AC_CEN_17_19_00033_201616_1517807328405", "Real Estate (Regulation and Development) Act, 2016"],
  ["contract", "AC_CEN_3_20_00035_187209_1523268996428", "Indian Contract Act, 1872"],
  ["property", "AC_CEN_3_20_00042_188204_1523272233671", "Transfer of Property Act, 1882"],
  ["registration", "AC_CEN_18_43_00004_190816_1523340837338", "Registration Act, 1908"],
] as const;

type Metadata = Record<string, { value: string }[] | undefined>;

const ENTITIES: Record<string, string> = { nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", amp: "&" };
function plain(html: string): string {
  return html
    // Footnote marks are small raised numbers, which would look like part of a figure.
    .replace(/<sup[^>]*>.*?<\/sup>/gis, "")
    .replace(/<hr[\s\S]*$/i, "") // Footnotes follow the rule line.
    .replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, "\n").replace(/<\/t[dh]>/gi, " | ").replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all)
    .split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

async function page(actId: string, number: number) {
  const query = `dc.identifier.act_id:"${actId}" AND dc.identifier.collection:SECTION`;
  const url = `${API}?${new URLSearchParams({ query, dsoType: "item", size: "100", page: String(number) })}`;
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`India Code replied ${response.status}`);
  const result = ((await response.json()) as any)._embedded.searchResult;
  return { items: result._embedded.objects.map((o: any) => o._embedded.indexableObject.metadata as Metadata), pages: result.page.totalPages as number };
}

async function json(url: string): Promise<any> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`India Code replied ${response.status}`);
  return response.json();
}

/** The text of the Act's official English PDF, without page numbers, footnotes or the watermark. */
async function actText(actId: string): Promise<string> {
  const query = `dc.identifier.act_id:"${actId}" AND dc.identifier.collection:ACT`;
  const found = await json(`${API}?${new URLSearchParams({ query })}`);
  const item = found._embedded.searchResult._embedded.objects[0]._embedded.indexableObject;
  const bundles = await json(`${SITE}/core/items/${item.uuid}/bundles?embed=bitstreams`);
  const files = bundles._embedded.bundles.find((bundle: any) => bundle.name === "ORIGINAL")._embedded.bitstreams._embedded.bitstreams;
  const file = files.find((file: any) => /^a.*\.pdf$/i.test(file.name));
  if (!file) throw new Error(`No English PDF for ${actId}`);
  const response = await fetch(file._links.content.href, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`India Code replied ${response.status}`);
  const folder = await mkdtemp(join(tmpdir(), "corpus-"));
  try {
    await writeFile(join(folder, "act.pdf"), Buffer.from(await response.arrayBuffer()));
    execFileSync("pdftotext", ["-layout", join(folder, "act.pdf"), join(folder, "act.txt")]);
    return (await readFile(join(folder, "act.txt"), "utf8")).split("\f").map(cleanPage).join("\n");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function cleanPage(page: string): string {
  const lines = page.split("\n")
    // Pieces of the slanted watermark, and footnote marks standing alone.
    .map((line) => line.replace(/\s{8,}[A-Za-z]{1,3}\s*$/, ""))
    .filter((line) => !/^\s*(?:[A-Za-z]{1,2}|\d{1,3}|\*[\s*]*)\s*$/.test(line));
  // Footnotes sit below a gap at the foot of the page, numbered from 1 and describing amendments.
  const notes = lines.findIndex((line, i) => i > 0 && !lines[i - 1]!.trim() && !line.includes("—")
    && /^\s{0,6}(?:\d{1,2}\.|\*)\s+(?:Subs\.|Ins\b|Added|Omitted|Rep\.|Renumbered|Re-numbered|Numbered|The (?:words?|brackets|figures|letters|proviso|Explanation|original|Act|Amendment)|Clause|Cls?\.|Sub-section|Section|Now |See |Vide |Certain |Extended|Amended|For |This |As to|Words|Brought|Enforced|\d)/.test(line));
  return (notes < 0 ? lines : lines.slice(0, notes)).join("\n")
    .replace(/(^|[\s“(])\d{1,2}(?=\[)/g, "$1");
}

/** Letters only, with where each one came from, so layout and footnote marks don't matter. */
function letters(text: string) {
  let plain = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/[a-z]/i.test(text[i]!)) { plain += text[i]!.toLowerCase(); at.push(i); }
  }
  return { plain, at };
}

/** The line that starts a section, such as "73.Compensation…" or "1[18A. …". */
const headingOf = (number: string, flags = "m") => new RegExp(`^[ \\t]*(?:\\d{0,2}\\[)?[ \\t]*${number}\\.(?!\\d)`, flags);

/** The full wording of each section: from where its first paragraph starts to where the next section starts. */
function fullTexts(pdf: string, sections: { number: string; text: string }[]): (string | null)[] {
  const { plain, at } = letters(pdf);
  let from = 0;
  const starts = sections.map(({ number, text }) => {
    const opening = letters(text).plain;
    const heading = headingOf(number);
    for (const length of [60, 30, 16]) {
      // The list of contents has the numbers too, but not the wording that follows them.
      for (let hit = plain.indexOf(opening.slice(0, length), from); hit >= 0; hit = plain.indexOf(opening.slice(0, length), hit + 1)) {
        const start = at[hit]!;
        const before = pdf.slice(Math.max(0, start - 600), start);
        const head = heading.exec(before);
        if (!head) continue;
        from = hit + 1;
        return { head: start - before.length + head.index, start };
      }
    }
    return null;
  });
  return starts.map((section, i) => {
    if (!section) return null;
    let end = starts.slice(i + 1).find(Boolean)?.head;
    // If the next section was not located, its number still marks where this one stops.
    if (i + 1 < starts.length && !starts[i + 1]) {
      const next = headingOf(sections[i + 1]!.number).exec(pdf.slice(section.start));
      if (!next) return null;
      end = section.start + next.index;
    }
    const body = pdf.slice(section.start, end)
      .split(/^\s*(?:STATE AMENDMENTS?|(?:THE )?(?:FIRST |SECOND )?SCHEDULE\b.*|\d{0,2}\[?(?:CHAPTER|PART) [IVXLA-Z0-9]+\]?)\s*$/m)[0]!;
    // One line for each sub-section, clause, proviso or explanation.
    return body.replace(/\s*\n\s*(?!\(|\[\(|Explanation|Provided|Illustration)/g, " ").split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  });
}

const folder = new URL("../corpus/", import.meta.url);
await mkdir(folder, { recursive: true });
for (const [key, actId, title] of ACTS) {
  const first = await page(actId, 0);
  const items = first.items;
  for (let i = 1; i < first.pages; i++) items.push(...(await page(actId, i)).items);
  const value = (item: Metadata, name: string) => item[`dc.${name}`]?.[0]?.value ?? "";
  const sections = items
    .filter((item: Metadata) => value(item, "identifier.repealed") !== "true")
    .sort((a: Metadata, b: Metadata) => Number(value(a, "identifier.order_number")) - Number(value(b, "identifier.order_number")))
    .map((item: Metadata) => ({
      number: value(item, "identifier.section_number").replace(/\.$/, "").trim(),
      title: plain(value(item, "title")).replace(/\.$/, ""),
      text: plain(value(item, "identifier.section_page_note")),
    }))
    .filter((section: { number: string; text: string }) => section.number && section.text.length > 20);
  if (!sections.length) throw new Error(`No sections came back for ${title}`);
  let short = 0;
  fullTexts(await actText(actId), sections).forEach((full, i) => {
    const section = sections[i]!;
    if (full && letters(full).plain.length >= letters(section.text).plain.length * 0.9) section.text = full;
    else short++;
  });
  const act = { key, title, source: "https://indiacode.gov.in/", fetched: new Date().toISOString().slice(0, 10), sections };
  await writeFile(new URL(`${key}.json`, folder), `${JSON.stringify(act, null, 1)}\n`);
  console.log(`${title}: ${sections.length} sections, ${short} with the first paragraph only`);
}

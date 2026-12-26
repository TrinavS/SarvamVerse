import type { Flow } from "./traffic.ts";

export interface DiagramNode { id: string; name: string; detail: string }
export interface DiagramArrow { from: string; to: string; label: string; /** Real message names seen on the connection. */ seen: string }
export interface Diagram { nodes: DiagramNode[]; arrows: DiagramArrow[] }

export const PAGE_NODE = "page";
const MAX_NODES = 6;
const MAX_ARROWS = 7;

const plain = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const wordsOf = (text: string): string[] => plain(text).match(/[\p{L}\p{M}\p{N}+#]{3,}/gu) ?? [];

/**
 * Keeps only what can be proven. A proof is a flow's ID, or words copied from the website or the user's notes.
 * An arrow that cites a flow has to join the page to something, in the direction the data really went.
 */
export function proveDiagram(raw: unknown, flows: Flow[], sources: string): { diagram: Diagram | null; problems: string[] } {
  const { nodes: rawNodes, arrows: rawArrows } = (raw ?? {}) as { nodes?: unknown; arrows?: unknown };
  const problems: string[] = [];
  const all = plain(sources);
  const text = (value: unknown, limit: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "");
  const proofOf = (value: unknown): { flow: Flow | null; words: string } | null => {
    const proof = text(value, 300);
    const flow = flows.find(({ id }) => id === /^\W*(F\d+)\b/.exec(proof)?.[1]) ??
      // Some replies name the server instead of the flow.
      flows.find(({ place }) => plain(proof).includes(plain(place))) ?? null;
    if (flow) return { flow, words: `${flow.place} ${flow.names.map(({ name }) => name).join(" ")} ${flow.fields.join(" ")}` };
    return proof.length >= 4 && all.includes(plain(proof)) ? { flow: null, words: proof } : null;
  };

  const nodes: DiagramNode[] = [{ id: PAGE_NODE, name: "Website", detail: "in your browser" }];
  for (const item of Array.isArray(rawNodes) ? rawNodes : []) {
    const id = text(item?.id, 40);
    const name = text(item?.name, 40);
    if (id === PAGE_NODE) {
      if (name) nodes[0]!.name = name;
      continue;
    }
    if (!id || !name || nodes.some((node) => node.id === id) || nodes.length >= MAX_NODES) continue;
    const proof = proofOf(item.proof);
    // The proof also has to be about this box, not just be a real quote.
    const related = proof && (wordsOf(name).some((word) => wordsOf(proof.words).includes(word)) || (proof.flow && /server|backend|api|engine/i.test(name)));
    if (!related) {
      problems.push(`Box "${name}" has no proof. Its proof must be a flow ID, or words copied exactly from the website or notes that name it.`);
      continue;
    }
    nodes.push({ id, name, detail: text(item.detail, 60) });
  }

  const arrows: DiagramArrow[] = [];
  for (const item of Array.isArray(rawArrows) ? rawArrows : []) {
    const [from, to, label] = [text(item?.from, 40), text(item?.to, 40), text(item?.label, 48)];
    if (arrows.length >= MAX_ARROWS || !label || from === to) continue;
    // One line can carry a few different things, explained one after another.
    const same = arrows.filter((arrow) => arrow.from === from && arrow.to === to);
    if (same.length >= 3 || same.some((arrow) => plain(arrow.label) === plain(label))) continue;
    if (![from, to].every((id) => nodes.some((node) => node.id === id))) continue;
    const proof = proofOf(item.proof);
    if (!proof) {
      problems.push(`Arrow "${label}" has no proof. Use a flow ID or an exact quote.`);
      continue;
    }
    if (proof.flow && (proof.flow.way === "sends" ? from : to) !== PAGE_NODE) {
      problems.push(`Arrow "${label}" cites ${proof.flow.id}, where the page ${proof.flow.way} data, so it must go ${proof.flow.way === "sends" ? "from" : "to"} "${PAGE_NODE}".`);
      continue;
    }
    // Something only the notes can show must not be drawn as if the browser had seen it.
    const names = proof.flow?.names.map(({ name }) => name) ?? [];
    const chosen = (Array.isArray(item.messages) ? item.messages : []).filter((name: unknown) => names.includes(name as string));
    arrows.push({ from, to, label, seen: (chosen.length ? chosen : same.length ? [] : names.slice(-2)).slice(0, 2).join(", ") });
  }
  const used = nodes.filter(({ id }) => arrows.some(({ from, to }) => from === id || to === id));
  return { diagram: arrows.length && used.length > 1 ? { nodes: used, arrows } : null, problems };
}

export interface Placed { x: number; y: number }
export const BOX = { width: 340, height: 150 };
/** Few boxes leave room to draw everything larger. */
export const zoomFor = (nodes: number) => (nodes === 2 ? 1.35 : 1);

/** Up to 3 boxes a row. The second row runs backwards, so neighbours stay close. */
export function place(diagram: Diagram): Map<string, Placed> {
  const order: string[] = [];
  const queue = [diagram.nodes[0]!.id];
  while (order.length < diagram.nodes.length) {
    const id = queue.shift() ?? diagram.nodes.find((node) => !order.includes(node.id))!.id;
    if (order.includes(id)) continue;
    order.push(id);
    for (const { from, to } of diagram.arrows) {
      if (from === id) queue.push(to);
      if (to === id) queue.push(from);
    }
  }
  const twoRows = order.length > 3;
  const columns = order.length === 2 ? [410, 1190] : [220, 760, 1300];
  return new Map(order.map((id, i) => [id, {
    x: columns[i < 3 ? i : 5 - i]!, y: twoRows ? (i < 3 ? 230 : 670) : 450,
  }]));
}

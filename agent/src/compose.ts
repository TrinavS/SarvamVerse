import { BOX, place, zoomFor, type Diagram } from "./diagram.ts";
import type { Box, Shot } from "./explore.ts";

export const VIDEO_SIZE = { width: 1920, height: 1080 };

export type Cue =
  | { kind: "site"; say: string; ms: number; shot: number; /** Start of a run of sentences on this shot, and its total time. */ run: number | null; again: boolean; box: Box | null }
  | { kind: "diagram"; say: string; ms: number; /** Index of the arrow being explained, or -1 for all. */ arrow: number };

interface DrawnArrow { path: string; x: number; y: number; /** Which side of the line the words are on. */ side: "above" | "below" | "beside"; width: number; from: string; to: string; label: string; seen: string }
interface Scenery {
  shots: { src: string; click: Shot["click"]; seconds: number; ready: number }[];
  nodes: { id: string; name: string; detail: string; x: number; y: number }[];
  arrows: DrawnArrow[];
}

function draw(diagram: Diagram): Pick<Scenery, "nodes" | "arrows"> {
  const spots = place(diagram);
  const arrows = diagram.arrows.map(({ from, to, label, seen }) => {
    const [a, b] = [spots.get(from)!, spots.get(to)!];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    // Arrows in opposite directions run side by side.
    const paired = diagram.arrows.some((other) => other.from === to && other.to === from);
    const side = paired ? 30 : 0;
    const [sx, sy] = [uy * side, -ux * side];
    // Where the line leaves each box.
    const edge = Math.min(BOX.width / 2 / Math.max(Math.abs(ux), 1e-6), BOX.height / 2 / Math.max(Math.abs(uy), 1e-6)) + 12;
    const [x1, y1, x2, y2] = [a.x + ux * edge + sx, a.y + uy * edge + sy, b.x - ux * edge + sx, b.y - uy * edge + sy];
    const flat = Math.abs(ux) > Math.abs(uy);
    const away = flat ? 24 : 150;
    return {
      path: `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`,
      x: (x1 + x2) / 2 + uy * away, y: (y1 + y2) / 2 - ux * away, from, to, label, seen,
      side: !flat ? "beside" as const : -ux < 0 ? "above" as const : "below" as const, width: flat ? Math.max(210, length - BOX.width - 20) : 220,
    };
  });
  return { nodes: diagram.nodes.map((node) => ({ ...node, ...spots.get(node.id)! })), arrows };
}

/** A page that plays the film, draws the diagram and shows captions. The recorder films this page. */
export function composePage(shots: Shot[], files: string[], diagram: Diagram | null): string {
  const scenery: Scenery = {
    shots: shots.map(({ click, seconds, ready }, i) => ({ src: files[i]!, click, seconds, ready })),
    ...(diagram ? draw(diagram) : { nodes: [], arrows: [] }),
  };
  // "<" is escaped so that text from a website can't end the script.
  return `<!doctype html><meta charset="utf-8"><title>Video</title><style>${STYLE}</style>
<div id="stage"><div id="site"><div id="films"></div><div id="ring"></div>
<svg id="pointer" viewBox="0 0 24 24"><path d="M4 2v17l4.6-4.3 3 6.8 3-1.3-3-6.6H18z" fill="#fff" stroke="#111" stroke-width="1.4"/></svg><div id="ripple"></div></div>
<div id="diagram"><div id="board" style="scale:${zoomFor(diagram?.nodes.length ?? 0)}"><svg viewBox="0 0 1600 900"><defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="context-stroke"/></marker></defs></svg></div></div></div>
<p id="caption"></p><script>const SCENERY=${JSON.stringify(scenery).replaceAll("<", "\\u003c")};(${setUp.toString()})(SCENERY,${JSON.stringify(BOX)})</script>`;
}

const STYLE = `
*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#0d1322;color:#fff;font-family:"Noto Sans","Noto Sans Devanagari","Noto Sans Tamil",sans-serif}
#stage{position:absolute;left:160px;top:24px;width:1600px;height:900px;overflow:hidden;border-radius:12px;background:#141c30}
#site,#films,#diagram,#diagram svg{position:absolute;inset:0}#site{transform-origin:0 0}
video{position:absolute;inset:0;width:1600px;height:900px;opacity:0;transition:opacity .35s}video.on{opacity:1}
#ring{position:absolute;border:4px solid #ffb020;border-radius:10px;box-shadow:0 0 0 4px #ffb02040;opacity:0;transition:opacity .4s}
#pointer{position:absolute;width:44px;left:0;top:0;opacity:0;filter:drop-shadow(0 2px 4px #0009)}
#ripple{position:absolute;width:70px;height:70px;margin:-35px;border:5px solid #ffb020;border-radius:50%;opacity:0}
#board{position:absolute;inset:0;transform-origin:50% 50%}#diagram{background:#141c30;opacity:0;transition:opacity .4s}#diagram.on{opacity:1}
.node{position:absolute;display:grid;align-content:center;gap:4px;padding:10px 18px;text-align:center;border:3px solid #5a78d8;border-radius:16px;background:#1e2a4a;opacity:0;scale:.85;transition:opacity .5s,scale .5s,border-color .4s}
.node.on{opacity:1;scale:1}.node.now{border-color:#ffb020}.node b{font-size:30px;line-height:1.2}.node span{font-size:21px;line-height:1.25;color:#b9c5e6}
.labels{position:absolute;display:grid;gap:14px;text-align:center;translate:-50% -50%}.labels.above{translate:-50% -100%}.labels.below{translate:-50% 0}.label{font-size:23px;line-height:1.2;font-weight:600;opacity:0;transition:opacity .4s}
.label.on{opacity:.6}.label.now{opacity:1}.label code{display:block;margin-top:3px;font:500 17px/1.25 "Noto Sans Mono",monospace;color:#8fd0ff;overflow-wrap:anywhere}
.arrow{fill:none;stroke:#5a78d8;stroke-width:5;opacity:0;transition:opacity .4s,stroke .4s}.arrow.on{opacity:.55}.arrow.now{opacity:1;stroke:#ffb020}
.dot{fill:#ffe0a0;opacity:0}.dot.now{opacity:1}
#caption{position:absolute;left:120px;right:120px;top:924px;height:156px;margin:0;display:grid;place-content:center;text-align:center;font-size:36px;line-height:1.4;font-weight:500;text-wrap:balance}`;

/** Runs in the page, so it can't use anything defined outside itself. */
function setUp({ shots, nodes, arrows }: Scenery, size: { width: number; height: number }) {
  const $ = (id: string) => document.getElementById(id)!;
  const add = <T extends HTMLElement>(parent: HTMLElement, tag: string, className: string) => {
    const el = document.createElement(tag) as T;
    el.className = className;
    parent.append(el);
    return el;
  };
  const films = shots.map(({ src }) => {
    const film = add<HTMLVideoElement>($("films"), "video", "");
    film.muted = true;
    film.preload = "auto";
    film.src = src;
    return film;
  });
  const boxes = nodes.map(({ name, detail, x, y }) => {
    const box = add($("board"), "div", "node");
    Object.assign(box.style, { left: `${x - size.width / 2}px`, top: `${y - size.height / 2}px`, width: `${size.width}px`, height: `${size.height}px` });
    add(box, "b", "").textContent = name;
    if (detail) add(box, "span", "").textContent = detail;
    return box;
  });
  const svg = document.querySelector("#diagram svg")!;
  const svgAdd = (tag: string, attributes: Record<string, string>, parent: Element = svg) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    parent.append(el);
    return el;
  };
  // Things that travel along the same line are listed together, in order.
  const stacks = new Map<string, HTMLElement>();
  const lines = arrows.map(({ path, x, y, side, width, label, seen }) => {
    const line = svgAdd("path", { d: path, class: "arrow", "marker-end": "url(#tip)" });
    const dots = [0, 1, 2].map((i) => {
      const dot = svgAdd("circle", { r: "9", class: "dot" });
      svgAdd("animateMotion", { path, dur: "1.8s", begin: `${-0.6 * i}s`, repeatCount: "indefinite" }, dot);
      return dot;
    });
    const stack = stacks.get(path) ?? add($("board"), "div", `labels ${side}`);
    if (!stacks.has(path)) Object.assign(stack.style, { left: `${x}px`, top: `${y}px`, width: `${width}px` });
    stacks.set(path, stack);
    const tag = add(stack, "div", "label");
    tag.textContent = label;
    if (seen) add(tag, "code", "").textContent = seen;
    return { line, dots, tag };
  });

  let current = -1;
  let timers: number[] = [];
  const shown = new Set<number>();
  const later = (run: () => void, ms: number) => timers.push(window.setTimeout(run, ms));

  const move = (box: Box | null, ms: number) => {
    const site = $("site");
    const view = (scale: number) => {
      const [cx, cy] = box ? [box.x + box.width / 2, box.y + box.height / 2] : [800, 450];
      const x = Math.min(0, Math.max(1600 - 1600 * scale, 800 - cx * scale));
      const y = Math.min(0, Math.max(900 - 900 * scale, 450 - cy * scale));
      return `translate(${x}px,${y}px) scale(${scale})`;
    };
    // Wide things need less zoom to stay inside the frame.
    const scale = box ? Math.max(1.05, Math.min(1.75, 1300 / box.width, 700 / box.height)) : 1;
    site.style.transition = "transform 1.1s cubic-bezier(.4,0,.2,1)";
    site.style.transform = view(scale);
    // Keep drifting, so the picture is never completely still.
    later(() => {
      site.style.transition = `transform ${Math.max(ms - 1_100, 800)}ms linear`;
      site.style.transform = view(scale + 0.06);
    }, 1_100);
    const ring = $("ring");
    if (box && box.width < 1100) Object.assign(ring.style, { left: `${box.x - 9}px`, top: `${box.y - 9}px`, width: `${box.width + 18}px`, height: `${box.height + 18}px`, opacity: "1" });
    else ring.style.opacity = "0";
  };

  const follow = () => {
    requestAnimationFrame(follow);
    const click = shots[current]?.click;
    const pointer = $("pointer");
    const ripple = $("ripple");
    const now = films[current]?.currentTime ?? 0;
    const ready = shots[current]?.ready ?? 0;
    if (click && now > click.at + 1.1 && now < ready - 0.5) films[current]!.currentTime = ready;
    if (!click || now > click.at + 1) {
      pointer.style.opacity = ripple.style.opacity = "0";
      return;
    }
    const part = Math.min(1, Math.max(0, (now - 0.15) / Math.max(click.at - 0.25, 0.1)));
    const eased = part * part * (3 - 2 * part);
    pointer.style.opacity = "1";
    pointer.style.transform = `translate(${900 + (click.x - 900) * eased}px,${620 + (click.y - 620) * eased}px)`;
    const since = (now - click.at) / 0.6;
    Object.assign(ripple.style, { left: `${click.x}px`, top: `${click.y}px`, opacity: String(since > 0 && since < 1 ? 1 - since : 0), scale: String(0.3 + Math.max(0, since)) });
  };
  follow();

  const play = (cue: Cue) => {
    timers.forEach(clearTimeout);
    timers = [];
    $("caption").textContent = cue.say;
    $("diagram").classList.toggle("on", cue.kind === "diagram");
    if (cue.kind === "diagram") {
      films[current]?.pause();
      if (cue.arrow >= 0) shown.add(cue.arrow);
      else arrows.forEach((_, i) => shown.add(i));
      const now = (i: number) => cue.arrow < 0 || i === cue.arrow;
      lines.forEach(({ line, dots, tag }, i) => {
        // Every copy of a shared line lights up, so a dim one is never drawn on top.
        const lit = arrows.some((other, j) => other.path === arrows[i]!.path && now(j));
        line.classList.toggle("on", shown.has(i));
        line.classList.toggle("now", lit && shown.has(i));
        tag.classList.toggle("on", shown.has(i));
        tag.classList.toggle("now", now(i));
        dots.forEach((dot) => dot.classList.toggle("now", now(i)));
      });
      boxes.forEach((box, i) => {
        const touches = (arrow: number) => [arrows[arrow]!.from, arrows[arrow]!.to].includes(nodes[i]!.id);
        box.classList.toggle("on", [...shown].some(touches));
        box.classList.toggle("now", cue.arrow >= 0 && touches(cue.arrow));
      });
      return;
    }
    const film = films[cue.shot]!;
    const { click, seconds, ready } = shots[cue.shot]!;
    // Loading is cut out.
    const cut = click && !cue.again ? Math.max(0, ready - click.at - 1.6) : 0;
    let before = 0;
    if (cue.run !== null) {
      const from = cue.again && click ? Math.max(ready, click.at + 0.8) : 0;
      films.forEach((other) => { if (other !== film) other.pause(); other.classList.toggle("on", other === film); });
      film.currentTime = from;
      // A short film is slowed down rather than frozen.
      film.playbackRate = Math.min(1, Math.max(0.5, (seconds - from - cut - 0.2) / (cue.run / 1000)));
      void film.play();
      current = cue.shot;
      if (click && !cue.again) before = Math.min(((click.at + 0.7) / film.playbackRate) * 1000, cue.ms * 0.7);
    }
    if (before) move(null, before);
    if (before) later(() => move(cue.box, cue.ms - before), before);
    else move(cue.box, cue.ms);
  };
  Object.assign(window, { play, ready: Promise.all(films.map((film) => new Promise<void>((resolve, reject) => {
    if (film.readyState >= 2) resolve();
    film.onloadeddata = () => resolve();
    film.onerror = () => reject(new Error("A piece of film could not be played"));
  }))).then(() => document.fonts.ready).then(() => true) });
}

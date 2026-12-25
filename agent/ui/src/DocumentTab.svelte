<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  let file = $state<File | null>(null);
  let reading = $state(false);
  let error = $state("");

  async function upload(chosen: File, allow: boolean) {
    file = chosen;
    reading = true;
    error = "";
    desk.problem = null;
    try {
      const query = new URLSearchParams({ token: location.hash.slice(1), name: chosen.name, send: allow ? "yes" : "no" });
      const response = await fetch(`/document?${query}`, { method: "POST", body: chosen });
      if (!response.ok) error = await response.text() || l.problems.type;
    } catch {
      error = l.problems.type;
    }
    reading = false;
  }
  function choose(event: Event & { currentTarget: HTMLInputElement }) {
    const [chosen] = event.currentTarget.files ?? [];
    event.currentTarget.value = "";
    if (chosen) void upload(chosen, false);
  }
</script>

{#snippet picker(label: string)}
  <label class="pick">{label}<input type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" onchange={choose} disabled={reading} /></label>
{/snippet}

{#if reading}
  <p class="summary" role="status">{l.reading}</p>
{:else if desk.problem === "scan" && file}
  <div class="card">
    <h2>{l.sendTitle}</h2>
    <p>{l.sendNote}</p>
    <div class="choices">
      <button type="button" class="yes" onclick={() => upload(file!, true)}>{l.sendYes}</button>
      <button type="button" onclick={() => { desk.problem = null; }}>{l.no}</button>
    </div>
  </div>
{:else if desk.problem || error}
  <p class="notice" role="alert">{error || l.problems[desk.problem!]}</p>
{/if}

{#if desk.document}
  <div class="status"><h1>{desk.document.name}</h1>
    <div class="choices">{@render picker(l.another)}<button type="button" onclick={() => send({ type: "forget-document" })}>{l.forget}</button></div></div>
  {#if desk.thinking}<p class="summary" role="status">{l.thinking}</p>{/if}
  {#each desk.answers as answer}
    <article class="answer">
      <p class="reason">{answer.question}</p>
      <p class="summary">{answer.text}</p>
      {#each answer.sources as source}<blockquote>{source.quote}<cite>{l.page} {source.page}</cite></blockquote>{/each}
    </article>
  {/each}
  <h2>{l.points}</h2>
  {#if !desk.points}<p class="reason" role="status">{l.pointsWait}</p>
  {:else if !desk.points.length}<p class="reason">{l.pointsNone}</p>
  {:else}
    <ul class="points">{#each desk.points as point}<li>{point.text}<blockquote>{point.quote}<cite>{l.page} {point.page}</cite></blockquote></li>{/each}</ul>
  {/if}
  <details><summary>{l.whole}</summary>{#each desk.document.clauses as clause}<p class="clause">{clause.text}</p>{/each}</details>
  <p class="reason">{GUIDANCE[language]!.notAdvice}</p>
{:else if !reading && desk.problem !== "scan"}
  <div class="drop">
    <h1>{l.tabs.document}</h1>
    <p>{l.about.document}</p>
    {@render picker(l.add)}
    <p class="reason">{l.types}</p>
    <p class="reason">{l.privacy}</p>
  </div>
{/if}

<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { moreText } from "./more-text.ts";

  let { desk, l, language, retryLabel, send }: { desk: Desk; l: LegalText; language: string; retryLabel: string; send: (message: FromUi) => void } = $props();
  const w = $derived(moreText(language));
</script>

{#if desk.thinking}
  <div class="empty-panel empty-centered" role="status">
    <span class="spinner" aria-hidden="true"></span>
    <p class="summary">{l.thinking}</p>
  </div>
{:else if !desk.law}
  <div class="empty-panel empty-centered">
    <p class="summary">{w.lawLead}</p>
    <p class="reason">{w.lawNote}</p>
  </div>
{:else}
  <article class="answer">
    <p class="reason">{desk.law.question}</p>
    {#if !desk.law.answer}
      <div class="law-error" role="alert">
        <p class="notice">{w.planFailed}</p>
        <button type="button" class="btn-secondary" onclick={() => { desk.thinking = true; send({ type: "text", text: desk.law!.question, replyTo: null }); }}>{retryLabel}</button>
      </div>
    {:else if desk.law.answer.found}
      <p class="summary">{desk.law.answer.text}</p>
      <p class="notice">{w.check}</p>
      {#each desk.law.answer.sources as source}
        <blockquote>{source.quote}<cite>{source.act} · {w.section} {source.section}: {source.title}</cite></blockquote>
        <details><summary>{w.read} ({source.section})</summary><p class="clause">{source.text}</p></details>
      {/each}
    {:else}
      <p class="summary">{w.noLaw}</p>
      {#if desk.law.answer.related.length}
        <p>{w.related}</p>
        {#each desk.law.answer.related as item}
          <details><summary>{item.act} · {w.section} {item.section}: {item.title}</summary><p class="clause">{item.text}</p></details>
        {/each}
      {/if}
    {/if}
    {#if desk.law.answer}<p class="reason">{w.asOf} {desk.law.answer.fetched}. {w.lawNote}</p>{/if}
  </article>

  {#if desk.law.judgmentsReady}
    <div class="choices"><button type="button" disabled={desk.judgments === "busy"} onclick={() => { desk.judgments = "busy"; send({ type: "find-judgments" }); }}>{w.judgments}</button></div>
    <p class="reason">{w.judgmentsNote}</p>
    {#if desk.judgments && desk.judgments !== "busy"}
      <ul class="points">{#each desk.judgments as item}<li><a class="text-link" href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a><p class="reason">{item.court} {item.date}</p><p>{item.snippet}</p></li>{:else}<li>{w.judgmentsNone}</li>{/each}</ul>
      <p class="reason">{w.poweredBy}</p>
    {:else if desk.judgments === null}<p class="notice" role="alert">{w.judgmentsNone}</p>{/if}
  {/if}
{/if}

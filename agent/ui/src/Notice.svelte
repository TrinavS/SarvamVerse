<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { ARRIVALS, type Arrival } from "../../src/legal/notice-kinds.ts";
  import Deadlines from "./Deadlines.svelte";
  import { ARRIVED, indexOf, NOTICE_ADVICE, SIGN_TEXT, toolText } from "./tools-text.ts";
  import Upload from "./Upload.svelte";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const w = $derived(toolText(language));
  const index = $derived(indexOf(language));
  const check = $derived(desk.noticeCheck);
  let arrived = $state<Arrival | null>(null);
</script>

{#if desk.notice === null}
  <p class="reason">{w.noticeNote}</p>
  <fieldset class="chip-group"><legend class="hidden">{w.noticeNote}</legend>
    {#each ARRIVALS as way}
      <label class={["chip", { selected: arrived === way }]}>
        <input type="radio" name="arrived" value={way} bind:group={arrived} />
        {#if arrived === way}<span class="chip-check" aria-hidden="true">✓</span>{/if}
        <span>{ARRIVED[way][index]}</span>
      </label>
    {/each}
  </fieldset>
  {#if arrived}<Upload path="/notice" query={{ arrived }} label={l.add} {l} {language} /><p class="reason">{l.privacy}</p>{/if}
{:else}
  <div class="status"><strong>{desk.notice}</strong><button type="button" onclick={() => { arrived = null; send({ type: "forget-notice" }); }}>{w.remove}</button></div>
  {#if check === "busy"}<p class="summary" role="status">{w.busy}</p>
  {:else if check === null}<p class="notice" role="alert">{w.failed}</p>{/if}
  {#if check && check !== "busy"}
    <div class={check.level === "strong" ? "clash" : "card"} role="status">
      <h2>{check.level === "strong" ? w.strong : w.unknown}</h2>
      {#if check.level === "strong"}<p>{w.strongNote}</p>{/if}
      {#each check.signs as { sign, source }}
        <div><strong>{SIGN_TEXT[sign][index]}</strong>{#if source}<blockquote>{source.quote}<cite>{l.page} {source.page}</cite></blockquote>{/if}</div>
      {/each}
      <p>{w.dontIgnore} {w.ownNumber}</p>
    </div>
    <h2>{w.howCheck}</h2>
    <p>{NOTICE_ADVICE[check.kind].steps[index]}</p>
    {#if NOTICE_ADVICE[check.kind].link}<a class="button" href={NOTICE_ADVICE[check.kind].link} target="_blank" rel="noreferrer">{w.openCheck}</a>{/if}
    {#if check.sender}<h2>{w.sender}</h2><blockquote>{check.sender.quote}<cite>{l.page} {check.sender.page}</cite></blockquote>{/if}
    {#if check.wants.length}
      <h2>{w.wants}</h2>
      <ul class="points">{#each check.wants as want}<li>{want.text}<blockquote>{want.quote}<cite>{l.page} {want.page}</cite></blockquote></li>{/each}</ul>
    {/if}
    <Deadlines {desk} of="notice" {l} {language} {send} />
  {/if}
{/if}

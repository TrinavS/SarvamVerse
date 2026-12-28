<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { toolText } from "./tools-text.ts";
  import { moreText } from "./more-text.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const w = $derived(toolText(language));
  const m = $derived(moreText(language));
  let picks = $state<number[]>([]);
  $effect(() => { void desk.findings; picks = []; });
  const count = (verdict: string) => desk.lines.reduce((sum, { checks }) => sum + checks.filter((check) => check.verdict === verdict).length, 0);
  const guide = $derived(GUIDANCE[language]!);
</script>

{#if desk.lines.length || desk.partial || desk.liveError || desk.summary || desk.findings.length || desk.scam}
  <p class="reason">{desk.document ? `${l.withDocument} ${desk.document.name}` : l.withoutDocument}</p>
{/if}

{#if desk.liveError}<p class="notice" role="alert">{l.lost}</p>{/if}
{#if desk.summary}<div class="card"><h2>{desk.summary}</h2></div>{/if}
{#if desk.findings.length}
  <div class="card">
    <h2>{w.write}</h2>
    <p>{w.writeNote}</p>
    {#each desk.findings as finding, i}
      <label class="switch"><input type="checkbox" value={i} bind:group={picks} /><span>{finding.claim} <span class="reason">({l[finding.verdict]})</span></span></label>
    {/each}
    <div class="choices"><button type="button" class="yes" disabled={!picks.length} onclick={() => send({ type: "confirm-start", picks: [...picks], language: language === "hi-IN" ? "hi" : "en" })}>{w.writeButton}</button></div>
  </div>
{/if}
{#if desk.document && desk.lines.length}
  <p class="tally"><span class="red">{l.contradicts}: {count("contradicts")}</span><span class="amber">{l.not_written}: {count("not_written")}</span><span class="green">{l.agrees}: {count("agrees")}</span></p>
{/if}
{#if desk.scam}
  <p class="notice" role="status">{desk.scam.level === "none" ? guide.noSigns : guide.someSigns}</p>
  <ul>{#each desk.scam.signs as sign}<li>{guide.signs[sign]}</li>{/each}</ul>
  {#if desk.scam.signs.length}<p class="suggest"><strong>{m.reply}</strong> {m.replyScam}</p>{/if}
{/if}

{#if desk.lines.length || desk.partial}
  <ol class="talk-lines">
    {#each desk.lines as line (line.id)}
      <li>
        <p>{line.text}</p>
        {#if line.state === "waiting"}<p class="reason">{l.waiting}</p>{:else if line.state === "failed"}<p class="notice">{l.failedCheck}</p>{/if}
        {#each line.checks as check}
          {#if check.verdict === "contradicts"}
            <div class="clash" role="alert">
              <h2>{l.contradicts}</h2>
              <dl><dt>{l.said}</dt><dd>{check.claim}</dd><dt>{l.written}</dt><dd>{check.quote}<cite>{l.page} {check.page}</cite></dd></dl>
              <p>{check.note}</p>
              <p class="suggest"><strong>{m.reply}</strong> {m.replyClash(check.quote, check.page)}</p>
            </div>
          {:else if check.verdict === "not_written"}
            <div class="unwritten"><strong>{l.not_written}:</strong> {check.claim}<p class="suggest"><strong>{m.reply}</strong> {m.replyMissing}</p></div>
          {/if}
        {/each}
      </li>
    {/each}
    {#if desk.partial}<li class="partial">{desk.partial}</li>{/if}
  </ol>
{:else}
  <div class="empty-panel empty-centered">
    <svg class="empty-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-14 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
    </svg>
    <p class="summary">{l.nothing}</p>
    <p class="reason">{desk.document ? `${l.withDocument} ${desk.document.name}` : l.withoutDocument}</p>
  </div>
{/if}
{#if desk.document}<p class="reason">{guide.notAdvice}</p>{/if}

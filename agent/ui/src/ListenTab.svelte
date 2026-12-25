<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";

  let { desk, l, language }: { desk: Desk; l: LegalText; language: string } = $props();
  const count = (verdict: string) => desk.lines.reduce((sum, { checks }) => sum + checks.filter((check) => check.verdict === verdict).length, 0);
  const guide = $derived(GUIDANCE[language]!);
</script>

<div class="status"><h1>{desk.live === "on" ? l.listening : l.tabs.listen}</h1></div>
<p class="reason">{desk.document ? `${l.withDocument} ${desk.document.name}` : l.withoutDocument}</p>

{#if desk.liveError}<p class="notice" role="alert">{l.lost}</p>{/if}
{#if desk.summary}<div class="card"><h2>{desk.summary}</h2></div>{/if}
{#if desk.document && desk.lines.length}
  <p class="tally"><span class="red">{l.contradicts}: {count("contradicts")}</span><span class="amber">{l.not_written}: {count("not_written")}</span><span class="green">{l.agrees}: {count("agrees")}</span></p>
{/if}
{#if desk.scam}
  <p class="notice" role="status">{desk.scam.level === "none" ? guide.noSigns : guide.someSigns}</p>
  <ul>{#each desk.scam.signs as sign}<li>{guide.signs[sign]}</li>{/each}</ul>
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
            </div>
          {:else if check.verdict === "not_written"}
            <div class="unwritten"><strong>{l.not_written}:</strong> {check.claim}</div>
          {/if}
        {/each}
      </li>
    {/each}
    {#if desk.partial}<li class="partial">{desk.partial}</li>{/if}
  </ol>
{:else}
  <p class="summary">{l.nothing}</p>
{/if}
{#if desk.document}<p class="reason">{guide.notAdvice}</p>{/if}

<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import Upload from "./Upload.svelte";
  import { moreText } from "./more-text.ts";

  let { desk, l, language }: { desk: Desk; l: LegalText; language: string } = $props();
  const w = $derived(moreText(language));
</script>

<h2>{w.compare}</h2>
<p class="reason">{w.compareNote}</p>
<Upload path="/compare" label={w.choose} {l} {language} />
{#if desk.comparison === null}<p class="notice" role="alert">{w.planFailed}</p>
{:else if desk.comparison}
  <h3>{w.changes}: {desk.comparison.name}</h3>
  <p class="reason">{w.unchanged} {desk.comparison.same}</p>
  {#if desk.comparison.changes.length && desk.comparison.unexplained}<p class="notice" role="status">{w.unexplained}</p>{/if}
  {#each desk.comparison.changes as change (change.id)}
    <article class={["trap", change.effect === "worse" ? "red" : "amber"]}>
      <h3><span class="badge">{w[change.status]}</span> {change.kind ? w[change.kind] : ""} · {w[change.effect]}</h3>
      {#if change.means}<p>{change.means}</p>{/if}
      {#if change.status === "changed" && (change.numbers.before.length || change.numbers.after.length)}
        <p><strong>{w.figures}:</strong> {change.numbers.before.join(", ") || "—"} → {change.numbers.after.join(", ") || "—"}</p>
      {/if}
      {#if change.before}<blockquote>{change.before.text}<cite>{w.before}, {l.page} {change.before.page}</cite></blockquote>{/if}
      {#if change.after}
        <blockquote>
          {#if change.marked.length}{#each change.marked as part}{#if part.added}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}{:else}{change.after.text}{/if}
          <cite>{w.after}, {l.page} {change.after.page}</cite>
        </blockquote>
      {/if}
    </article>
  {:else}<p>{w.noChanges}</p>{/each}
{/if}

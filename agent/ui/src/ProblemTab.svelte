<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";
  import { CATEGORIES, CATEGORY_NAMES, type Category } from "../../src/legal/routes.ts";
  import { indexOf } from "./tools-text.ts";
  import { moreText } from "./more-text.ts";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const w = $derived(moreText(language));
  const at = $derived(indexOf(language));
  let category = $state<Category>("other");
  let party = $state("");
  let amount = $state("");
  let date = $state("");
  $effect(() => {
    const facts = desk.problem_?.facts;
    if (facts) ({ category, party, date } = facts), amount = facts.amount ? String(facts.amount) : "";
  });
  function update(event: SubmitEvent) {
    event.preventDefault();
    send({ type: "problem-set", category, party, amount: Number(amount.replace(/[,₹\s]/g, "")) || 0, date });
  }
</script>

{#if desk.thinking}<p class="summary" role="status">{l.thinking}</p>{/if}
{#if desk.problemFailed}<p class="notice" role="alert">{w.planFailed}</p>{/if}

{#if !desk.problem_}
  <div class="empty-panel empty-centered">
    <p class="summary">{w.problemLead}</p>
    <p class="reason">{w.problemExample}</p>
  </div>
{:else}
  {const plan = $derived(desk.problem_.plan)}
  {const law = $derived(desk.problem_.law)}
  {const story = $derived(desk.problem_.story)}
  <form class="card facts" onsubmit={update}>
    <h2>{w.your}</h2>
    <p class="reason">{story}</p>
    <label>{w.category}<select bind:value={category}>{#each CATEGORIES as item}<option value={item}>{CATEGORY_NAMES[item][at]}</option>{/each}</select></label>
    <label>{w.party}<input bind:value={party} maxlength="120" /></label>
    <label>{w.amount}<input bind:value={amount} inputmode="numeric" /></label>
    <label>{w.date}<input type="date" bind:value={date} /></label>
    <div class="choices"><button class="yes">{w.update}</button><button type="button" onclick={() => send({ type: "problem-clear" })}>{w.again}</button></div>
  </form>

  {#each plan.warnings as warning}<p class="notice" role="alert">{warning[at]}</p>{/each}
  <h2>{w.steps}</h2>
  <ol class="route">
    {#each plan.steps as step}
      <li>
        <strong>{step.title[at]}</strong>
        <p>{step.detail[at]}</p>
        {#if step.phone}<a class="text-link" href="tel:{step.phone}">{step.phone}</a>{/if}
        {#if step.url}<a class="text-link" href={step.url} target="_blank" rel="noreferrer">{new URL(step.url).hostname} ↗</a>{/if}
      </li>
    {/each}
  </ol>
  <div class="choices">
    {#if plan.draft}<button type="button" class="yes" onclick={() => send({ type: "problem-draft" })}>{w.draft}</button>{/if}
    <button type="button" onclick={() => send({ type: "problem-case" })}>{w.addCase}</button>
    {#if plan.reminders.length}<button type="button" onclick={() => send({ type: "problem-reminders" })}>{w.remind}</button>{/if}
  </div>
  {#if desk.problemFiles.length}<p class="reason">{w.saved} {desk.problemFiles.join(", ")}</p>{/if}
  {#if plan.reminders.length}<ul>{#each plan.reminders as item}<li>{item.date}: {item.what[at]}</li>{/each}</ul>{/if}

  <h2>{w.evidence}</h2>
  <ul class="checklist">{#each plan.evidence as item (item[0])}<li><label class="switch"><input type="checkbox" /><span>{item[at]}</span></label></li>{/each}</ul>

  {#if law.length}
    <h2>{w.law}</h2>
    {#each law as item}<details><summary>{item.act} · {w.section} {item.section}: {item.title}</summary><p class="clause">{item.text}</p></details>{/each}
  {/if}
{/if}
<p class="reason">{GUIDANCE[language]!.notAdvice}</p>

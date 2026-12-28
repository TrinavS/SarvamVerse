<script lang="ts">
  import Downloads from "./Downloads.svelte";
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { longDate, toolText } from "./tools-text.ts";

  let { desk, of, l, language, send }: { desk: Desk; of: "document" | "notice"; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const w = $derived(toolText(language));
  const list = $derived(desk.deadlines[of]);
  const today = new Date().toLocaleDateString("en-CA");
  const pick = (id: number, date: string) => { if (date) send({ type: "deadline-date", of, id, date }); };
</script>

{#if list !== undefined}
  <h2>{w.dates}</h2>
  {#if list === "busy"}<p class="reason" role="status">{w.busy}</p>
  {:else if list === null}<p class="notice" role="alert">{w.failed}</p>
  {:else}
    {#if desk.unread[of]}<p class="notice" role="status">{w.unreadDates} {desk.unread[of]}</p>{/if}
    {#if !list.length}<p class="reason">{w.noDates}</p>{/if}
    <ul class="points deadlines">
      {#each list as item (item.id)}
        <li>
          <strong>{item.what}</strong>
          {#if item.date}
            <p class="when">{longDate(item.date, language)}{item.monthly ? ` (${w.monthly})` : ""}</p>
            {#if item.date < today}<p class="red">{w.passed}</p>{/if}
          {/if}
          {#if item.options.length}
            {#if !item.date}<p>{w.which}</p>{/if}
            <div class="choices">{#each item.options as option}<button type="button" aria-pressed={item.date === option} onclick={() => pick(item.id, option)}>{longDate(option, language)}</button>{/each}</div>
          {/if}
          {#if item.from}
            <label class="event-date">{w.when} {item.from.event}<input type="date" value={item.from.start ?? ""} onchange={(event) => pick(item.id, event.currentTarget.value)} /></label>
          {/if}
          <blockquote>{item.quote}<cite>{l.page} {item.page}</cite></blockquote>
        </li>
      {/each}
    </ul>
    {#if list.some(({ date }) => date && date >= today)}
      <div class="choices"><button type="button" class="yes" onclick={() => send({ type: "save-deadlines", of })}>{w.remind}</button></div>
      <p class="reason">{w.remindNote}</p>
      {#if desk.reminders.length}<Downloads label={l.saved} files={desk.reminders} />{/if}
    {/if}
  {/if}
{/if}

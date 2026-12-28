<script lang="ts">
  import Downloads from "./Downloads.svelte";
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import type { CaseEvent } from "../../src/legal/casefile.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";
  import { toolText } from "./tools-text.ts";
  import Upload from "./Upload.svelte";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const w = $derived(toolText(language));
  const current = $derived(desk.case!);
  let story = $state("");
  let name = $state("");
  let events = $state<CaseEvent[] | null>(null);
  // The server's copy changes when the user speaks, adds a file or makes the timeline.
  $effect(() => { story = current.story; events = current.events && current.events.map((event) => ({ ...event })); });

  const sourceName = (id: number) => (id ? current.files.find((file) => file.id === id)?.name ?? "" : w.own);
  const plain = () => (events ?? []).filter(({ what }) => what.trim()).map((event) => ({ ...event }));
  function save() {
    desk.caseState = "saving";
    desk.caseFiles = [];
    send({ type: "case-save", name, story, events: plain(), language: language === "hi-IN" ? "hi" : "en" });
  }
</script>

<div class="status"><h1>{w.caseTitle}</h1><button type="button" onclick={() => send({ type: "case-close" })}>{l.back}</button></div>

<h2><label for="story">{w.story}</label></h2>
<p class="reason">{w.storyNote}</p>
<textarea id="story" rows="6" bind:value={story}></textarea>

<h2>{w.evidence}</h2>
{#if current.files.length}
  <ol class="evidence">{#each current.files as file (file.id)}
    <li>{file.name}{#if !file.read} <span class="reason">({w.notRead})</span>{/if} <button type="button" class="copy" onclick={() => send({ type: "case-remove", id: file.id })}>{w.remove}</button></li>
  {/each}</ol>
{/if}
<Upload path="/case" label={w.addFile} {l} {language} canSkip />
<p class="reason">{w.limit} {l.privacy}</p>

<div class="choices"><button type="button" class="yes" disabled={desk.caseState === "busy" || (!story.trim() && !current.files.some(({ read }) => read))}
  onclick={() => { desk.caseState = "busy"; send({ type: "case-build", story }); }}>{desk.caseState === "busy" ? w.busy : w.build}</button></div>
{#if desk.caseState === "failed"}<p class="notice" role="alert">{w.failed}</p>{/if}

{#if events}
  <h2>{w.timeline}</h2>
  <p class="reason">{events.length ? w.timelineNote : w.noEvents}</p>
  {#each events as event, i}
    <div class="event">
      <input type="date" aria-label={w.date} bind:value={event.date} />
      <textarea rows="2" aria-label={w.what} bind:value={event.what}></textarea>
      <button type="button" class="copy" onclick={() => events!.splice(i, 1)}>{w.remove}</button>
      <p class="reason">{sourceName(event.source)}{#if event.quote}: “{event.quote}”{/if}</p>
    </div>
  {/each}
  <div class="choices"><button type="button" onclick={() => events!.push({ date: "", what: "", source: 0, quote: "" })}>{w.addEvent}</button></div>
  <div class="field"><label for="case-name">{w.yourName}</label><input id="case-name" bind:value={name} /></div>
  <div class="choices"><button type="button" class="yes" disabled={desk.caseState === "saving"} onclick={save}>{desk.caseState === "saving" ? l.saving : w.saveCase}</button></div>
  {#if desk.caseFiles.length}
    <Downloads label={l.saved} files={desk.caseFiles} />
    {#if desk.desktop}<button type="button" class="receipt" onclick={() => send({ type: "show-saved" })}>{l.showFolder}</button>{/if}
  {/if}
{/if}
<p>{w.certificate}</p>
<p class="reason">{GUIDANCE[language]!.notAdvice}</p>

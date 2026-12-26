<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { GUIDANCE, LINKS } from "../../src/legal/guidance.ts";
  import FormView from "./FormView.svelte";
  import Notice from "./Notice.svelte";

  let { desk, l, language, send, focus }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void; focus: () => void } = $props();
  const guide = $derived(GUIDANCE[language]!);
</script>

{#if desk.form?.kind === "report"}
  <FormView {desk} {l} {language} {send} />
{:else}
  <h1>{l.tabs.scam}</h1>
  <button type="button" class="threat" onclick={focus}>{l.threat}</button>
  <p>{l.threatNote}</p>
  {#if desk.thinking}<p class="summary" role="status">…</p>{/if}
  {#if desk.scam}
    <div class="card" role="status">
      <h2>{desk.scam.level === "alert" ? guide.alertTitle : desk.scam.level === "watch" ? guide.someSigns : guide.noSigns}</h2>
      {#if desk.scam.signs.length}<p>{l.heardSigns}</p><ul>{#each desk.scam.signs as sign}<li>{guide.signs[sign]}</li>{/each}</ul>{/if}
      {#if desk.scam.level === "alert"}<ul>{#each guide.alertSteps as step}<li>{step}</li>{/each}</ul>{/if}
    </div>
  {/if}
  <Notice {desk} {l} {language} {send} />
  <button type="button" class="money" onclick={() => send({ type: "form-start", form: "report", language: "en" })}>{l.lostMoney}</button>
  <p>{guide.notLost}</p>
  <a class="button" href={LINKS.chakshu} target="_blank" rel="noreferrer">{l.chakshu}</a>
{/if}

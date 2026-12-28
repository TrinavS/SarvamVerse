<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { GUIDANCE, LINKS } from "../../src/legal/guidance.ts";
  import Contact from "./Contact.svelte";
  import FormView from "./FormView.svelte";
  import { moreText } from "./more-text.ts";
  import Notice from "./Notice.svelte";

  let { desk, l, language, send, focus }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void; focus: () => void } = $props();
  const guide = $derived(GUIDANCE[language] ?? GUIDANCE["en-IN"]!);
</script>

{#if desk.form?.kind === "report"}
  <FormView {desk} {l} {language} {send} />
{:else}
  <section class="scam-section">
    <h2>{l.threatSection}</h2>
    <p class="reason">{l.threatNote}</p>
    <div class="scam-actions">
      <button type="button" class="btn-danger" onclick={focus}>{l.threat}</button>
    </div>
    {#if desk.thinking}<p class="summary" role="status">…</p>{/if}
    {#if desk.scam}
      <div class="card" role="status">
        <h2>{desk.scam.level === "alert" ? guide.alertTitle : desk.scam.level === "watch" ? guide.someSigns : guide.noSigns}</h2>
        {#if desk.scam.signs.length}<p>{l.heardSigns}</p><ul>{#each desk.scam.signs as sign}<li>{guide.signs[sign]}</li>{/each}</ul>{/if}
        {#if desk.scam.level === "alert"}<ul>{#each guide.alertSteps as step}<li>{step}</li>{/each}</ul>{/if}
      </div>
    {/if}
  </section>

  <section class="scam-section">
    <h2>{l.noticeSection}</h2>
    <Notice {desk} {l} {language} {send} />
  </section>

  <section class="scam-section">
    <h2>{l.moneySection}</h2>
    <div class="helpline-banner">
      <div>
        <span class="reason">{l.helplineLabel}</span>
        <a class="helpline-link" href="tel:1930">{l.helplineNumber}</a>
      </div>
      <a class="text-link" href={LINKS.portal} target="_blank" rel="noreferrer">{l.portalUrl} ↗</a>
    </div>
    <div class="scam-actions">
      <button type="button" class="btn-danger-outline" onclick={() => send({ type: "form-start", form: "report", language: "en" })}>{l.lostMoney}</button>
    </div>
    <p class="reason">{guide.notLost} <a class="text-link" href={LINKS.chakshu} target="_blank" rel="noreferrer">{l.chakshu} ↗</a></p>
  </section>

  <details class="scam-section trusted-details" open={!!desk.contact}>
    <summary class="trusted-summary">{moreText(language).trusted}</summary>
    <p class="reason">{moreText(language).trustedNote}</p>
    <Contact {desk} {language} {send} />
  </details>
{/if}

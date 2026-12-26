<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { FORMS } from "../../src/legal/fields.ts";
  import CaseView from "./CaseView.svelte";
  import FormView from "./FormView.svelte";
  import { toolText } from "./tools-text.ts";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const index = $derived(language === "hi-IN" ? 1 : language === "ta-IN" ? 2 : 0);
</script>

{#if desk.form && desk.form.kind !== "report"}
  <FormView {desk} {l} {language} {send} />
{:else if desk.case}
  <CaseView {desk} {l} {language} {send} />
{:else}
  <div class="cards grid-2">
    {#each ["rent", "deposit", "consumer"] as const as kind}
      <button type="button" onclick={() => send({ type: "form-start", form: kind, language: language === "hi-IN" ? "hi" : "en" })}>
        <span class="card-top">
          <span class="card-title-row">
            <span class="card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6m-6 4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <strong>{FORMS[kind].title[index]}</strong>
          </span>
          <span class="card-arrow" aria-hidden="true">→</span>
        </span>
      </button>
    {/each}
    <button type="button" onclick={() => send({ type: "case-open" })}>
      <span class="card-top">
        <span class="card-title-row">
          <span class="card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 5h6l2 2h8v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </span>
          <strong>{toolText(language).caseTitle}</strong>
        </span>
        <span class="card-arrow" aria-hidden="true">→</span>
      </span>
      <span>{toolText(language).caseNote}</span>
    </button>
  </div>
{/if}

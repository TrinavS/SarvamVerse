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
  <h1>{l.choose}</h1>
  <div class="cards">
    {#each ["rent", "deposit", "consumer"] as const as kind}
      <button type="button" onclick={() => send({ type: "form-start", form: kind, language: language === "hi-IN" ? "hi" : "en" })}><strong>{FORMS[kind].title[index]}</strong></button>
    {/each}
    <button type="button" onclick={() => send({ type: "case-open" })}><strong>{toolText(language).caseTitle}</strong><span>{toolText(language).caseNote}</span></button>
  </div>
{/if}

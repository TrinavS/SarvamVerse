<script lang="ts">
  import type { Desk } from "./desk.svelte.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { moreText } from "./more-text.ts";

  let { desk, language, send, alarm = false }: { desk: Desk; language: string; send: (message: FromUi) => void; alarm?: boolean } = $props();
  const w = $derived(moreText(language));
  let name = $state("");
  let phone = $state("");
</script>

{#if desk.contact}
  <div class="choices">
    <a class="button" href="https://wa.me/{desk.contact.phone}?text={encodeURIComponent(w.alertMessage)}" target="_blank" rel="noreferrer">{w.tell(desk.contact.name)}</a>
    <a class="button" href="tel:+{desk.contact.phone}">{w.ring}</a>
    {#if !alarm}<button type="button" onclick={() => send({ type: "contact-save", name: "", phone: "" })}>{w.remove}</button>{/if}
  </div>
{:else if !alarm}
  <form class="trusted-form" onsubmit={(event) => { event.preventDefault(); send({ type: "contact-save", name, phone }); }}>
    <div class="trusted-row">
      <label>{w.name}<input bind:value={name} maxlength="60" /></label>
      <label>{w.phone}<input bind:value={phone} inputmode="tel" maxlength="20" /></label>
    </div>
    <div class="choices"><button class="btn-secondary btn-save-trusted" disabled={!phone.trim()}>{w.keep}</button></div>
  </form>
{/if}

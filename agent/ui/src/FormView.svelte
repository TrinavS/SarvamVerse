<script lang="ts">
  import Downloads from "./Downloads.svelte";
  import type { Desk } from "./desk.svelte.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { FromUi } from "../../src/protocol.ts";
  import { FORMS, type DocLanguage } from "../../src/legal/fields.ts";
  import { GUIDANCE, LINKS } from "../../src/legal/guidance.ts";

  let { desk, l, language, send }: { desk: Desk; l: LegalText; language: string; send: (message: FromUi) => void } = $props();
  const form = $derived(desk.form!);
  const index = $derived(language === "hi-IN" ? 1 : language === "ta-IN" ? 2 : 0);
  const guide = $derived(GUIDANCE[language] ?? GUIDANCE["en-IN"]!);
  let text = $state("");
  let saving = $state(false);
  let savedTick = $state(false);
  let copied = $state("");
  // The server writes the text again whenever an answer changes.
  $effect(() => { text = form.text ?? ""; });
  $effect(() => {
    if (desk.files.length) {
      saving = false;
      savedTick = true;
      const timer = setTimeout(() => { savedTick = false; }, 2200);
      return () => clearTimeout(timer);
    }
  });

  const change = (key: string, value: string) => send({ type: "form-set", key, value });
  async function copy(key: string) {
    await navigator.clipboard.writeText(form.values[key] ?? "");
    copied = key;
  }
</script>

{#if form.kind === "report"}
  <div class="urgent"><h2>{l.first}</h2><ol>{#each guide.moneyFirst as step}<li>{step}</li>{/each}</ol></div>
{/if}
<p class="summary" role="status">{desk.thinking ? "…" : form.next}</p>

<div class="form-group">
  <h2 class="form-heading">{l.language}</h2>
  <fieldset class="chip-group"><legend class="hidden">{l.language}</legend>
    {#each [["en", "English"], ["hi", "हिन्दी"]] as [code, name]}
      <label class={["chip", { selected: form.language === code }]}>
        <input type="radio" name="doc-language" checked={form.language === code} onchange={() => send({ type: "form-language", language: code as DocLanguage })} />
        {#if form.language === code}<span class="chip-check" aria-hidden="true">✓</span>{/if}
        <span>{name}</span>
      </label>
    {/each}
  </fieldset>
</div>

<div class="form-group">
  <h2 class="form-heading">{l.fields}</h2>
  <div class="fields">
    {#each FORMS[form.kind].fields as field (field.key)}
      <div class={["field", { next: form.missing[0] === field.key, wide: field.type === "long" }]}>
        <label for="field-{field.key}">{field.label[index]}{#if !field.required}&nbsp;<span class="reason">({l.optional})</span>{/if}</label>
        {#if field.type === "long"}<textarea id="field-{field.key}" rows="3" value={form.values[field.key] ?? ""} onchange={(event) => change(field.key, event.currentTarget.value)}></textarea>
        {:else}<input id="field-{field.key}" type={field.type === "date" ? "date" : "text"} inputmode={field.type === "money" || field.type === "number" ? "numeric" : undefined}
          value={form.values[field.key] ?? ""} onchange={(event) => change(field.key, event.currentTarget.value)} />{/if}
        {#if form.kind === "report" && form.values[field.key]}
          <button type="button" class={["copy", { ticked: copied === field.key }]} onclick={() => copy(field.key)}>{copied === field.key ? `✓ ${l.copied}` : l.copy}</button>
        {/if}
      </div>
    {/each}
  </div>
</div>

{#if form.text}
  <h2><label for="preview">{l.preview}</label></h2>
  <p class="reason">{l.previewNote}</p>
  <textarea id="preview" class="preview" bind:value={text}></textarea>
  {#if form.kind !== "report" && form.kind !== "confirm"}<p>{guide.draftNote}{form.kind === "rent" && Number(form.values.months) > 11 ? ` ${guide.longLease}` : ""}</p>{/if}
{/if}
<div class="choices">
  <button type="button" class={["yes", { ticked: savedTick }]} disabled={!form.text || saving} onclick={() => { saving = true; savedTick = false; desk.files = []; send({ type: "form-save", text }); setTimeout(() => { saving = false; }, 60_000); }}>{saving ? l.saving : savedTick ? `✓ ${l.save}` : l.save}</button>
</div>
{#if desk.files.length}
  <Downloads label={l.saved} files={desk.files} />
  {#if desk.desktop}<button type="button" class="receipt" onclick={() => send({ type: "show-saved" })}>{l.showFolder}</button>{/if}
{/if}
{#if form.kind === "report"}
  <h2>{l.evidence}</h2><ul>{#each guide.evidence as item}<li>{item}</li>{/each}</ul>
  <h2>{l.next}</h2><ol>{#each guide.next as item}<li>{item}</li>{/each}</ol>
  <a class="button" href={LINKS.portal} target="_blank" rel="noreferrer">{l.portal}</a>
{/if}

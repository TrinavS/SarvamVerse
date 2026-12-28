<script lang="ts">
  import type { LegalText } from "./legal-text.ts";
  import { toolText } from "./tools-text.ts";

  /** canSkip: a scan may also be added without being read. */
  let { path, query = {}, label, l, language, canSkip = false }: {
    path: "/notice" | "/case" | "/compare"; query?: Record<string, string>; label: string; l: LegalText; language: string; canSkip?: boolean;
  } = $props();
  const w = $derived(toolText(language));
  let file = $state<File | null>(null);
  let reading = $state(false);
  let problem = $state<string | null>(null);

  async function upload(chosen: File, send: "yes" | "no" | "skip") {
    file = chosen;
    reading = true;
    problem = null;
    try {
      const token = location.hash.slice(1) || sessionStorage.getItem("sarvamverse_token") || "";
      const search = new URLSearchParams({ ...query, token, name: chosen.name, send });
      const response = await fetch(`${path}?${search}`, { method: "POST", body: chosen });
      if (!response.ok) problem = await response.text() || "failed";
    } catch {
      problem = "failed";
    }
    reading = false;
  }
  function choose(event: Event & { currentTarget: HTMLInputElement }) {
    const [chosen] = event.currentTarget.files ?? [];
    event.currentTarget.value = "";
    if (chosen) void upload(chosen, "no");
  }
  const explain = (name: string) => (name === "size" && path === "/case" ? w.tooMuch : name in l.problems ? l.problems[name as keyof typeof l.problems] : w.failed);
</script>

{#if reading}
  <p class="summary" role="status">{l.reading}</p>
{:else if problem === "scan" && file}
  <div class="card">
    <h2>{l.sendTitle}</h2>
    <p>{l.sendNote}</p>
    <div class="choices">
      <button type="button" class="yes" onclick={() => upload(file!, "yes")}>{l.sendYes}</button>
      {#if canSkip}<button type="button" onclick={() => upload(file!, "skip")}>{w.skip}</button>{/if}
      <button type="button" onclick={() => { problem = null; }}>{l.no}</button>
    </div>
  </div>
{:else}
  {#if problem}<p class="notice" role="alert">{explain(problem)}</p>{/if}
  <label class="pick">{label}<input type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" onchange={choose} /></label>
{/if}

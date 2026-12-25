<script lang="ts">
  import type { FromUi, ToUi } from "../../src/protocol.ts";
  import { record } from "./recorder.ts";
  import { TEXT } from "./text.ts";

  type Of<T extends ToUi["type"]> = Extract<ToUi, { type: T }>;

  let language = $state("hi-IN");
  let site = $state("");
  let readBack = $state(false);
  let connected = $state(true);
  /** The button is held, but the microphone may still be opening. */
  let opening = $state(false);
  let recording = $state(false);
  let waiting = $state(false);
  let running = $state(false);
  let typed = $state("");
  let heard = $state("");
  let notice = $state("");
  let steps = $state<{ text: string; ok: boolean }[]>([]);
  let approval = $state<Of<"approval"> | null>(null);
  let question = $state<Of<"question"> | null>(null);
  let stats = $state<Of<"stats"> | null>(null);
  let result = $state<Of<"result"> | null>(null);

  const t = $derived(TEXT[language]!);
  const replyTo = $derived(approval?.id ?? question?.id ?? null);
  const player = new Audio();
  let stopRecording = () => {};

  const socket = new WebSocket(`ws://${location.host}/?token=${location.hash.slice(1)}`);
  socket.onclose = () => { connected = false; running = waiting = false; approval = question = null; };
  socket.onmessage = (event) => receive(JSON.parse(event.data));

  const send = (message: FromUi) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const saveSettings = () => send({ type: "settings", readBack, site, language });

  function receive(message: ToUi) {
    switch (message.type) {
      case "ready": site = message.site; saveSettings(); break;
      case "transcript": heard = message.text; waiting = false; notice = ""; break;
      case "started": running = true; steps = []; result = stats = null; break;
      case "step": steps.push({ text: message.text, ok: message.ok }); break;
      case "approval": approval = message; break;
      case "question": question = message; break;
      case "answered": approval = question = null; notice = ""; break;
      case "notice": notice = message.text; waiting = false; break;
      case "stats": stats = message; break;
      case "result": result = message; running = false; approval = question = null; break;
      case "speech":
        // Never talk over the user.
        if (!opening && !recording) {
          player.src = `data:audio/mpeg;base64,${message.audio}`;
          player.play().catch(() => {});
        }
    }
  }

  async function startTalking() {
    if (opening || recording || waiting || !connected) return;
    player.pause();
    notice = "";
    opening = true;
    // Remember which question this answers, in case another appears while speaking.
    const answering = replyTo;
    const current = record(() => { opening = false; recording = true; });
    stopRecording = current.stop;
    const outcome = await current.result;
    opening = recording = false;
    if ("error" in outcome) { notice = t[outcome.error]; return; }
    waiting = true;
    send({ type: "audio", data: outcome.audio, replyTo: answering });
  }

  function talkKey(event: KeyboardEvent, down: boolean) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!down) stopRecording();
    else if (!event.repeat) void startTalking();
  }

  function submitText(event: SubmitEvent) {
    event.preventDefault();
    if (!typed.trim()) return;
    player.pause();
    send({ type: "text", text: typed, replyTo });
    typed = "";
  }

  function cancel() {
    player.pause();
    waiting = false;
    send({ type: "cancel" });
  }

  function decide(yes: boolean) {
    if (!approval) return;
    player.pause();
    send({ type: "approve", id: approval.id, yes });
  }
</script>

<svelte:window onpointerup={() => stopRecording()} onpointercancel={() => stopRecording()} onblur={() => stopRecording()} />

<header>
  <strong>SarvamVerse</strong>
  <div class="languages" role="group" aria-label="Language">
    {#each [["hi-IN", "हिन्दी"], ["ta-IN", "தமிழ்"], ["en-IN", "English"]] as [code, name]}
      <button type="button" aria-pressed={language === code}
        onclick={() => { language = code!; document.documentElement.lang = code!; saveSettings(); }}>{name}</button>
    {/each}
  </div>
</header>

<main>
  <section class="talk">
    <button type="button" class="mic" class:recording disabled={!connected || waiting}
      onpointerdown={(event) => { if (event.button === 0) void startTalking(); }}
      onkeydown={(event) => talkKey(event, true)} onkeyup={(event) => talkKey(event, false)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11h2a5 5 0 0 0 10 0h2Z" /></svg>
      <span>{recording ? t.listening : opening ? t.opening : waiting ? t.thinking : t.hold}</span>
    </button>

    <p class="heard" aria-live="polite">{heard || t.example}</p>
    <p class="notice" role="status">{connected ? notice : t.offline}</p>

    <form onsubmit={submitText}>
      <input bind:value={typed} aria-label={t.type} placeholder={t.type} disabled={!connected} />
      <button disabled={!connected || !typed.trim()}>{t.send}</button>
    </form>

    <div class="settings">
      <label>{t.site}<input bind:value={site} onchange={saveSettings} disabled={running} spellcheck="false" /></label>
      <label class="switch"><input type="checkbox" bind:checked={readBack} onchange={saveSettings} />{t.readBack}</label>
      <p>{t.readBackNote}</p>
    </div>
  </section>

  <section class="activity">
    {#if running}
      <div class="status"><h1>{t.working}</h1><button type="button" class="stop" onclick={cancel}>{t.stop}</button></div>
    {:else if result}
      <div class="status {result.status}"><h1>{t[result.status]}</h1></div>
      <p class="summary">{result.summary}</p>
    {/if}

    {#if approval}
      <div class="card" role="alertdialog" aria-labelledby="approval-title">
        <h2 id="approval-title">{t.approveTitle}</h2>
        <p>{approval.action}<br /><span class="site">{approval.site}</span></p>
        <p class="reason">{approval.reason}</p>
        <dl>
          {#each approval.values as { label, value }}<dt>{label}</dt><dd>{value || t.empty}</dd>{/each}
        </dl>
        <div class="choices">
          <button type="button" class="yes" onclick={() => decide(true)}>{t.yes}</button>
          <button type="button" onclick={() => decide(false)}>{t.no}</button>
        </div>
      </div>
    {:else if question}
      <div class="card"><h2>{question.text}</h2></div>
    {/if}

    {#if steps.length}
      <h2 class="steps-title">{t.steps}</h2>
      <ol>{#each steps as step}<li class:bad={!step.ok}>{step.text}</li>{/each}</ol>
    {/if}
    {#if stats}
      <p class="stats">{stats.modelCalls} model calls · {stats.inputTokens + stats.outputTokens} tokens · {(stats.sarvamMs / 1000).toFixed(1)} s Sarvam time</p>
    {/if}
  </section>
</main>

<script lang="ts">
  import type { FromUi, ToUi } from "../../src/protocol.ts";
  import { record } from "./recorder.ts";
  import { TEXT } from "./text.ts";

  type Of<T extends ToUi["type"]> = Extract<ToUi, { type: T }>;

  let language = $state("hi-IN");
  let site = $state("");
  let readBack = $state(false);
  let showWindow = $state(false);
  let demoSite = $state("");
  let view = $state("");
  let savedFile = $state("");
  let connected = $state(true);
  /** The button is held, but the microphone may still be opening. */
  let opening = $state(false);
  let recording = $state(false);
  let waiting = $state(false);
  let running = $state(false);
  let typed = $state("");
  let heard = $state("");
  let notice = $state("");
  let steps = $state<Of<"step">[]>([]);
  let approval = $state<Of<"approval"> | null>(null);
  let script = $state<Of<"script"> | null>(null);
  let stage = $state<Of<"stage">["stage"] | null>(null);
  let question = $state<Of<"question"> | null>(null);
  let stats = $state<Of<"stats"> | null>(null);
  let result = $state<Of<"result"> | null>(null);

  const t = $derived(TEXT[language]!);
  const replyTo = $derived(approval?.id ?? script?.id ?? question?.id ?? null);
  let typeBox: HTMLInputElement;
  const player = new Audio();
  let stopRecording = () => {};

  const socket = new WebSocket(`ws://${location.host}/?token=${location.hash.slice(1)}`);
  socket.onclose = () => { connected = false; running = waiting = false; approval = script = question = stage = null; };
  socket.onmessage = (event) => receive(JSON.parse(event.data));

  const send = (message: FromUi) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const saveSettings = () => send({ type: "settings", readBack, showWindow, site, language });

  function receive(message: ToUi) {
    switch (message.type) {
      case "ready": site = demoSite = message.site; saveSettings(); break;
      case "transcript": heard = message.text; waiting = false; notice = ""; break;
      case "started": running = true; steps = []; view = savedFile = ""; result = stats = stage = null; break;
      case "step": steps.push(message); break;
      case "view": view = message.image; break;
      case "view-closed": view = ""; break;
      case "receipt-saved": savedFile = message.file; break;
      case "approval": approval = message; break;
      case "question": question = message; break;
      case "script": script = message; break;
      case "stage": stage = message.stage; break;
      case "answered": approval = script = question = null; notice = ""; break;
      case "notice": notice = message.text; waiting = false; break;
      case "stats": stats = message; break;
      case "result": result = message; running = false; approval = script = question = stage = null; break;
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

  /** A tap starts and the next tap stops. Holding also works, and stops on release. */
  const TAP_MS = 400;
  let pressedAt: number | null = null;
  function press() {
    if (opening || recording) { stopRecording(); return; }
    pressedAt = performance.now();
    void startTalking();
  }
  function release() {
    if (pressedAt !== null && performance.now() - pressedAt > TAP_MS) stopRecording();
    pressedAt = null;
  }

  function talkKey(event: KeyboardEvent, down: boolean) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!down) release();
    else if (!event.repeat) press();
  }

  function pickSite(url: string) {
    site = url;
    heard = "";
    saveSettings();
  }

  const stepText = (step: Of<"step">) =>
    step.ok ? t[step.kind].replace("{}", step.target) : step.target ? `${step.target}: ${t.problem}` : t.problem;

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

  function sendScript(yes: boolean | null) {
    if (!script) return;
    if (yes !== null) player.pause();
    send({ type: "script", id: script.id, sentences: script.lines.map((line) => line.say), yes });
  }

  function decide(yes: boolean) {
    if (!approval) return;
    player.pause();
    send({ type: "approve", id: approval.id, yes });
  }
</script>

<svelte:window onpointerup={release} onpointercancel={() => stopRecording()} onblur={() => stopRecording()} />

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
    <button type="button" class={["mic", { recording }]} disabled={!connected || waiting}
      onpointerdown={(event) => { if (event.button === 0) press(); }}
      onkeydown={(event) => talkKey(event, true)} onkeyup={(event) => talkKey(event, false)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11h2a5 5 0 0 0 10 0h2Z" /></svg>
      <span>{recording ? t.listening : opening ? t.opening : waiting ? t.thinking : t.hold}</span>
    </button>

    <p class="heard" aria-live="polite">{heard || (site.startsWith("app:") ? t.appExample[site.slice(4)] : site.includes("wikipedia.org") ? t.wikiExample : t.example)}</p>
    <p class="notice" role="status">{connected ? notice : t.offline}</p>

    <form onsubmit={submitText}>
      <input bind:this={typeBox} bind:value={typed} aria-label={t.type} placeholder={t.type} disabled={!connected} />
      <button disabled={!connected || !typed.trim()}>{t.send}</button>
    </form>

    <button type="button" class="make-video" disabled={!connected || running || site.startsWith("app:")}
      onclick={() => { typed = t.videoRequest; typeBox.focus(); }}>{t.makeVideo}</button>

    <div class="settings">
      <div class="sites">
        <button type="button" disabled={running} aria-pressed={site === demoSite} onclick={() => pickSite(demoSite)}>{t.form}</button>
        <button type="button" disabled={running} aria-pressed={site.includes("wikipedia.org")}
          onclick={() => pickSite("https://en.wikipedia.org/wiki/Main_Page")}>{t.wiki}</button>
        {#each [["Calculator", t.calculator], ["Notes", t.notes], ["Clocks", t.clocks]] as [name, label]}
          <button type="button" disabled={running} aria-pressed={site === `app:${name}`} onclick={() => pickSite(`app:${name}`)}>{label}</button>
        {/each}
      </div>
      <label>{t.site}<input value={site.startsWith("app:") ? "" : site} disabled={running} spellcheck="false" placeholder="example.com"
        onchange={(event) => pickSite(event.currentTarget.value.trim() || demoSite)} /></label>
      <label class="switch"><input type="checkbox" bind:checked={readBack} onchange={saveSettings} />{t.readBack}</label>
      <p>{t.readBackNote}</p>
      <label class="switch"><input type="checkbox" bind:checked={showWindow} onchange={saveSettings} disabled={running} />{t.showWindow}</label>
      <p>{t.showWindowNote}</p>
    </div>
  </section>

  <section class="activity">
    {#if running}
      <div class="status"><h1>{t.working}</h1><button type="button" class="stop" onclick={cancel}>{t.stop}</button></div>
      {#if stage && !script && !approval}<p class="summary" role="status">{t.stages[stage]}…</p>{/if}
    {:else if result}
      <div class="status {result.status}"><h1>{t[result.status]}</h1></div>
      <p class="summary">{result.summary}</p>
      {#if result.video}
        <!-- svelte-ignore a11y_media_has_caption: the captions are part of the picture -->
        <video controls src="/video?token={location.hash.slice(1)}&file={encodeURIComponent(result.video)}"></video>
        <p class="reason">{result.video}</p>
        <button type="button" class="receipt" onclick={() => send({ type: "show-video" })}>{t.showFolder}</button>
      {/if}
      {#if savedFile}
        <p class="reason">{t.saved} {savedFile}</p>
      {:else if result.receipt}
        <button type="button" class="receipt" onclick={() => send({ type: "receipt" })}>{t.receipt}</button>
      {/if}
    {/if}

    {#if approval}
      <div class="card" role="alertdialog" aria-labelledby="approval-title">
        <h2 id="approval-title">{t.approveTitle}</h2>
        <p>{t.press}: <strong>{approval.target}</strong><br /><span class="site">{approval.site}</span></p>
        <p class="reason">{t[approval.code]}</p>
        <dl>
          {#each approval.values as { label, value }}<dt>{label}</dt><dd>{value || t.empty}</dd>{/each}
        </dl>
        <div class="choices">
          <button type="button" class="yes" onclick={() => decide(true)}>{t.yes}</button>
          <button type="button" onclick={() => decide(false)}>{t.no}</button>
        </div>
      </div>
    {:else if script}
      <div class="card">
        <h2>{t.scriptTitle}</h2>
        <p class="reason">{t.scriptNote}</p>
        {#each script.lines as line}
          <label class="line">{line.screen}<textarea rows="2" maxlength="600" bind:value={line.say} oninput={() => sendScript(null)}></textarea></label>
        {/each}
        <div class="choices">
          <button type="button" class="yes" onclick={() => sendScript(true)}>{t.yes}</button>
          <button type="button" onclick={() => sendScript(false)}>{t.no}</button>
        </div>
      </div>
    {:else if question}
      <div class="card"><h2>{question.text}</h2></div>
    {/if}

    {#if view && !result?.video}<img class="view" src="data:image/jpeg;base64,{view}" alt={t.view} />{/if}

    {#if steps.length}
      <h2 class="steps-title">{t.steps}</h2>
      <ol>{#each steps as step}<li class={{ bad: !step.ok }}>{stepText(step)}</li>{/each}</ol>
      <details><summary>{t.details}</summary><ul>{#each steps as step}<li>{step.text}</li>{/each}</ul></details>
    {/if}
    {#if stats}
      <p class="stats">{stats.modelCalls} model calls · {stats.inputTokens + stats.outputTokens} tokens · {(stats.sarvamMs / 1000).toFixed(1)} s Sarvam time</p>
    {/if}
  </section>
</main>

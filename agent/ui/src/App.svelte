<script lang="ts">
  import { onMount } from "svelte";
  import { TABS, type FromUi, type SavedFile, type Tab, type ToUi } from "../../src/protocol.ts";
  import Downloads, { fileUrl } from "./Downloads.svelte";
  import { FORMS } from "../../src/legal/fields.ts";
  import { GUIDANCE } from "../../src/legal/guidance.ts";
  import { phraseLanguage } from "../../src/phrases.ts";
  import Contact from "./Contact.svelte";
  import LawTab from "./LawTab.svelte";
  import { moreText, OTHER_LANGUAGES } from "./more-text.ts";
  import ProblemTab from "./ProblemTab.svelte";
  import { Desk } from "./desk.svelte.ts";
  import DocumentTab from "./DocumentTab.svelte";
  import DraftTab from "./DraftTab.svelte";
  import LandingPage from "./LandingPage.svelte";
  import { LEGAL } from "./legal-text.ts";
  import ListenTab from "./ListenTab.svelte";
  import { capture, type Source } from "./live.ts";
  import ScamTab from "./ScamTab.svelte";
  import { record } from "./recorder.ts";
  import { TEXT } from "./text.ts";

  type Of<T extends ToUi["type"]> = Extract<ToUi, { type: T }>;

  let language = $state("hi-IN");
  let site = $state("");
  let readBack = $state(false);
  let showWindow = $state(false);
  /** What the user wrote about how the website works, for videos. */
  let notes = $state("");
  let demoSite = $state("");
  let view = $state("");
  let savedFile = $state<SavedFile | null>(null);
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

  let route = $state<"landing" | "app">(location.pathname === "/" ? "landing" : "app");
  let menuOpen = $state(false);
  let moreOpen = $state(false);
  let langOpen = $state(false);
  let scrolled = $state(false);
  let reconnecting = $state(false);
  /** Why the server ended the connection, when it says so. */
  let closedBecause = $state("");
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryCount = 0;

  const PRIMARY_TABS: readonly Tab[] = ["home", "problem", "law", "document", "scam"];
  const MORE_TABS: readonly Tab[] = ["listen", "draft", "tasks"];

  const desk = new Desk();
  let told = $state(false);
  let source = $state<Source>("mic");
  let speakEnd = $state(false);
  let stopSound: (() => void) | null = null;

  /** The screens' language. All 11 UI languages are supported; guidance falls back to English if needed. */
  const ui = $derived(language in TEXT ? language : phraseLanguage(language));
  const t = $derived(TEXT[ui]!);
  const l = $derived(LEGAL[ui]!);
  const guide = $derived(GUIDANCE[ui] ?? GUIDANCE["en-IN"]!);
  const example = $derived(
    desk.tab === "home" ? l.homeExample : desk.tab === "problem" ? moreText(ui).problemExample : desk.tab === "law" ? l.lawExample : desk.tab === "document" ? l.documentExample
    : desk.tab === "draft" && desk.form ? l.formExample
    : desk.tab === "scam" ? l.scamExample : desk.tab === "draft" ? l.homeExample
    : site.startsWith("app:") ? t.appExample[site.slice(4)] : site.includes("wikipedia.org") ? t.wikiExample : t.example);
  const replyTo = $derived(approval?.id ?? script?.id ?? question?.id ?? null);
  const micDisabledReason = $derived(!connected ? t.disabledOffline : waiting ? t.disabledWait : "");
  const sendDisabledReason = $derived(!connected ? t.disabledOffline : !typed.trim() ? t.disabledEmpty : "");
  const listenDisabledReason = $derived(!connected ? t.disabledOffline : !told ? l.consentRequired : "");
  const uiIndex = $derived(ui === "hi-IN" ? 1 : ui === "ta-IN" ? 2 : 0);
  const activeFormTitle = $derived(
    (desk.tab === "draft" && desk.form && desk.form.kind !== "report") || (desk.tab === "scam" && desk.form?.kind === "report")
      ? FORMS[desk.form.kind].title[uiIndex]
      : null
  );
  const selectedOtherLang = $derived(OTHER_LANGUAGES.find(([code]) => code === language)?.[1] ?? null);
  const pageTitle = $derived(
    activeFormTitle ?? (
      desk.tab === "home" ? l.homeTitle
      : desk.tab === "document" ? (desk.document ? desk.document.name : l.tabs.document)
      : desk.tab === "listen" ? (desk.live === "on" ? l.listening : l.tabs.listen)
      : desk.tab === "scam" ? l.tabs.scam
      : desk.tab === "draft" ? l.choose
      : l.tabs[desk.tab]
    )
  );
  let typeBox = $state<HTMLInputElement>();
  const player = new Audio();
  let stopRecording = () => {};

  function getToken(): string {
    const hashToken = location.hash.slice(1);
    if (hashToken) {
      sessionStorage.setItem("sarvamverse_token", hashToken);
      return hashToken;
    }
    return sessionStorage.getItem("sarvamverse_token") || "";
  }

  let socket: WebSocket | null = null;

  function connectSocket(manual = false) {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    if (manual) retryCount = 0;
    reconnecting = true;
    const token = getToken();
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/?token=${encodeURIComponent(token)}`);
    socket = ws;
    ws.onopen = () => {
      connected = true;
      closedBecause = "";
      reconnecting = false;
      retryCount = 0;
      saveSettings();
    };
    ws.onclose = (event) => {
      if (socket === ws) socket = null;
      connected = false;
      reconnecting = false;
      running = waiting = false;
      stopSound?.();
      stopSound = null;
      desk.live = "off";
      desk.thinking = false;
      approval = script = question = stage = null;
      console.warn("[SarvamVerse] WebSocket closed:", event.code, event.reason || "(no reason)");
      // Another tab took over, or the server is full. Retrying by itself would only fight that.
      const final = event.code === 4001 || event.code === 4003;
      closedBecause = final ? event.reason : "";
      if (!final && retryCount < 5) {
        retryCount += 1;
        retryTimer = setTimeout(() => connectSocket(), 3000);
      }
    };
    ws.onerror = () => {
      console.warn("[SarvamVerse] WebSocket connection error");
    };
    ws.onmessage = (event) => receive(JSON.parse(event.data));
  }

  onMount(() => {
    const pathTab = location.pathname.slice(1) as Tab;
    if (TABS.includes(pathTab)) {
      desk.tab = pathTab;
      route = "app";
    }
    connectSocket();
    const onPop = () => {
      const p = location.pathname;
      if (p === "/") { route = "landing"; }
      else {
        route = "app";
        const maybeTab = p.slice(1) as Tab;
        if (TABS.includes(maybeTab)) desk.tab = maybeTab;
      }
      menuOpen = false;
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (retryTimer) clearTimeout(retryTimer);
      socket?.close();
    };
  });

  const send = (message: FromUi) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const saveSettings = () => send({ type: "settings", readBack, showWindow, site, language, notes: notes.slice(0, 12_000) });

  function navigateTo(target: "landing" | "app", tab?: Tab) {
    route = target;
    menuOpen = false;
    if (tab) {
      desk.tab = tab;
      heard = notice = "";
      send({ type: "tab", tab });
    }
    const nextPath = target === "landing" ? "/" : "/app";
    const token = getToken();
    const nextUrl = token ? `${nextPath}#${token}` : nextPath;
    if (location.pathname !== nextPath) history.pushState(null, "", nextUrl);
  }

  async function addNotes(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    notice = "";
    let text: string | null = null;
    if (/\.pdf$/i.test(file.name)) {
      const reply = await fetch(`/notes?token=${encodeURIComponent(getToken())}`, { method: "POST", body: file }).catch(() => null);
      if (reply?.ok) text = await reply.text();
    } else if (file.size < 1_000_000) {
      text = await file.text();
      // A picture or a Word file is not readable text.
      if (text.includes("\0") || text.includes("\ufffd")) text = null;
    }
    if (text === null) { notice = t.howBad; return; }
    notes = [notes.trim(), text.trim()].filter(Boolean).join("\n\n").slice(0, 12_000);
    saveSettings();
  }

  function openTab(tab: Tab) {
    navigateTo("app", tab);
  }

  async function startLive() {
    notice = "";
    player.pause();
    desk.live = "starting";
    const sound = await capture(source, (chunk) => {
      if (socket?.readyState === WebSocket.OPEN && desk.live === "on") socket.send(chunk);
    }, () => stopLive()).catch(() => "mic" as const);
    if (typeof sound === "string") {
      desk.live = "off";
      notice = sound === "mic" ? t.mic : l.noTabSound;
      return;
    }
    stopSound = sound;
    send({ type: "live-start" });
  }
  function stopLive() {
    stopSound?.();
    stopSound = null;
    send({ type: "live-stop", speak: speakEnd });
  }

  function receive(message: ToUi) {
    desk.receive(message);
    if (message.type === "live" && message.state === "off") { stopSound?.(); stopSound = null; }
    switch (message.type) {
      case "ready":
        site = demoSite = message.site;
        // A shared server has no secret link, so drop an old one from the address bar.
        if (message.shared) {
          sessionStorage.removeItem("sarvamverse_token");
          history.replaceState(null, "", location.pathname);
        }
        saveSettings();
        break;
      case "transcript": heard = message.text; waiting = false; notice = ""; break;
      case "started": running = true; steps = []; view = ""; savedFile = null; result = stats = stage = null; break;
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
    send({ type: "script", id: script.id, sentences: script.lines.map((line) => line.say), labels: script.labels.map((label) => label.text), yes });
  }

  function decide(yes: boolean) {
    if (!approval) return;
    player.pause();
    send({ type: "approve", id: approval.id, yes });
  }
</script>

<svelte:window
  onscroll={() => { scrolled = window.scrollY > 12; }}
  onpointerup={release}
  onpointercancel={() => stopRecording()}
  onblur={() => stopRecording()}
  onkeydown={(event) => { if (event.key === "Escape") { moreOpen = false; langOpen = false; menuOpen = false; } }}
  onclick={(event) => {
    const target = event.target as HTMLElement | null;
    if (!target?.closest(".nav-more")) moreOpen = false;
    if (!target?.closest(".lang-more")) langOpen = false;
  }}
/>

<div class={["backdrop", { "is-landing": route === "landing" }]} aria-hidden="true"></div>

<header class={["topbar", { scrolled }]}>
  <div class="topbar-inner">
    <button type="button" class="brand" onclick={() => navigateTo("landing")} aria-label="SarvamVerse Home">
      <svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2v5m0 10v5M2 12h5m10 0h5M4.93 4.93l3.54 3.54m7.06 7.06 3.54 3.54M19.07 4.93l-3.54 3.54M8.47 15.53l-3.54 3.54" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <strong>SarvamVerse</strong>
    </button>

    <button
      type="button"
      class="menu-toggle"
      aria-expanded={menuOpen}
      aria-controls="primary-nav"
      aria-label={l.menuLabel}
      onclick={() => { menuOpen = !menuOpen; }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={menuOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>

    <nav id="primary-nav" class={{ open: menuOpen }} aria-label="Primary">
      {#each PRIMARY_TABS as tab}
        <button
          type="button"
          class="nav-item"
          aria-current={route === "app" && desk.tab === tab ? "page" : undefined}
          onclick={() => { moreOpen = false; openTab(tab); }}
        >{l.tabs[tab]}</button>
      {/each}

      <div class="nav-more">
        <button
          type="button"
          class="nav-more-btn"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-current={route === "app" && MORE_TABS.includes(desk.tab) ? "page" : undefined}
          onclick={() => { moreOpen = !moreOpen; }}
        >
          <span>{l.moreLabel}</span>
          <span class="caret" aria-hidden="true">▾</span>
        </button>
        {#if moreOpen}
          <div class="nav-dropdown" role="menu">
            {#each MORE_TABS as tab}
              <button
                type="button"
                role="menuitem"
                aria-current={route === "app" && desk.tab === tab ? "page" : undefined}
                onclick={() => { moreOpen = false; openTab(tab); }}
              >{l.tabs[tab]}</button>
            {/each}
          </div>
        {/if}
      </div>

      {#each MORE_TABS as tab}
        <button
          type="button"
          class="nav-mobile-only"
          aria-current={route === "app" && desk.tab === tab ? "page" : undefined}
          onclick={() => openTab(tab)}
        >{l.tabs[tab]}</button>
      {/each}
    </nav>

    <div class="languages" role="group" aria-label="Language">
      {#each [["hi-IN", "हिन्दी"], ["ta-IN", "தமிழ்"], ["en-IN", "English"]] as [code, name]}
        <button type="button" aria-pressed={language === code}
          onclick={() => { language = code!; langOpen = false; document.documentElement.lang = code!; saveSettings(); }}>{name}</button>
      {/each}
      <div class="lang-more">
        <button
          type="button"
          class="lang-more-btn"
          aria-haspopup="listbox"
          aria-expanded={langOpen}
          aria-pressed={!!selectedOtherLang}
          aria-label={moreText(ui).otherLanguages}
          title={moreText(ui).otherNote}
          onclick={() => { langOpen = !langOpen; }}
        >
          <span>{selectedOtherLang ?? moreText(ui).otherLanguages}</span>
          <span class="caret" aria-hidden="true">▾</span>
        </button>
        {#if langOpen}
          <div class="lang-menu" role="listbox" aria-label={moreText(ui).otherLanguages}>
            {#each OTHER_LANGUAGES as [code, name]}
              <button
                type="button"
                role="option"
                aria-selected={language === code}
                onclick={() => { language = code; langOpen = false; document.documentElement.lang = code; saveSettings(); }}
              >{name}</button>
            {/each}
            <p class="lang-menu-note">{moreText(ui).otherNote}</p>
          </div>
        {/if}
      </div>
    </div>
  </div>
</header>

{#if route === "landing"}
  <LandingPage {l} {t} openApp={(tab) => navigateTo("app", tab ?? "home")} />
{:else}
<div class="app-header">
  <h1 class="page-title">{pageTitle}</h1>
  {#if activeFormTitle}
    <button type="button" class="btn-secondary" onclick={() => send({ type: "form-close" })}>{l.back}</button>
  {/if}
</div>
<main>
  <section class="talk">
    {#if !connected}
      <div class="conn-banner" role="status">
        <div>
          <strong>{t.offline}</strong>
          <p class="reason">{closedBecause || t.offlineHint}</p>
        </div>
        <button type="button" class="btn-secondary" disabled={reconnecting} onclick={() => connectSocket(true)}>
          {reconnecting ? t.retrying : t.retry}
        </button>
      </div>
    {/if}

    {#if desk.tab === "listen"}
      <div class="listen-steps">
        <div class="listen-step">
          <span class="step-label">{l.consentGroup}</span>
          <label class="switch"><input type="checkbox" bind:checked={told} disabled={desk.live !== "off"} /><span>{l.told}</span></label>
        </div>

        <div class="listen-step">
          <span class="step-label">{l.sourceGroup}</span>
          {#each [["mic", l.mic], ["tab", l.tab]] as const as [value, label]}
            <label class="switch"><input type="radio" name="source" {value} bind:group={source} disabled={desk.live !== "off"} /><span>{label}</span></label>
          {/each}
        </div>

        <div class="listen-step">
          <span class="step-label">{l.summaryGroup}</span>
          <label class="switch"><input type="checkbox" bind:checked={speakEnd} /><span>{l.speakEnd}</span></label>
        </div>
      </div>

      {#if desk.live === "off"}
        <button type="button" class="mic" disabled={!connected || !told} title={listenDisabledReason} onclick={startLive}>{l.start}</button>
        {#if listenDisabledReason}<p class="disabled-hint">{listenDisabledReason}</p>{/if}
      {:else}
        <button type="button" class="mic recording" disabled={desk.live === "starting"} onclick={stopLive}>{desk.live === "starting" ? l.starting : l.stop}</button>
      {/if}
      {#if notice}<p class="notice" role="status">{notice}</p>{/if}
      <p class="reason">{l.listenNote}</p>
    {:else}
    <button type="button" class={["mic", { recording }]} disabled={!connected || waiting} title={micDisabledReason}
      onpointerdown={(event) => { if (event.button === 0) press(); }}
      onkeydown={(event) => talkKey(event, true)} onkeyup={(event) => talkKey(event, false)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11h2a5 5 0 0 0 10 0h2Z" /></svg>
      <span>{recording ? t.listening : opening ? t.opening : waiting ? t.thinking : t.hold}</span>
    </button>
    {#if micDisabledReason}<p class="disabled-hint">{micDisabledReason}</p>{/if}

    <p class="heard" aria-live="polite">{heard || example}</p>
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}

    <form onsubmit={submitText}>
      <input bind:this={typeBox} bind:value={typed} aria-label={t.type} placeholder={t.type} disabled={!connected} />
      <button disabled={!connected || !typed.trim()} title={sendDisabledReason}>{t.send}</button>
    </form>
    {#if sendDisabledReason && !connected}<p class="disabled-hint">{sendDisabledReason}</p>{/if}
    {/if}
  </section>

  <section class="activity">
    {#if desk.tab === "home"}
      <div class="cards grid-2">
        {#each ["problem", "law", "document", "listen", "scam", "draft", "tasks"] as const as tab}
          <button type="button" class={{ "span-2": tab === "problem" }} onclick={() => openTab(tab)}>
            <span class="card-top">
              <span class="card-title-row">
                <span class="card-icon" aria-hidden="true">
                  {#if tab === "problem"}
                    <svg viewBox="0 0 24 24"><path d="M9 11l2 2 4-4m-10-5h14v16H5V4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {:else if tab === "law"}
                    <svg viewBox="0 0 24 24"><path d="M12 4v16m-7 0h14M5 8h14M5 8l-3 6h6L5 8Zm14 0-3 6h6l-3-6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {:else if tab === "document"}
                    <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6m-6 4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {:else if tab === "listen"}
                    <svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-14 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
                  {:else if tab === "scam"}
                    <svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Zm0 5v4m0 3.5h.01" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {:else if tab === "draft"}
                    <svg viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Zm9.5-11.5 3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {:else}
                    <svg viewBox="0 0 24 24"><path d="M4 5h6v6H4V5Zm10 0h6v6h-6V5ZM4 15h6v6H4v-6Zm10 3h6m-3-3v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  {/if}
                </span>
                <strong>{l.tabs[tab]}</strong>
              </span>
              <span class="card-arrow" aria-hidden="true">→</span>
            </span>
            <span>{l.about[tab]}</span>
          </button>
        {/each}
      </div>
    {:else if desk.tab === "problem"}<ProblemTab {desk} {l} language={ui} {send} />
    {:else if desk.tab === "law"}<LawTab {desk} {l} language={ui} retryLabel={t.retry} {send} />
    {:else if desk.tab === "document"}<DocumentTab {desk} {l} language={ui} {send} />
    {:else if desk.tab === "listen"}<ListenTab {desk} {l} language={ui} {send} />
    {:else if desk.tab === "scam"}<ScamTab {desk} {l} language={ui} {send} focus={() => typeBox?.focus()} />
    {:else if desk.tab === "draft"}<DraftTab {desk} {l} language={ui} {send} />
    {:else}
    <div class="tasks-panel">
      <div class="sites">
        <button type="button" disabled={running} aria-pressed={site === demoSite} onclick={() => pickSite(demoSite)}>{t.form}</button>
        <button type="button" disabled={running} aria-pressed={site.includes("wikipedia.org")}
          onclick={() => pickSite("https://en.wikipedia.org/wiki/Main_Page")}>{t.wiki}</button>
        {#each desk.desktop ? [["Calculator", t.calculator], ["Notes", t.notes], ["Clocks", t.clocks]] : [] as [name, label]}
          <button type="button" disabled={running} aria-pressed={site === `app:${name}`} onclick={() => pickSite(`app:${name}`)}>{label}</button>
        {/each}
      </div>

      <div class="choices">
        <button type="button" class="make-video" disabled={!connected || running || site.startsWith("app:")}
          onclick={() => { typed = t.videoRequest; typeBox?.focus(); }}>{t.makeVideo}</button>
      </div>

      {#if !site.startsWith("app:")}
        <details class="how" open={!!notes}><summary>{t.howLabel}</summary>
          <textarea rows="4" maxlength="12000" aria-label={t.howLabel} bind:value={notes} onchange={saveSettings}></textarea>
          <p>{t.howNote}</p>
          <label class="pick">{t.howFile}<input type="file" accept=".md,.txt,.pdf,text/plain,application/pdf" onchange={(event) => addNotes(event.currentTarget)} /></label>
        </details>
      {/if}

      <details class="advanced-settings">
        <summary>{l.advanced}</summary>
        <div class="settings">
          <label>{t.site}<input value={site.startsWith("app:") ? "" : site} disabled={running} spellcheck="false" placeholder="example.com"
            onchange={(event) => pickSite(event.currentTarget.value.trim() || demoSite)} /></label>
          <label class="switch"><input type="checkbox" bind:checked={readBack} onchange={saveSettings} />{t.readBack}</label>
          <p>{t.readBackNote}</p>
          {#if desk.desktop}
            <label class="switch"><input type="checkbox" bind:checked={showWindow} onchange={saveSettings} disabled={running} />{t.showWindow}</label>
            <p>{t.showWindowNote}</p>
          {/if}
        </div>
      </details>
    </div>

    {#if !running && !result && !approval && !script && !question && !view && !steps.length}
      <div class="empty-panel">
        <p class="summary">{l.about.tasks}</p>
        <p class="reason">{example}</p>
      </div>
    {/if}
    {#if running}
      <div class="status"><h1>{t.working}</h1><button type="button" class="stop" onclick={cancel}>{t.stop}</button></div>
      {#if stage && !script && !approval}<p class="summary" role="status">{t.stages[stage]}…</p>{/if}
    {:else if result}
      <div class="status {result.status}"><h1>{t[result.status]}</h1></div>
      <p class="summary">{result.summary}</p>
      {#if result.video}
        <!-- svelte-ignore a11y_media_has_caption: the captions are part of the picture -->
        <video controls src={fileUrl(result.video, true)}></video>
        <Downloads files={[result.video]} />
        {#if desk.desktop}<button type="button" class="receipt" onclick={() => send({ type: "show-video" })}>{t.showFolder}</button>{/if}
      {/if}
      {#if savedFile}
        <Downloads label={t.saved} files={[savedFile]} />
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
        <div>
          <p><strong>{t.asked}</strong></p>
          <ul class="asked">{#each script.items as item}<li class={{ bad: item.missing !== null }}>{item.text}{#if item.missing !== null}: {t.notShown}. {item.missing}{/if}</li>{/each}</ul>
          {#if script.avoid.length}<p>{t.leftOut}: {script.avoid.join(", ")}</p>{/if}
          <p class="reason">{t.lengthNote.replace("{}", String(script.estimate)).replace("{}", String(script.seconds))}</p>
        </div>
        {#if script.conflict}<p class="bad"><strong>{t.conflict}</strong> {script.conflict}</p>{/if}
        <p class="reason">{t.scriptNote}</p>
        {#if script.labels.length}
          <fieldset class="labels"><legend>{t.diagramWords}</legend>
            {#each script.labels as label}<label class="line">{label.between}<input aria-label={label.between || t.diagramWords} maxlength="48" bind:value={label.text} oninput={() => sendScript(null)} /></label>{/each}
          </fieldset>
        {/if}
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
    {/if}
    {#if desk.tab !== "home"}
      <p class="reason not-advice">{guide.notAdvice}</p>
    {/if}
  </section>
</main>
{/if}

{#if desk.scam?.level === "alert" && !desk.dismissed}
  <div class="alarm" role="alertdialog" aria-labelledby="alarm-title">
    <h1 id="alarm-title">{guide.alertTitle}</h1>
    <ul>{#each guide.alertSteps as step}<li>{step}</li>{/each}</ul>
    {#if desk.scam.signs.length}<p>{l.heardSigns}: {desk.scam.signs.map((sign) => guide.signs[sign]).join(" · ")}</p>{/if}
    <Contact {desk} language={ui} {send} alarm />
    <button type="button" onclick={() => { desk.dismissed = true; }}>{l.close}</button>
  </div>
{/if}

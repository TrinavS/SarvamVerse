<script lang="ts">
  import { onMount } from "svelte";
  import type { Tab } from "../../src/protocol.ts";
  import { LINKS } from "../../src/legal/guidance.ts";
  import type { LegalText } from "./legal-text.ts";
  import type { Text } from "./text.ts";

  let { l, t, openApp }: { l: LegalText; t: Text; openApp: (tab?: Tab) => void } = $props();
  let landingEl = $state<HTMLDivElement>();
  let revealReady = $state(false);

  onMount(() => {
    if (!landingEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;

    const sections = landingEl.querySelectorAll<HTMLElement>(".reveal-section");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" }
    );

    revealReady = true;
    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        section.classList.add("is-visible");
      } else {
        observer.observe(section);
      }
    }
    return () => observer.disconnect();
  });
</script>

<div bind:this={landingEl} class={["landing", { "reveal-ready": revealReady }]}>
  <section class="lp-hero-centered">
    <div class="lp-floats-left" aria-hidden="false">
      <button type="button" class="lp-float-pill float-a" onclick={() => openApp("document")}>#{l.tabs.document}</button>
      <button type="button" class="lp-float-pill float-b" onclick={() => openApp("listen")}>#{l.tabs.listen}</button>
      <button type="button" class="lp-float-pill float-c" onclick={() => openApp("scam")}>#{l.tabs.scam}</button>
    </div>

    <div class="lp-hero-center">
      <svg class="lp-emblem" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2v5m0 10v5M2 12h5m10 0h5M4.93 4.93l3.54 3.54m7.06 7.06 3.54 3.54M19.07 4.93l-3.54 3.54M8.47 15.53l-3.54 3.54" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <h1 class="lp-title">{l.homeTitle}</h1>
      <p class="lp-sub">{l.landing.heroSub}</p>
      <div class="lp-ctas">
        <button type="button" class="btn-sky" onclick={() => openApp("home")}>
          <span>{l.landing.startTalking}</span>
          <span aria-hidden="true">→</span>
        </button>
        <button type="button" class="btn-threat-outline" onclick={() => openApp("scam")}>
          <svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
            <path d="M12 8v4m0 3.5h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
          <span>{l.landing.threatenedCta}</span>
        </button>
      </div>
    </div>

    <div class="lp-floats-right" aria-hidden="false">
      <button type="button" class="lp-float-pill float-d" onclick={() => openApp("draft")}>#{l.tabs.draft}</button>
      <button type="button" class="lp-float-pill float-e" onclick={() => openApp("home")}>#हिन्दी · தமிழ்</button>
      <button type="button" class="lp-float-pill float-f" onclick={() => openApp("tasks")}>#{l.tabs.tasks}</button>
    </div>
  </section>

  <section class="lp-band band-how reveal-section">
    <div class="lp-band-inner">
      <h2>{l.landing.howTitle}</h2>
      <div class="lp-steps-icons">
        {#each l.landing.howSteps as step, i}
          <article class="lp-step-clean reveal-card">
            <div class="lp-step-icon-wrap" aria-hidden="true">
              <span class="lp-step-num-badge">{i + 1}</span>
              {#if i === 0}
                <svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
              {:else if i === 1}
                <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6m-6 4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              {:else}
                <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-8 8H7l-4 2 1.2-3.6A8 8 0 1 1 21 12Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              {/if}
            </div>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </article>
        {/each}
      </div>
    </div>
  </section>

  <section class="lp-band band-features reveal-section">
    <div class="cloud-veil cloud-veil-top" aria-hidden="true"></div>
    <div class="lp-band-inner">
      <h2>{l.landing.featuresTitle}</h2>
      <div class="bento-grid">
        <button type="button" class="bento-card bento-lg bento-blue reveal-card" onclick={() => openApp("document")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6m-6 4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.document}</strong>
          <span class="bento-desc">{l.about.document}</span>
          <div class="bento-mini-ui" aria-hidden="true">
            <span class="mini-q">{l.documentExample}</span>
            <span class="mini-pill">{l.page} 4 · {l.points}</span>
          </div>
        </button>

        <button type="button" class="bento-card bento-lg bento-blue reveal-card" onclick={() => openApp("listen")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-14 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.listen}</strong>
          <span class="bento-desc">{l.about.listen}</span>
          <div class="bento-mini-ui" aria-hidden="true">
            <span class="mini-tag-warn">{l.contradicts}</span>
            <span class="mini-tag-ok">{l.agrees}</span>
          </div>
        </button>

        <button type="button" class="bento-card reveal-card" onclick={() => openApp("problem")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M9 11l2 2 4-4m-10-5h14v16H5V4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.problem}</strong>
          <span class="bento-desc">{l.about.problem}</span>
        </button>

        <button type="button" class="bento-card reveal-card" onclick={() => openApp("law")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 4v16m-7 0h14M5 8h14M5 8l-3 6h6L5 8Zm14 0-3 6h6l-3-6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.law}</strong>
          <span class="bento-desc">{l.about.law}</span>
        </button>

        <button type="button" class="bento-card bento-scam reveal-card" onclick={() => openApp("scam")}>
          <div class="bento-head">
            <span class="bento-icon bento-icon-red" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Zm0 5v4m0 3.5h.01" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.scam}</strong>
          <span class="bento-desc">{l.about.scam}</span>
        </button>

        <button type="button" class="bento-card bento-lg reveal-card" onclick={() => openApp("draft")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Zm9.5-11.5 3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.draft}</strong>
          <span class="bento-desc">{l.about.draft}</span>
        </button>

        <button type="button" class="bento-card bento-lg reveal-card" onclick={() => openApp("tasks")}>
          <div class="bento-head">
            <span class="bento-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 5h6v6H4V5Zm10 0h6v6h-6V5ZM4 15h6v6H4v-6Zm10 3h6m-3-3v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
            <span class="card-arrow" aria-hidden="true">→</span>
          </div>
          <strong>{l.tabs.tasks}</strong>
          <span class="bento-desc">{l.about.tasks}</span>
        </button>
      </div>
    </div>
  </section>

  <section class="lp-band band-privacy reveal-section">
    <div class="lp-band-inner lp-split-preview">
      <div class="lp-privacy">
        <h2>{l.landing.privacyTitle}</h2>
        <ul class="privacy-list">
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Zm-2.5 9 2 2 3.5-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            <span>{l.landing.privacyPoints[0]}</span>
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 3.5h.01M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            <span>{l.landing.privacyPoints[1]}</span>
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-14 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
            <span>{l.landing.privacyPoints[2]}</span>
          </li>
        </ul>
      </div>

      <div class="lp-preview" aria-hidden="true">
        <div class="lp-preview-top">
          <span class="lp-dot"></span><span class="lp-dot"></span><span class="lp-dot"></span>
          <span class="lp-preview-url">SarvamVerse</span>
        </div>
        <div class="lp-preview-body">
          <div class="lp-preview-mic">
            <svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 1 0-8 0v5a4 4 0 0 0 4 4Zm7-4a7 7 0 0 1-6 6.9V21h-2v-3.1A7 7 0 0 1 5 11h2a5 5 0 0 0 10 0h2Z" /></svg>
            <span>{t.hold}</span>
          </div>
          <div class="lp-preview-card">
            <span class="lp-preview-q">{l.documentExample}</span>
            <span class="lp-preview-badge">{l.points}</span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <div class="lp-band band-footer-wrap">
    <div class="cloud-veil cloud-veil-bottom" aria-hidden="true"></div>
    <div class="lp-band-inner lp-footer-stack">
      <section class="lp-emergency">
        <div class="lp-emergency-copy">
          <h2>{l.landing.emergencyTitle}</h2>
          <p>{l.landing.emergencyText}</p>
        </div>
        <div class="lp-emergency-actions">
          <a class="btn-danger" href="tel:1930">{l.helplineNumber}</a>
          <a class="text-link" href={LINKS.portal} target="_blank" rel="noreferrer">{l.portalUrl}</a>
          <button type="button" class="btn-danger-outline" onclick={() => openApp("scam")}>{l.tabs.scam}</button>
        </div>
      </section>

      <section class="lp-cta-band reveal-section">
        <h2>{l.homeTitle}</h2>
        <button type="button" class="btn-white-cta" onclick={() => openApp("home")}>
          <span>{l.landing.startTalking}</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>

      <footer class="lp-footer">
        <p>{l.landing.footerNote}</p>
      </footer>
    </div>
  </div>
</div>

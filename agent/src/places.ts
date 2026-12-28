import { AgentBrowser } from "./browser.ts";
import { Calculator, Clocks, Notes, type Desktop } from "./desktop.ts";
import type { Places, Surface } from "./surface.ts";

export const WIKIPEDIA = "https://en.wikipedia.org/wiki/Main_Page";

export interface PlaceOptions {
  desktop: Desktop;
  demoSite: string;
  /** A website the user typed, if any. */
  ownSite: string | null;
  notesFolder?: string;
  /** False on a shared server or phone, where there is no personal desktop to control. */
  allowDesktop?: boolean;
  openSite(url: string): Promise<AgentBrowser>;
}

/** Everything the agent may open. The model picks a name and can't add to the list. */
export function createPlaces({ desktop, demoSite, ownSite, notesFolder, allowDesktop = true, openSite }: PlaceOptions): Places {
  const open: Record<string, () => Promise<Surface | null>> = {
    ...(ownSite ? { "Chosen website": () => openSite(ownSite) } : {}),
    "Demo form": () => openSite(demoSite),
    Wikipedia: () => openSite(WIKIPEDIA),
    ...(allowDesktop ? {
      Calculator: async () => { await desktop.open("calculator"); return new Calculator(desktop); },
      Notes: async () => new Notes(desktop, notesFolder),
      Clocks: async () => { await desktop.open("clocks"); return new Clocks(desktop); },
      // These hold private files and events, so they are opened for the user and never read.
      Files: async () => { await desktop.launch("nautilus", ["--new-window"]); return null; },
      Calendar: async () => { await desktop.launch("gnome-calendar", []); return null; },
    } : {}),
  };
  return {
    names: Object.keys(open),
    open: (name) => {
      const start = Object.hasOwn(open, name) ? open[name] : undefined;
      return start ? start() : Promise.reject(new Error(`${name} is not a place the agent can open`));
    },
  };
}

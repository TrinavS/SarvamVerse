import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [svelte()],
  // Inlined assets would be blocked by the page's security policy.
  build: { outDir: "../dist/ui", emptyOutDir: true, assetsInlineLimit: 0 },
});

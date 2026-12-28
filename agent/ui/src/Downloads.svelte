<script lang="ts" module>
  import type { SavedFile } from "../../src/protocol.ts";

  /** The secret link's token, if this server uses one. A shared server uses a cookie instead. */
  export function fileUrl({ id }: SavedFile, inline = false): string {
    const query = new URLSearchParams();
    const token = location.hash.slice(1) || sessionStorage.getItem("sarvamverse_token");
    if (token) query.set("token", token);
    if (inline) query.set("inline", "1");
    return `/file/${id}${query.size ? `?${query}` : ""}`;
  }
</script>

<script lang="ts">
  let { files, label = "" }: { files: SavedFile[]; label?: string } = $props();
</script>

<div class="choices" role="status">
  {#if label}<p class="reason">{label}</p>{/if}
  {#each files as file (file.id)}
    <a class="receipt" href={fileUrl(file)} download={file.name}>⬇ {file.name}</a>
  {/each}
</div>

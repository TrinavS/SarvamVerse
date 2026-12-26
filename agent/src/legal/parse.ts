export function parse(raw: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data === "object" && data !== null) return data as Record<string, unknown>;
  } catch {
    // Reported below, like any other unusable reply.
  }
  throw new Error("The reply could not be read. Please try again");
}

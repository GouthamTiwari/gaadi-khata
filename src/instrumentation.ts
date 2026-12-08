// Runs once when the server starts (never during `next build` or tests): gives
// the public sample fleet its trip history, so reports are not empty.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSampleHistory } = await import("@/lib/sample-fleet");
    ensureSampleHistory();
  } catch (err) {
    // The app works without sample history, so a problem here must not stop the start.
    console.error("[sample fleet]", err);
  }
}

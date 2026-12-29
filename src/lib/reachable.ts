/** The one line in public/online.txt. */
export const ONLINE_TEXT = "JEREBU / MY is online";
const LIMIT_MS = 5000;

/**
 * Whether this site itself answers. The browser can report a connection on Wi-Fi that still wants a
 * sign-in, where any address may answer 200 with the sign-in page, so the text must match too.
 */
export async function siteReachable(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMIT_MS);
  try {
    const response = await fetch("/online.txt", {
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    return response.ok && (await response.text()).trim() === ONLINE_TEXT;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

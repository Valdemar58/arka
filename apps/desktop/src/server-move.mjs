import { assessServer } from "./compatibility.mjs";

export const previousOrigin = "https://pivocinema.duckdns.org";
export const nextOrigin = "https://arkacinema.duckdns.org";

export async function moveOfficialProfile(profiles, fetchInfo, cookiesFor) {
  const entries = profiles.data.profiles;
  const old = entries.find(p => p.origin === previousOrigin);
  if (!old || entries.some(p => p.origin === nextOrigin)) return;

  // Both TLS origins must explicitly advertise the cutover. DNS alone cannot activate it.
  const signal = AbortSignal.timeout(3500);
  try {
    for (const origin of [previousOrigin, nextOrigin]) {
      const response = await fetchInfo(origin + "/api/desktop/info", {
        signal, credentials: "omit", redirect: "error", cache: "no-store",
      });
      if (!response.ok) return;
      const info = await response.json();
      if (info.canonicalOrigin !== nextOrigin) return;
      assessServer(info);
    }
  } catch { return; } // Offline or still deploying. Keep using the saved profile.

  const cookies = cookiesFor(old);
  const name = "anime_calendar_session";
  const [existing] = await cookies.get({ url: nextOrigin, name });
  if (!existing) {
    const [cookie] = await cookies.get({ url: previousOrigin, name });
    if (cookie?.hostOnly && cookie.secure && cookie.httpOnly && cookie.path === "/") {
      await cookies.set({ url: nextOrigin, name, value: cookie.value, path: "/",
        secure: true, httpOnly: true, sameSite: cookie.sameSite, expirationDate: cookie.expirationDate });
      await cookies.flushStore();
    }
  }
  old.origin = nextOrigin;
  old.settings.server = nextOrigin;
  if (old.name === "Пивосинема" || old.name === new URL(previousOrigin).host) old.name = "Arka";
  for (const wizard of [old.wizard, profiles.data.draft]) {
    if (wizard?.server === previousOrigin) wizard.server = nextOrigin;
  }
  await profiles.save();
}

// Two explicitly configured profiles can refer to different accounts. Keep both intact.
export function savedOfficialAddress(entries, origin) {
  if (![previousOrigin, nextOrigin].includes(origin) || entries.some(p => p.origin === origin)) return origin;
  return entries.find(p => p.origin === previousOrigin || p.origin === nextOrigin)?.origin ?? origin;
}

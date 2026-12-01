export function videoEmbed(player: string, origin: string) {
  const url = new URL(player);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Некорректный адрес видеоплеера");
  if (url.hostname === "youtube.com") url.hostname = "www.youtube.com";
  const youtube = ["www.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname) && url.pathname.startsWith("/embed/");
  url.searchParams.set("autoplay", "1");
  if (youtube) {
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", new URL(origin).origin);
    url.searchParams.set("playsinline", "1");
    // The app main frame owns fullscreen; desktop does not grant it to external frames.
    url.searchParams.set("fs", "0");
  }
  return { src: url.href, youtube };
}

export function youtubeError(code: number) {
  const messages: Record<number, string> = {
    2: "YouTube не распознал адрес ролика.",
    5: "YouTube не смог воспроизвести ролик в этом браузере.",
    100: "Ролик удалён или доступен только владельцу.",
    101: "Автор запретил просмотр этого ролика внутри приложения.",
    150: "Автор запретил просмотр этого ролика внутри приложения.",
    153: "YouTube не принял идентификацию приложения.",
  };
  return `${messages[code] ?? "YouTube не смог запустить видео."} Код ${code}.`;
}

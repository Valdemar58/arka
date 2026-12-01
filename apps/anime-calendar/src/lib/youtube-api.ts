type Player = { destroy: () => void };
type Api = { Player: new (frame: HTMLIFrameElement, options: { events: {
  onReady: () => void; onError: (event: { data: number }) => void;
  onStateChange: (event: { data: number }) => void; onAutoplayBlocked: () => void;
} }) => Player };
type YouTubeWindow = Window & { YT?: Api; onYouTubeIframeAPIReady?: () => void };
let pending: Promise<Api> | null = null;

export function youtubeApi(): Promise<Api> {
  const host = window as YouTubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (pending) return pending;
  pending = new Promise<Api>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = host.onYouTubeIframeAPIReady;
    const cleanup = () => { clearTimeout(timer); if (host.onYouTubeIframeAPIReady === ready) host.onYouTubeIframeAPIReady = previous; };
    const fail = () => { cleanup(); script.remove(); reject(new Error("Не удалось связаться с YouTube. Проверьте сеть или откройте ролик на сайте.")); };
    const ready = () => { cleanup(); try { previous?.(); } finally { if (host.YT?.Player) resolve(host.YT); else fail(); } };
    const timer = setTimeout(fail, 15000);
    host.onYouTubeIframeAPIReady = ready;
    script.src = "https://www.youtube.com/iframe_api";
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { pending = null; throw error; });
  return pending;
}

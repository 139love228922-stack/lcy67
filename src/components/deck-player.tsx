import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

const VOL_KEY = "yomiate-volume";

function readVolume() {
  try {
    const value = Number(localStorage.getItem(VOL_KEY));
    if (Number.isFinite(value) && value >= 0 && value <= 100) return value;
  } catch {
    /* ignore */
  }
  return 70;
}

function post(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

export function DeckPlayer({
  videoId,
  title,
  start,
  end,
  loop = false,
}: {
  videoId: string;
  title: string;
  start?: number;
  end?: number;
  loop?: boolean;
}) {
  const { t } = useI18n();
  const widgetId = useId().replace(/:/g, "");
  const frame = useRef<HTMLIFrameElement>(null);
  const wantPlay = useRef(false);
  const playingRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [armed, setArmed] = useState(false);
  const [volume, setVolume] = useState(70);
  const [origin, setOrigin] = useState("");
  const volumeRef = useRef(70);

  useEffect(() => {
    setOrigin(window.location.origin);
    const stored = readVolume();
    volumeRef.current = stored;
    setVolume(stored);
  }, []);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (!String(event.origin).includes("youtube")) return;
      if (event.source !== frame.current?.contentWindow) return;
      let data = event.data as { event?: string; info?: number } | string;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data) as { event?: string; info?: number };
        } catch {
          return;
        }
      }
      if (data.event === "onReady" || data.event === "initialDelivery") {
        post(frame.current, "setVolume", [volumeRef.current]);
        if (wantPlay.current) kick();
      }
      if (data.event === "onStateChange") {
        const on = data.info === 1;
        playingRef.current = on;
        setPlaying(on);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  function listen() {
    frame.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "listening", id: widgetId, channel: "widget" }),
      "*",
    );
    post(frame.current, "setVolume", [volumeRef.current]);
    if (volumeRef.current === 0) post(frame.current, "mute");
  }

  function kick() {
    listen();
    post(frame.current, "unMute");
    post(frame.current, "setVolume", [volumeRef.current]);
    post(frame.current, "playVideo");
  }

  function toggle() {
    if (playingRef.current) {
      wantPlay.current = false;
      post(frame.current, "pauseVideo");
      playingRef.current = false;
      setPlaying(false);
      return;
    }
    wantPlay.current = true;
    setArmed(true);
    kick();
    window.setTimeout(() => {
      if (wantPlay.current && !playingRef.current) kick();
    }, 700);
  }

  function onVolume(value: number) {
    volumeRef.current = value;
    setVolume(value);
    try {
      localStorage.setItem(VOL_KEY, String(value));
    } catch {
      /* ignore */
    }
    post(frame.current, "setVolume", [value]);
    post(frame.current, value === 0 ? "mute" : "unMute");
  }

  const referrer = origin ? `&widget_referrer=${encodeURIComponent(origin + "/")}` : "";
  const src = [
    `https://www.youtube-nocookie.com/embed/${videoId}`,
    `?enablejsapi=1&rel=0&playsinline=1&modestbranding=1&controls=1`,
    armed ? "&autoplay=1" : "",
    referrer,
    start != null ? `&start=${start}` : "",
    end != null ? `&end=${end}` : "",
    loop ? `&loop=1&playlist=${videoId}` : "",
  ].join("");

  return (
    <div className="mt-4 border border-line bg-surface">
      <div className="flex items-center gap-3 px-3 py-3">
        <button
          type="button"
          onClick={toggle}
          className="h-10 shrink-0 border border-accent px-3 font-display text-xs tracking-widest text-accent"
        >
          {playing ? t("stop") : t("play")}
        </button>
        <p className="min-w-0 flex-1 truncate text-sm text-fg">{title}</p>
        <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
          <span className="font-display tracking-widest">{t("volume")}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            aria-label={t("volume")}
            onChange={(event) => onVolume(Number(event.target.value))}
            className="w-16 accent-[#2ef2ff]"
          />
        </label>
      </div>
      <iframe
        ref={frame}
        title={title}
        src={src}
        className="h-48 w-full"
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={listen}
      />
    </div>
  );
}

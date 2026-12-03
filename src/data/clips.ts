export type Clip = {
  id: string;
  start: number;
  end: number;
  title: string;
};

/** Official uploads only. Each window is a short chorus, not the full track. */
const CLIPS: Record<string, Clip> = {
  "ただ君に晴れ": { id: "-VKIqrvVOpo", start: 46, end: 76, title: "ただ君に晴れ" },
  "又三郎": { id: "siNFnlqtd8M", start: 78, end: 108, title: "又三郎" },
  "脳裏上のcracker": { id: "3iAXclHlTTg", start: 62, end: 92, title: "脳裏上のクラッカー" },
  "marshall maximizer": { id: "jMKPYg0uhCI", start: 40, end: 70, title: "Marshall Maximizer" },
  "昼鳶": { id: "6-YdwCEmPro", start: 55, end: 85, title: "昼鳶" },
  "逆光": { id: "gt-v_YCkaMY", start: 22, end: 52, title: "逆光" },
  burikinodance: { id: "HMNRN67JHV8", start: 48, end: 78, title: "ブリキノダンス" },
  "初音ミクの消失": { id: "VWVtIg5cdDU", start: 58, end: 88, title: "初音ミクの消失" },
  "青春complex": { id: "Yd8kUoB72xU", start: 15, end: 45, title: "青春コンプレックス" },
  "かくれんば": { id: "oi8ArKYLwBY", start: 8, end: 38, title: "かくれんぼ" },
  akanesasu: { id: "L_vrDEBzd_M", start: 40, end: 70, title: "akanesasu" },
  taidada: { id: "0RkX1mBIjRA", start: 66, end: 96, title: "TAIDADA" },
  medianoche: { id: "sBpITQ7oXxM", start: 19, end: 49, title: "Medianoche" },
};

export function clipFor(source: string): Clip | null {
  const key = source.trim();
  if (CLIPS[key]) return CLIPS[key];
  const lower = key.toLowerCase();
  const found = Object.entries(CLIPS).find(([name]) => name.toLowerCase() === lower);
  return found ? found[1] : null;
}

// The live text of countdown and clock layers, shared by the studio and the published page.

export function countdownText(to, now = Date.now()) {
  const t = Date.parse(to || '');
  if (!Number.isFinite(t)) return 'Set a date';
  let s = Math.max(0, Math.floor((t - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const hr = Math.floor(s / 3600); s -= hr * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d}d ${pad(hr)}:${pad(m)}:${pad(s)}`;
}

export function clockText(now = new Date()) {
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

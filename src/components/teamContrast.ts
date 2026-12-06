// Display-only palette: keep stored brand colors and logos unchanged.
const palette: Record<string, string> = {
  RCB: '#ff8080', KKR: '#bd9bff', RR: '#ff8ac5', PMW: '#83c5ff',
};
export function readableAccent(input?: string | null): string {
  const raw = input?.trim() || '';
  const short = /^#[0-9a-f]{3}$/i.test(raw);
  const hex = short ? '#' + raw.slice(1).split('').map(c => c + c).join('') : raw;
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#ffad80';
  // Blend towards white until every channel is at least 128. This keeps
  // dark-surface labels visible and dark button text readable.
  const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
  const min = Math.min(...rgb);
  const mix = min < 128 ? (128-min)/(255-min) : 0;
  return '#' + rgb.map(c => Math.round(c+(255-c)*mix).toString(16).padStart(2,'0')).join('');
}
export function teamAccent(name?: string | null, fallback?: string | null): string {
  return palette[name?.toUpperCase() || ''] || readableAccent(fallback);
}

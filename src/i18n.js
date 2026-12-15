// volante à direita (drive_side: rhd): o banco da frente esquerdo passa a ser o do passageiro e o direito o do condutor
export const SEAT_SWAP = { seat_fl: 'seat_fr', seat_fr: 'seat_fl' };
// e o banco do condutor aparece sempre primeiro nas listas (pedido do Diogo, 08/12/2026)
export function driverFirst(keys, rhd) {
  const a = keys.indexOf('seat_fl'), b = keys.indexOf('seat_fr');
  if (!rhd || a < 0 || b < 0) return keys;
  const k = keys.slice(); k[a] = 'seat_fr'; k[b] = 'seat_fl'; return k;
}

// build.mjs embeds every src/translations/*.json in both the card and the simulator.
const strings = new Map(Object.entries(__GFT_TRANSLATIONS__));
export const languages = [...strings.keys()];

export function locale(hass) {
  return String(hass?.locale?.language || hass?.language || 'en').trim().replaceAll('_', '-').toLowerCase();
}

// Try the full tag first, then its parents (e.g. zh-Hant-TW → zh-Hant → zh).
function parent(code) {
  const i = code.lastIndexOf('-');
  return i < 0 ? 'en' : code.slice(0, i);
}

export function lang(hass) {
  let code = locale(hass);
  while (code !== 'en' && !strings.has(code)) code = parent(code);
  return code;
}

export function t(hass, key, values) {
  let code = lang(hass);
  while (true) {
    const text = strings.get(code)?.[key];
    // An empty string is intentional, e.g. no extra warning for the rear trunk.
    if (typeof text === 'string') {
      return values ? text.replace(/\{(\w+)\}/g, (token, name) => values[name] ?? token) : text;
    }
    if (code === 'en') return key;
    code = parent(code);
  }
}

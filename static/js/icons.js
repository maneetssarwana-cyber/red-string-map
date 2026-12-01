/**
 * Consistent 1.75px-stroke vector icons for UI controls, landmarks, and clue tokens.
 */

const UI_PATHS = {
  thread:
    '<path d="M4 17c4-8 6 4 10-4s4-7 6-7"/><circle cx="4" cy="17" r="2"/><circle cx="20" cy="6" r="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.4c.7.6 1 1.4 1 2.1v.5h6v-.5c0-.7.3-1.5 1-2.1A6 6 0 0 0 12 3z"/>',
  share:
    '<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 15V3m0 0-4 4m4-4 4 4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/>',
  pin: '<path d="M12 21s-6-5.7-6-10.5a6 6 0 1 1 12 0C18 15.3 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2.2"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  compass:
    '<circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/>',
  users:
    '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.4 0 4 1.2 4 4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock:
    '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>',
  external:
    '<path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  anchor:
    '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M7 10h10M5 14a7 7 0 0 0 14 0"/>',
  wave: '<path d="M3 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  lantern:
    '<path d="M9 4h6M8 8h8a2 2 0 0 1 2 2v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5v-5a2 2 0 0 1 2-2Z"/><path d="M12 4v4m0 12v2"/>',
  tea: '<path d="M5 10h11v4a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5v-4Z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/><path d="M8 6c0-1 .8-1.8.8-2.5M12 6c0-1 .8-1.8.8-2.5"/>',
  fox: '<path d="M5 5l4 4h6l4-4 1 7-8 7-8-7 1-7Z"/><circle cx="9.5" cy="12" r=".8"/><circle cx="14.5" cy="12" r=".8"/>',
  leaf: '<path d="M5 19C5 10 11 5 19 5c0 8-5 14-14 14Z"/><path d="M5 19c4-4 7-7 11-11"/>',
  torii: '<path d="M4 6h16M6 10h12M8 6v14M16 6v14M12 6v4"/>',
  sundial: '<path d="M4 18h16M6 18a6 6 0 0 1 12 0M12 18l5-8"/>',
  star: '<polygon points="12 3 14.8 9 21 9.8 16.5 14.2 17.6 20.5 12 17.5 6.4 20.5 7.5 14.2 3 9.8 9.2 9 12 3"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/>',
  prism: '<polygon points="12 4 20 19 4 19 12 4"/><path d="M12 4v15"/>',
  chime: '<path d="M5 6h14M8 6v10M12 6v13M16 6v8"/>',
};

export function iconSvg(name, size = 16, className = "") {
  const inner = UI_PATHS[name] || UI_PATHS.compass;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${inner}</svg>`;
}

export function landmarkGlyphInner(kind) {
  switch (kind) {
    case "lighthouse":
      return '<path d="M-4 7 L-2 -5 L2 -5 L4 7 Z M-5 7 L5 7 M-3 -5 L3 -5 M0 -9 L0 -6"/>';
    case "bell":
      return '<path d="M-5 4 C-5 -3, -3 -6, 0 -6 C3 -6, 5 -3, 5 4 Z M-6 4 L6 4 M0 5 L0 7"/>';
    case "crane":
      return '<path d="M-5 7 L-5 -5 L5 -2 M0 -3 L0 3"/>';
    case "stack":
      return '<path d="M-6 6 L-4 -5 L-1 6 M0 6 L3 -7 L6 6"/>';
    case "lantern":
      return '<rect x="-4" y="-5" width="8" height="9" rx="3"/><path d="M0 -8 L0 -5 M0 4 L0 7"/>';
    case "teahouse":
      return '<path d="M-7 -1 L0 -6 L7 -1 M-5 -1 L-5 6 L5 6 L5 -1"/>';
    case "torii":
      return '<path d="M-7 -5 L7 -5 M-5 -2 L5 -2 M-4 -5 L-4 6 M4 -5 L4 6"/>';
    case "fox":
      return '<path d="M-5 -5 L-2 -2 L2 -2 L5 -5 L5 1 L0 6 L-5 1 Z"/>';
    case "pagoda":
      return '<path d="M-6 5 L6 5 M-5 1 L0 -2 L5 1 M-4 -3 L0 -6 L4 -3"/>';
    case "koi":
      return '<path d="M-6 0 C-2 -5, 4 -4, 6 0 C4 4, -2 5, -6 0 Z M-6 0 L-9 -3 L-9 3 Z"/>';
    case "sundial":
      return '<path d="M-6 5 L6 5 M-5 5 A5 5 0 0 1 5 5 M0 5 L4 -3"/>';
    case "astrolabe":
      return '<circle cx="0" cy="0" r="6"/><path d="M-6 0 L6 0 M0 -6 L0 6"/>';
    case "cliff":
      return '<path d="M-7 6 L-2 -4 L3 1 L7 -2 L7 6 Z"/>';
    case "star":
      return '<polygon points="0,-7 2,-2 7,-2 3,1 4,6 0,3 -4,6 -3,1 -7,-2 -2,-2"/>';
    case "pool":
      return '<ellipse cx="0" cy="1" rx="6.5" ry="3.8"/><path d="M-3 1 Q0 -1 3 1"/>';
    case "chime":
      return '<path d="M-5 -5 L5 -5 M-3 -5 L-3 3 M0 -5 L0 6 M3 -5 L3 2"/>';
    default:
      return '<circle cx="0" cy="0" r="5"/><path d="M0 -6 L0 6 M-6 0 L6 0"/>';
  }
}

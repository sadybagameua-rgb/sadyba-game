const iconPaths: Record<string, string> = {
  house: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/><path d="M8 21v-6h8v6"/>',
  sprout: '<path d="M12 22v-9"/><path d="M12 13c-5 0-8-3-8-8 5 0 8 3 8 8Z"/><path d="M12 16c0-5 3-8 8-8 0 5-3 8-8 8Z"/>',
  paw: '<circle cx="7.5" cy="8" r="2"/><circle cx="16.5" cy="8" r="2"/><circle cx="4.5" cy="13" r="2"/><circle cx="19.5" cy="13" r="2"/><path d="M12 12c-3 0-6 4-6 7 0 2 2 3 4 2l2-1 2 1c2 1 4 0 4-2 0-3-3-7-6-7Z"/>',
  tractor: '<path d="M3 16h13l2 3H7a4 4 0 0 1-4-3Z"/><path d="M7 16V9h6l2 7M10 9V6h4l2 3"/><circle cx="7" cy="19" r="2"/><circle cx="18" cy="19" r="3"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  warehouse: '<path d="m3 10 9-7 9 7v11H3z"/><path d="M7 21v-7h10v7M7 10h10"/>',
  store: '<path d="M4 10v10h16V10"/><path d="M3 10 5 4h14l2 6a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2Z"/><path d="M9 20v-6h6v6"/>',
  hammer: '<path d="m14 7 3-3 4 4-3 3"/><path d="m16 9-8 8"/><path d="M5 19 3 21"/>',
  landmark: '<path d="m3 9 9-6 9 6"/><path d="M4 21h16M6 10v8m4-8v8m4-8v8m4-8v8"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.6-.6-1.6-1-3-1-1.7 0-3 .8-3 2s1 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.2 0-2.4-.4-3-1.1M12 6v12"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M3 21h14"/><path d="M7 7h6v5H7zm9 1h2l2 2v7a2 2 0 0 1-4 0v-4"/>',
  wheat: '<path d="M12 22V3"/><path d="M12 7c-4 0-6-2-6-5 4 0 6 2 6 5Zm0 4c4 0 6-2 6-5-4 0-6 2-6 5Zm0 2c-4 0-6-2-6-5 4 0 6 2 6 5Zm0 4c4 0 6-2 6-5-4 0-6 2-6 5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  rain: '<path d="M20 15.5A4.5 4.5 0 0 0 18 7h-1A6 6 0 1 0 5 9"/><path d="m8 16-1 3m6-3-1 3m6-3-1 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pause: '<path d="M8 5v14m8-14v14"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  skip: '<path d="M5 5v14l10-7zM19 5v14"/>',
  news: '<path d="M4 4h14a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2z"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  checks: '<path d="m3 6 2 2 4-4m3 2h9M3 13l2 2 4-4m3 2h9M3 20l2 2 4-4m3 2h9"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/>',
  compress: '<path d="M8 3v3a2 2 0 0 1-2 2H3m13-5v3a2 2 0 0 0 2 2h3M3 16h3a2 2 0 0 1 2 2v3m13-5h-3a2 2 0 0 0-2 2v3"/>',
  heart: '<path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/>',
  settings: '<path d="m9.7 3-.5 2a8 8 0 0 0-1.6.9l-2-.6-2.3 4 1.5 1.5v2l-1.5 1.5 2.3 4 2-.6a8 8 0 0 0 1.6.9l.5 2h4.6l.5-2a8 8 0 0 0 1.6-.9l2 .6 2.3-4-1.5-1.5v-2l1.5-1.5-2.3-4-2 .6a8 8 0 0 0-1.6-.9l-.5-2Z"/><circle cx="12" cy="12" r="3"/>',
};

export type IconName = keyof typeof iconPaths;

export function icon(name: IconName, size = 24): string {
  const paths = iconPaths[name];
  if (!paths) throw new Error(`UNKNOWN_ICON:${name}`);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

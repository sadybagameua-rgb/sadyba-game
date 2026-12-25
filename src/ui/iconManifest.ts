export type IconSlotId = 'date' | 'money' | 'weather' | 'attention' | 'layers' | 'journal' | 'settings'
  | 'next-step' | 'decisions' | 'ohliad' | 'zemlia' | 'polya' | 'tekhnika' | 'pratsivnyky'
  | 'tvaryny' | 'vyrobnytstvo' | 'sklady' | 'lohistyka' | 'torhivlia' | 'finansy' | 'upravlinnia' | 'more';

export const iconManifest: Record<IconSlotId, string | null> = {
  date: null, money: null, weather: null, attention: null, layers: null, journal: null,
  settings: null, 'next-step': null, decisions: null, ohliad: null, zemlia: null, polya: null,
  tekhnika: null, pratsivnyky: null, tvaryny: null, vyrobnytstvo: null, sklady: null,
  lohistyka: null, torhivlia: null, finansy: null, upravlinnia: null, more: null,
};

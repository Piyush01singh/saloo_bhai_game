const solid = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${path}</svg>`;
const line = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

export const ICON = {
  play: solid('<path d="M7 4.2c0-1.3 1.4-2 2.5-1.400l11 7.800c.9.7.9 2.1 0 2.800l-11 7.800C8.4 21.8 7 21.1 7 19.800Z"/>'),
  pause: solid('<rect x="5" y="4" width="5" height="16" rx="1.8"/><rect x="14" y="4" width="5" height="16" rx="1.8"/>'),
  gear: line('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.800v3M12 18.200v3M2.8 12h3M18.2 12h3M5.5 5.500l2.1 2.100M16.4 16.400l2.1 2.100M5.5 18.500l2.1-2.100M16.4 7.600l2.1-2.1"/>'),
  retry: line('<path d="M20 11a8 8 0 1 0-2.3 6.5"/><path d="M20.5 4.500V11H14"/>'),
  home: line('<path d="M3.5 11.5 12 4l8.5 7.500M6 10v10h12V10"/>'),
  sound: line('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500Z" fill="currentColor"/><path d="M16 9a4.2 4.2 0 0 1 0 6M18.7 6.300a8 8 0 0 1 0 11.4"/>'),
  muted: line('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500Z" fill="currentColor"/><path d="m16.5 9.5 5 5M21.5 9.500l-5 5"/>'),
  close: line('<path d="M6 6l12 12M18 6 6 18"/>'),
  trophy: solid('<path d="M7 3h10v2h3.500v3c0 2.6-1.8 4.4-4.2 4.800A5 5 0 0 1 13.2 15v2.500H16a1 1 0 0 1 1 1V21H7v-2.500a1 1 0 0 1 1-1h2.800V15a5 5 0 0 1-3.1-2.200C5.3 12.4 3.5 10.6 3.5 8V5H7Zm0 4H5.500v1c0 1.2.6 2.1 1.5 2.500Zm10 0v3.500c.9-.4 1.5-1.3 1.5-2.500V7Z"/>')
};

export const COIN = '<i class="coin" aria-hidden="true"></i>';

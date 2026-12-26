/** The whole game uses these colors and nothing else. "Dusk garden": plum night, warm lights. */
export const PAL = {
  outline: '#2a1b3d',
  bgTop: '#3b2a5c',
  bgBottom: '#241a3a',
  panel: '#3f3063',
  panelLight: '#56437f',
  tileA: '#5a4787',
  tileB: '#624e91',
  cream: '#f3dcb4',
  white: '#fff8ea',
  gold: '#ffc94d',
  goldDark: '#e89a2b',
  coral: '#ff7a6b',
  pink: '#ff9fb8',
  mint: '#5fd8a4',
  leaf: '#7bd66b',
  teal: '#3fc1c9',
  tealDark: '#2a9aa6',
  sky: '#5db8f5',
  lavender: '#9f84f5',
} as const;

export const hex = (css: string): number => parseInt(css.slice(1), 16);

/** Signature color per tier (index 0 unused), used for merge sparks and rings. */
export const TIER_COLORS: number[] = [
  0xffffff,
  hex(PAL.gold),
  hex(PAL.sky),
  hex(PAL.mint),
  hex(PAL.pink),
  hex(PAL.coral),
  hex(PAL.lavender),
  hex('#fff3c4'),
];

export const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif';

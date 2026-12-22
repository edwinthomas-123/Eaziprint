import navySuitImg from '../assets/images/attire_navy_suit_1797913925651.jpg';
import charcoalSuitImg from '../assets/images/attire_charcoal_suit_1797913923597.jpg';
import menBlueShirtImg from '../assets/images/attire_men_white_shirt_1797913925222.jpg';
import womenBlazerImg from '../assets/images/attire_women_blazer_1797913926419.jpg';
import nehruKurtaImg from '../assets/images/attire_nehru_kurta_1797913923808.jpg';
import doctorCoatImg from '../assets/images/attire_doctor_coat_1797913927174.jpg';
import type { GarmentKeyConfig } from '../utils/passportBgRemover';

export type AttireCategory =
  | 'all'
  | 'studio'
  | 'men'
  | 'women'
  | 'traditional'
  | 'uniform'
  | 'kids';

export interface AttireDefaultFit {
  /** Horizontal offset as fraction of canvas width (-0.5..0.5) */
  offsetX: number;
  /** Vertical center anchor as fraction of canvas height (0..1) */
  offsetY: number;
  /** Width relative to canvas width */
  scale: number;
  /** Where the collar opening sits inside the garment canvas (0..1) */
  collarY: number;
}

export interface AttireItem {
  id: string;
  name: string;
  category: Exclude<AttireCategory, 'all'>[];
  kind: 'photo' | 'svg';
  /** For 'photo' items: bundled image source */
  photoSrc?: string;
  keyConfig?: GarmentKeyConfig;
  /** Optional CSS filter preset for instant photorealistic colorways */
  filterPreset?: {
    hue?: number;
    sat?: number;
    bright?: number;
    contrast?: number;
  };
  /** For 'svg' items: parametric template id */
  svgTemplate?:
    | 'suit-tie'
    | 'suit-open'
    | 'double-breasted'
    | 'tuxedo'
    | 'dress-shirt'
    | 'polo-shirt'
    | 'bandhgala'
    | 'nehru-jacket'
    | 'kurta'
    | 'women-blazer'
    | 'women-blouse'
    | 'women-kurti'
    | 'saree-blouse'
    | 'saree-silk'
    | 'doctor-coat'
    | 'scrubs'
    | 'lawyer-coat'
    | 'pilot-shirt'
    | 'school-uniform'
    | 'kids-shirt';
  /** Default editable fabric colors for SVG items */
  defaultColors?: {
    primary: string;
    secondary: string;
    accent: string;
  };
  defaultFit: AttireDefaultFit;
  isColorEditable?: boolean;
  /** Visual preview swatch gradient/colors for thumbnail when SVG or photo recolor */
  badge?: string;
}

export const ATTIRE_CATEGORIES: { id: AttireCategory; label: string }[] = [
  { id: 'all', label: 'All (36)' },
  { id: 'studio', label: 'Real Photo' },
  { id: 'men', label: 'Men Formal' },
  { id: 'women', label: 'Women' },
  { id: 'traditional', label: 'Traditional' },
  { id: 'uniform', label: 'Medical & Pro' },
  { id: 'kids', label: 'Kids / School' },
];

const NAVY_SUIT_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
  neckCut: { cx: 0.495, topY: 0.055, bottomY: 0.258, halfW: 0.095, curve: 1 },
};

const CHARCOAL_SUIT_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 20,
};

const OXFORD_SHIRT_KEY: GarmentKeyConfig = {
  whiteTolerance: 22,
  edgeRamp: 18,
  neckCut: { cx: 0.498, topY: 0.06, bottomY: 0.242, halfW: 0.096, curve: 1 },
};

const WOMEN_BLAZER_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
  neckCut: { cx: 0.495, topY: 0.065, bottomY: 0.268, halfW: 0.088, curve: 1 },
};

const NEHRU_KURTA_KEY: GarmentKeyConfig = {
  whiteTolerance: 13,
  edgeRamp: 14,
  neckCut: { cx: 0.495, topY: 0.045, bottomY: 0.278, halfW: 0.105, curve: 1 },
};

const DOCTOR_COAT_KEY: GarmentKeyConfig = {
  whiteTolerance: 9,
  edgeRamp: 11,
  neckCut: { cx: 0.502, topY: 0.045, bottomY: 0.255, halfW: 0.112, curve: 1 },
};

export const ATTIRE_CATALOG: AttireItem[] = [
  // ======================== 16 PHOTOREALISTIC STUDIO GARMENTS ========================
  {
    id: 'photo-navy-suit',
    name: 'Navy Suit · Wine Tie',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'photo-charcoal-suit',
    name: 'Charcoal Suit · Navy Tie',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'photo-black-suit',
    name: 'Jet Black Executive Suit',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: 0, sat: 0.08, bright: 0.82, contrast: 1.14 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'photo-royal-suit',
    name: 'Royal Blue Suit · Crimson',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: -8, sat: 1.35, bright: 1.24, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'photo-light-grey-suit',
    name: 'Silver Grey Suit · Blue Tie',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    filterPreset: { hue: 0, sat: 0.72, bright: 1.22, contrast: 1.04 },
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'photo-emerald-suit',
    name: 'Deep Forest Suit',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: -65, sat: 0.9, bright: 1.02, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'photo-men-blue-shirt',
    name: 'Sky Blue Oxford Shirt',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: menBlueShirtImg,
    keyConfig: OXFORD_SHIRT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'photo-men-white-shirt',
    name: 'Crisp White Formal Shirt',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: menBlueShirtImg,
    keyConfig: OXFORD_SHIRT_KEY,
    filterPreset: { hue: 0, sat: 0.05, bright: 1.24, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'photo-men-mint-shirt',
    name: 'Mint Green Cotton Shirt',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: menBlueShirtImg,
    keyConfig: OXFORD_SHIRT_KEY,
    filterPreset: { hue: -52, sat: 0.85, bright: 1.05, contrast: 1.03 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'photo-men-lavender-shirt',
    name: 'Soft Lavender Shirt',
    category: ['studio', 'men'],
    kind: 'photo',
    photoSrc: menBlueShirtImg,
    keyConfig: OXFORD_SHIRT_KEY,
    filterPreset: { hue: 36, sat: 0.9, bright: 1.04, contrast: 1.03 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'photo-women-navy-blazer',
    name: 'Women Navy Blazer · Ivory',
    category: ['studio', 'women'],
    kind: 'photo',
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'photo-women-black-blazer',
    name: 'Women Black Blazer',
    category: ['studio', 'women'],
    kind: 'photo',
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    filterPreset: { hue: 0, sat: 0.05, bright: 0.88, contrast: 1.14 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'photo-women-burgundy-blazer',
    name: 'Women Maroon Blazer',
    category: ['studio', 'women'],
    kind: 'photo',
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    filterPreset: { hue: 120, sat: 1.15, bright: 1.18, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'photo-nehru-slate',
    name: 'Slate Nehru Jacket · Kurta',
    category: ['studio', 'traditional', 'men'],
    kind: 'photo',
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
  {
    id: 'photo-nehru-black',
    name: 'Jet Black Nehru · Cream',
    category: ['studio', 'traditional', 'men'],
    kind: 'photo',
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    filterPreset: { hue: 0, sat: 0.05, bright: 0.78, contrast: 1.2 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
  {
    id: 'photo-doctor-coat',
    name: 'Doctor Lab Coat + Scope',
    category: ['studio', 'uniform'],
    kind: 'photo',
    photoSrc: doctorCoatImg,
    keyConfig: DOCTOR_COAT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.08, collarY: 0.21 },
  },

  // ======================== 20 COLOR-CUSTOMIZABLE TAILORED GARMENTS ========================
  {
    id: 'svg-classic-suit',
    name: 'Custom Suit & Silk Tie',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'suit-tie',
    defaultColors: { primary: '#1e293b', secondary: '#ffffff', accent: '#991b1b' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-royal-blazer-open',
    name: 'Open-Collar Blazer',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'suit-open',
    defaultColors: { primary: '#1e3a5f', secondary: '#e0f2fe', accent: '#cbd5e1' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-double-breasted',
    name: 'Double-Breasted Suit',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'double-breasted',
    defaultColors: { primary: '#27272a', secondary: '#f8fafc', accent: '#1d4ed8' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-tuxedo',
    name: 'Black Tuxedo · Bowtie',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'tuxedo',
    defaultColors: { primary: '#0f172a', secondary: '#ffffff', accent: '#111827' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-formal-shirt',
    name: 'Custom Formal Shirt',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'dress-shirt',
    defaultColors: { primary: '#f8fafc', secondary: '#e2e8f0', accent: '#64748b' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-navy-shirt',
    name: 'Navy Dress Shirt',
    category: ['men'],
    kind: 'svg',
    svgTemplate: 'dress-shirt',
    defaultColors: { primary: '#1e3a8a', secondary: '#172554', accent: '#93c5fd' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-polo-shirt',
    name: 'Smart Polo Collar',
    category: ['men', 'kids'],
    kind: 'svg',
    svgTemplate: 'polo-shirt',
    defaultColors: { primary: '#0f766e', secondary: '#115e59', accent: '#f8fafc' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-bandhgala',
    name: 'Royal Bandhgala Suit',
    category: ['traditional', 'men'],
    kind: 'svg',
    svgTemplate: 'bandhgala',
    defaultColors: { primary: '#18181b', secondary: '#d97706', accent: '#9f1239' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-nehru-maroon',
    name: 'Maroon Nehru Jacket',
    category: ['traditional', 'men'],
    kind: 'svg',
    svgTemplate: 'nehru-jacket',
    defaultColors: { primary: '#7f1d1d', secondary: '#fef3c7', accent: '#d97706' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-cream-kurta',
    name: 'Classic Cotton Kurta',
    category: ['traditional', 'men'],
    kind: 'svg',
    svgTemplate: 'kurta',
    defaultColors: { primary: '#fef9c3', secondary: '#fde68a', accent: '#b45309' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-women-blazer',
    name: 'Women Tailored Blazer',
    category: ['women'],
    kind: 'svg',
    svgTemplate: 'women-blazer',
    defaultColors: { primary: '#334155', secondary: '#fdf2f8', accent: '#cbd5e1' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-women-formal-shirt',
    name: 'Women Crisp Blouse',
    category: ['women'],
    kind: 'svg',
    svgTemplate: 'women-blouse',
    defaultColors: { primary: '#f8fafc', secondary: '#e2e8f0', accent: '#475569' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-women-kurti',
    name: 'Embroidered Kurti',
    category: ['women', 'traditional'],
    kind: 'svg',
    svgTemplate: 'women-kurti',
    defaultColors: { primary: '#0e7490', secondary: '#fef08a', accent: '#164e63' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-saree-maroon',
    name: 'Silk Saree · Gold Zari',
    category: ['women', 'traditional'],
    kind: 'svg',
    svgTemplate: 'saree-silk',
    defaultColors: { primary: '#881337', secondary: '#f59e0b', accent: '#1e1b4b' },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.1, collarY: 0.24 },
    isColorEditable: true,
  },
  {
    id: 'svg-saree-royal',
    name: 'Kasavu / Cream Saree',
    category: ['women', 'traditional'],
    kind: 'svg',
    svgTemplate: 'saree-silk',
    defaultColors: { primary: '#fffbeb', secondary: '#d97706', accent: '#166534' },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.1, collarY: 0.24 },
    isColorEditable: true,
  },
  {
    id: 'svg-saree-peacock',
    name: 'Teal Saree · Pallu',
    category: ['women', 'traditional'],
    kind: 'svg',
    svgTemplate: 'saree-blouse',
    defaultColors: { primary: '#0f766e', secondary: '#eab308', accent: '#7c2d12' },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.1, collarY: 0.24 },
    isColorEditable: true,
  },
  {
    id: 'svg-doctor-scrubs',
    name: 'Medical Scrubs',
    category: ['uniform', 'women', 'men'],
    kind: 'svg',
    svgTemplate: 'scrubs',
    defaultColors: { primary: '#0284c7', secondary: '#0369a1', accent: '#334155' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-advocate-coat',
    name: 'Advocate Black Coat + Band',
    category: ['uniform', 'men', 'women'],
    kind: 'svg',
    svgTemplate: 'lawyer-coat',
    defaultColors: { primary: '#0f172a', secondary: '#ffffff', accent: '#334155' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-pilot-uniform',
    name: 'Officer / Pilot Shirt',
    category: ['uniform', 'men', 'women'],
    kind: 'svg',
    svgTemplate: 'pilot-shirt',
    defaultColors: { primary: '#f8fafc', secondary: '#0f172a', accent: '#eab308' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.22 },
    isColorEditable: true,
  },
  {
    id: 'svg-school-uniform',
    name: 'School Uniform + Tie',
    category: ['kids'],
    kind: 'svg',
    svgTemplate: 'school-uniform',
    defaultColors: { primary: '#f8fafc', secondary: '#1e3a8a', accent: '#b91c1c' },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.05, collarY: 0.22 },
    isColorEditable: true,
  },
];

function shadeHex(hex: string, pct: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const n = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) + Math.round(255 * pct)));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + Math.round(255 * pct)));
  const b = Math.min(255, Math.max(0, (n & 255) + Math.round(255 * pct)));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * Generates a high-resolution, richly shaded SVG markup for any parametric attire item.
 * Always features an open transparent neck hole so the portrait neck fits seamlessly behind it.
 */
export function buildAttireSvgMarkup(
  template: NonNullable<AttireItem['svgTemplate']>,
  primary: string,
  secondary: string,
  accent: string
): string {
  const pLight = shadeHex(primary, 0.12);
  const pDark = shadeHex(primary, -0.18);
  const pDeep = shadeHex(primary, -0.28);
  const sDark = shadeHex(secondary, -0.12);
  const aDark = shadeHex(accent, -0.18);
  const aLight = shadeHex(accent, 0.14);

  const defs = `
    <defs>
      <linearGradient id="gMain" x1="0" y1="0" x2="1" y2="0.2">
        <stop offset="0%" stop-color="${pDark}"/>
        <stop offset="22%" stop-color="${primary}"/>
        <stop offset="50%" stop-color="${pLight}"/>
        <stop offset="78%" stop-color="${primary}"/>
        <stop offset="100%" stop-color="${pDark}"/>
      </linearGradient>
      <linearGradient id="gLapel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pLight}"/>
        <stop offset="100%" stop-color="${pDeep}"/>
      </linearGradient>
      <linearGradient id="gShirt" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${secondary}"/>
        <stop offset="100%" stop-color="${sDark}"/>
      </linearGradient>
      <linearGradient id="gAccent" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${aLight}"/>
        <stop offset="50%" stop-color="${accent}"/>
        <stop offset="100%" stop-color="${aDark}"/>
      </linearGradient>
      <filter id="shd" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000000" flood-opacity="0.28"/>
      </filter>
    </defs>
  `;

  let body = '';

  if (
    template === 'suit-tie' ||
    template === 'suit-open' ||
    template === 'double-breasted' ||
    template === 'tuxedo' ||
    template === 'lawyer-coat'
  ) {
    const isOpen = template === 'suit-open';
    const isBow = template === 'tuxedo';
    const isLawyer = template === 'lawyer-coat';
    const isDB = template === 'double-breasted';
    const lapelFill = isBow ? pDeep : 'url(#gLapel)';

    body = `
      <!-- Outer Jacket Torso -->
      <path d="M 32 540 C 32 395, 58 242, 108 188 C 148 148, 224 128, 290 112 L 320 112 Q 400 228 480 112 L 510 112 C 576 128, 652 148, 692 188 C 742 242, 768 395, 768 540 Z" fill="url(#gMain)"/>
      <!-- Inner Shirt V -->
      <path d="M 294 114 Q 400 228 506 114 L 444 438 L 356 438 Z" fill="url(#gShirt)"/>
      <!-- Shirt Collar Flaps -->
      <path d="M 292 110 L 322 102 L 395 215 L 330 226 Z" fill="${secondary}" stroke="${sDark}" stroke-width="2" filter="url(#shd)"/>
      <path d="M 508 110 L 478 102 L 405 215 L 470 226 Z" fill="${secondary}" stroke="${sDark}" stroke-width="2" filter="url(#shd)"/>
      ${
        isLawyer
          ? `<!-- Advocate White Bands -->
             <path d="M 378 212 L 400 212 L 392 342 L 368 340 Z" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5"/>
             <path d="M 400 212 L 422 212 L 432 340 L 408 342 Z" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5"/>`
          : isBow
          ? `<!-- Silk Bow Tie -->
             <path d="M 398 212 L 348 190 C 338 202, 338 228, 348 238 L 398 220 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <path d="M 402 212 L 452 190 C 462 202, 462 228, 452 238 L 402 220 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <rect x="386" y="199" width="28" height="32" rx="6" fill="${aDark}"/>
             <circle cx="400" cy="278" r="5" fill="#1e293b"/>
             <circle cx="400" cy="336" r="5" fill="#1e293b"/>`
          : isOpen
          ? `<!-- Clean Open Placket -->
             <rect x="391" y="218" width="18" height="210" fill="${secondary}" stroke="${sDark}" stroke-width="1"/>
             <circle cx="400" cy="276" r="4.5" fill="#94a3b8"/>
             <circle cx="400" cy="338" r="4.5" fill="#94a3b8"/>`
          : `<!-- Knotted Silk Tie -->
             <path d="M 378 205 L 422 205 L 414 238 L 386 238 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <path d="M 387 238 L 413 238 L 434 452 L 400 470 L 366 452 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <line x1="388" y1="248" x2="412" y2="262" stroke="${aDark}" stroke-opacity="0.35" stroke-width="3"/>
             <line x1="383" y1="286" x2="418" y2="306" stroke="${aDark}" stroke-opacity="0.35" stroke-width="3"/>
             <line x1="378" y1="328" x2="422" y2="352" stroke="${aDark}" stroke-opacity="0.35" stroke-width="3"/>`
      }
      <!-- Structured Lapels -->
      <path d="M 294 112 C 254 146, 224 188, 222 220 L 254 242 L 228 264 C 266 346, 336 426, 386 472 L 400 540 L 298 540 C 268 418, 228 294, 240 164 Z" fill="${lapelFill}" stroke="${pDeep}" stroke-width="2" filter="url(#shd)"/>
      <path d="M 506 112 C 546 146, 576 188, 578 220 L 546 242 L 572 264 C 534 346, 464 426, 414 472 L 400 540 L 502 540 C 532 418, 572 294, 560 164 Z" fill="${lapelFill}" stroke="${pDeep}" stroke-width="2" filter="url(#shd)"/>
      <!-- Shoulder & Sleeve Seams -->
      <path d="M 118 192 C 134 275, 132 410, 128 540" fill="none" stroke="${pDeep}" stroke-opacity="0.55" stroke-width="3"/>
      <path d="M 682 192 C 666 275, 668 410, 672 540" fill="none" stroke="${pDeep}" stroke-opacity="0.55" stroke-width="3"/>
      <!-- Chest Pocket + Subtle Pocket Square -->
      ${
        !isLawyer
          ? `<rect x="528" y="346" width="96" height="10" rx="2" fill="${pDeep}"/>
             <path d="M 548 346 L 568 328 L 586 342 L 604 332 L 610 346 Z" fill="${isBow ? '#ffffff' : accent}" opacity="0.88"/>`
          : ''
      }
      ${
        isDB
          ? `<circle cx="348" cy="462" r="9" fill="#0f172a" stroke="#475569" stroke-width="2"/>
             <circle cx="452" cy="462" r="9" fill="#0f172a" stroke="#475569" stroke-width="2"/>
             <circle cx="348" cy="512" r="9" fill="#0f172a" stroke="#475569" stroke-width="2"/>
             <circle cx="452" cy="512" r="9" fill="#0f172a" stroke="#475569" stroke-width="2"/>`
          : `<circle cx="400" cy="492" r="8" fill="${pDeep}" stroke="${pLight}" stroke-opacity="0.4" stroke-width="1.5"/>`
      }
    `;
  } else if (template === 'dress-shirt' || template === 'school-uniform' || template === 'pilot-shirt') {
    const isSchool = template === 'school-uniform';
    const isPilot = template === 'pilot-shirt';
    body = `
      <path d="M 38 540 C 38 395, 68 242, 122 192 C 166 154, 240 132, 304 114 Q 400 226 496 114 C 560 132, 634 154, 678 192 C 732 242, 762 395, 762 540 Z" fill="url(#gMain)"/>
      <!-- Placket -->
      <rect x="384" y="210" width="32" height="330" fill="${pLight}" stroke="${pDark}" stroke-width="1.5"/>
      <!-- Collar -->
      <path d="M 296 112 L 328 100 L 398 214 L 316 238 Z" fill="${pLight}" stroke="${pDark}" stroke-width="2" filter="url(#shd)"/>
      <path d="M 504 112 L 472 100 L 402 214 L 484 238 Z" fill="${pLight}" stroke="${pDark}" stroke-width="2" filter="url(#shd)"/>
      <!-- Sleeves -->
      <path d="M 134 200 C 148 292, 142 420, 138 540" fill="none" stroke="${pDark}" stroke-opacity="0.5" stroke-width="2.5"/>
      <path d="M 666 200 C 652 292, 658 420, 662 540" fill="none" stroke="${pDark}" stroke-opacity="0.5" stroke-width="2.5"/>
      <!-- Chest Pocket -->
      <path d="M 512 318 L 620 318 L 614 422 L 566 436 L 518 422 Z" fill="none" stroke="${pDark}" stroke-opacity="0.45" stroke-width="2"/>
      ${
        isSchool
          ? `<path d="M 380 202 L 420 202 L 412 232 L 388 232 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <path d="M 389 232 L 411 232 L 428 430 L 400 448 L 372 430 Z" fill="url(#gAccent)" filter="url(#shd)"/>
             <line x1="386" y1="268" x2="416" y2="288" stroke="${secondary}" stroke-width="5"/>
             <line x1="380" y1="322" x2="422" y2="346" stroke="${secondary}" stroke-width="5"/>
             <line x1="376" y1="378" x2="425" y2="404" stroke="${secondary}" stroke-width="5"/>`
          : isPilot
          ? `<!-- Shoulder Epaulettes -->
             <rect x="132" y="156" width="124" height="32" rx="6" transform="rotate(-14 194 172)" fill="${secondary}" filter="url(#shd)"/>
             <line x1="154" y1="158" x2="162" y2="188" stroke="${accent}" stroke-width="5"/>
             <line x1="168" y1="154" x2="176" y2="184" stroke="${accent}" stroke-width="5"/>
             <line x1="182" y1="150" x2="190" y2="180" stroke="${accent}" stroke-width="5"/>
             <rect x="544" y="156" width="124" height="32" rx="6" transform="rotate(14 606 172)" fill="${secondary}" filter="url(#shd)"/>
             <line x1="618" y1="150" x2="610" y2="180" stroke="${accent}" stroke-width="5"/>
             <line x1="632" y1="154" x2="624" y2="184" stroke="${accent}" stroke-width="5"/>
             <line x1="646" y1="158" x2="638" y2="188" stroke="${accent}" stroke-width="5"/>
             <path d="M 380 202 L 420 202 L 412 232 L 388 232 Z" fill="${secondary}"/>
             <path d="M 389 232 L 411 232 L 430 436 L 400 452 L 370 436 Z" fill="${secondary}"/>`
          : `<circle cx="400" cy="248" r="5" fill="${accent}"/>
             <circle cx="400" cy="316" r="5" fill="${accent}"/>
             <circle cx="400" cy="386" r="5" fill="${accent}"/>
             <circle cx="400" cy="456" r="5" fill="${accent}"/>`
      }
    `;
  } else if (template === 'polo-shirt' || template === 'scrubs') {
    const isScrubs = template === 'scrubs';
    body = `
      <path d="M 48 540 C 48 395, 76 244, 130 198 C 174 162, 244 138, 304 120 Q 400 228 496 120 C 556 138, 626 162, 670 198 C 724 244, 752 395, 752 540 Z" fill="url(#gMain)"/>
      ${
        isScrubs
          ? `<path d="M 304 120 L 400 272 L 496 120 L 512 130 L 400 302 L 288 130 Z" fill="${secondary}"/>
             <path d="M 526 322 L 622 322 L 616 426 L 520 426 Z" fill="none" stroke="${secondary}" stroke-width="3"/>`
          : `<path d="M 294 118 L 328 106 L 398 206 L 320 228 Z" fill="${secondary}" filter="url(#shd)"/>
             <path d="M 506 118 L 472 106 L 402 206 L 480 228 Z" fill="${secondary}" filter="url(#shd)"/>
             <rect x="384" y="204" width="32" height="120" rx="4" fill="${secondary}"/>
             <circle cx="400" cy="242" r="5" fill="${accent}"/>
             <circle cx="400" cy="288" r="5" fill="${accent}"/>`
      }
      <path d="M 142 204 C 154 295, 148 420, 144 540" fill="none" stroke="${pDark}" stroke-opacity="0.4" stroke-width="2.5"/>
      <path d="M 658 204 C 646 295, 652 420, 656 540" fill="none" stroke="${pDark}" stroke-opacity="0.4" stroke-width="2.5"/>
    `;
  } else if (template === 'bandhgala' || template === 'nehru-jacket' || template === 'kurta') {
    const isNehru = template === 'nehru-jacket';
    const isKurta = template === 'kurta';
    body = `
      ${
        isNehru
          ? `<!-- Inner Kurta Sleeves -->
             <path d="M 38 540 C 38 395, 68 242, 122 192 C 166 156, 224 136, 286 122 L 514 122 C 576 136, 634 156, 678 192 C 732 242, 762 395, 762 540 Z" fill="url(#gShirt)"/>
             <!-- Nehru Waistcoat -->
             <path d="M 176 146 L 288 122 Q 400 206 512 122 L 624 146 C 594 265, 586 390, 584 540 L 216 540 C 214 390, 206 265, 176 146 Z" fill="url(#gMain)" filter="url(#shd)"/>`
          : `<path d="M 38 540 C 38 395, 68 242, 122 192 C 166 156, 236 134, 298 118 Q 400 204 502 118 C 564 134, 634 156, 678 192 C 732 242, 762 395, 762 540 Z" fill="url(#gMain)"/>`
      }
      <!-- Mandarin Collar -->
      <path d="M 294 124 L 318 104 Q 400 184 482 104 L 506 124 Q 400 220 294 124 Z" fill="${pLight}" stroke="${pDeep}" stroke-width="2" filter="url(#shd)"/>
      <!-- Placket -->
      <line x1="400" y1="188" x2="400" y2="${isKurta ? 372 : 540}" stroke="${pDeep}" stroke-width="3"/>
      ${
        isKurta
          ? `<rect x="382" y="188" width="36" height="176" rx="4" fill="${secondary}" fill-opacity="0.55" stroke="${accent}" stroke-opacity="0.45" stroke-width="2"/>`
          : ''
      }
      <!-- Buttons -->
      <circle cx="400" cy="232" r="7" fill="${isKurta ? accent : secondary}" stroke="${pDeep}" stroke-width="1.5"/>
      <circle cx="400" cy="296" r="7" fill="${isKurta ? accent : secondary}" stroke="${pDeep}" stroke-width="1.5"/>
      <circle cx="400" cy="356" r="7" fill="${isKurta ? accent : secondary}" stroke="${pDeep}" stroke-width="1.5"/>
      ${
        !isKurta
          ? `<circle cx="400" cy="422" r="7" fill="${secondary}" stroke="${pDeep}" stroke-width="1.5"/>
             <circle cx="400" cy="488" r="7" fill="${secondary}" stroke="${pDeep}" stroke-width="1.5"/>
             <rect x="492" y="308" width="84" height="9" rx="2" fill="${pDeep}"/>
             <path d="M 510 308 L 528 290 L 548 304 L 560 296 L 566 308 Z" fill="${accent}" opacity="0.9"/>`
          : ''
      }
    `;
  } else if (template === 'women-blazer' || template === 'women-blouse' || template === 'women-kurti') {
    const isBlazer = template === 'women-blazer';
    const isKurti = template === 'women-kurti';
    body = `
      <path d="M 64 540 C 66 398, 92 252, 140 202 C 178 164, 248 140, 306 122 Q 400 264 494 122 C 552 140, 622 164, 660 202 C 708 252, 734 398, 736 540 Z" fill="url(#gMain)"/>
      ${
        isBlazer
          ? `<path d="M 304 122 Q 400 282 496 122 L 432 456 L 368 456 Z" fill="url(#gShirt)"/>
             <path d="M 306 122 C 270 162, 248 202, 250 228 L 280 246 L 260 266 C 296 346, 354 432, 392 486 L 398 540 L 320 540 C 292 418, 258 300, 270 176 Z" fill="url(#gLapel)" stroke="${pDeep}" stroke-width="2" filter="url(#shd)"/>
             <path d="M 494 122 C 530 162, 552 202, 550 228 L 520 246 L 540 266 C 504 346, 446 432, 408 486 L 402 540 L 480 540 C 508 418, 542 300, 530 176 Z" fill="url(#gLapel)" stroke="${pDeep}" stroke-width="2" filter="url(#shd)"/>
             <circle cx="400" cy="496" r="7.5" fill="${accent}"/>`
          : isKurti
          ? `<!-- Decorative Kurti Neck Border -->
             <path d="M 294 122 Q 400 286 506 122" fill="none" stroke="${secondary}" stroke-width="16" stroke-linecap="round"/>
             <path d="M 294 122 Q 400 286 506 122" fill="none" stroke="${accent}" stroke-width="4" stroke-dasharray="10 8"/>
             <rect x="380" y="256" width="40" height="178" rx="6" fill="${secondary}" fill-opacity="0.22" stroke="${secondary}" stroke-width="3"/>
             <circle cx="400" cy="296" r="5" fill="${secondary}"/>
             <circle cx="400" cy="342" r="5" fill="${secondary}"/>
             <circle cx="400" cy="388" r="5" fill="${secondary}"/>`
          : `<path d="M 304 120 L 336 112 L 400 218 L 328 242 Z" fill="${pLight}" stroke="${pDark}" stroke-width="2"/>
             <path d="M 496 120 L 464 112 L 400 218 L 472 242 Z" fill="${pLight}" stroke="${pDark}" stroke-width="2"/>
             <rect x="386" y="218" width="28" height="322" fill="${pLight}" stroke="${pDark}" stroke-width="1.2"/>
             <circle cx="400" cy="272" r="4.5" fill="${accent}"/>
             <circle cx="400" cy="338" r="4.5" fill="${accent}"/>
             <circle cx="400" cy="404" r="4.5" fill="${accent}"/>`
      }
      <path d="M 152 210 C 166 296, 160 422, 156 540" fill="none" stroke="${pDeep}" stroke-opacity="0.4" stroke-width="2.5"/>
      <path d="M 648 210 C 634 296, 640 422, 644 540" fill="none" stroke="${pDeep}" stroke-opacity="0.4" stroke-width="2.5"/>
    `;
  } else {
    // Saree with draped zari pallu across left shoulder
    body = `
      <!-- Blouse -->
      <path d="M 78 540 C 80 400, 104 256, 154 206 C 194 166, 256 144, 314 126 Q 400 288 486 126 C 544 144, 606 166, 646 206 C 696 256, 720 400, 722 540 Z" fill="url(#gAccent)"/>
      <!-- Draped Saree Pallu Across Shoulder -->
      <path d="M 134 220 C 180 156, 240 138, 306 126 L 690 540 L 146 540 C 110 420, 106 286, 134 220 Z" fill="url(#gMain)" filter="url(#shd)"/>
      <!-- Pleat Lines -->
      <path d="M 192 162 L 494 540" stroke="${pDeep}" stroke-opacity="0.35" stroke-width="4"/>
      <path d="M 228 148 L 548 540" stroke="${pDeep}" stroke-opacity="0.35" stroke-width="4"/>
      <path d="M 264 138 L 602 540" stroke="${pDeep}" stroke-opacity="0.35" stroke-width="4"/>
      <!-- Rich Gold Zari Border -->
      <path d="M 294 124 L 680 540 L 636 540 L 266 134 Z" fill="${secondary}" opacity="0.95"/>
      <path d="M 290 126 L 670 540" stroke="${shadeHex(secondary, -0.25)}" stroke-width="3" stroke-dasharray="6 4"/>
      <path d="M 272 134 L 642 540" stroke="${shadeHex(secondary, -0.25)}" stroke-width="3" stroke-dasharray="6 4"/>
      <!-- Left Sleeve Gold Border -->
      <path d="M 596 176 L 664 218" stroke="${secondary}" stroke-width="10"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 540" width="800" height="540">${defs}${body}</svg>`;
}

/**
 * Convert SVG markup into a crisp high-res HTMLImageElement for instant canvas drawing.
 */
export function svgMarkupToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

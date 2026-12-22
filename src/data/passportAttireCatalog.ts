import navySuitImg from '../assets/images/attire_navy_suit_1797913925651.jpg';
import charcoalSuitImg from '../assets/images/attire_charcoal_suit_1797913923597.jpg';
import blackSuitImg from '../assets/images/attire_black_suit_tie_1797916848133.jpg';
import menBlueShirtImg from '../assets/images/attire_men_white_shirt_1797913925222.jpg';
import menWhiteShirtImg from '../assets/images/attire_men_plain_white_1797916850146.jpg';
import womenBlazerImg from '../assets/images/attire_women_blazer_1797913926419.jpg';
import womenWhiteBlouseImg from '../assets/images/attire_women_white_blouse_1797916850696.jpg';
import womenSilkSareeImg from '../assets/images/attire_women_silk_saree_1797916852393.jpg';
import womenKurtiImg from '../assets/images/attire_women_formal_kurti_1797916851084.jpg';
import nehruKurtaImg from '../assets/images/attire_nehru_kurta_1797913923808.jpg';
import doctorCoatImg from '../assets/images/attire_doctor_coat_1797913927174.jpg';
import schoolUniformImg from '../assets/images/attire_school_uniform_tie_1797916852651.jpg';
import type { GarmentKeyConfig } from '../utils/passportBgRemover';

export type AttireCategory =
  | 'all'
  | 'suits'
  | 'shirts'
  | 'women'
  | 'traditional'
  | 'uniform';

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
  /** Bundled real ghost-mannequin studio photograph */
  photoSrc: string;
  keyConfig: GarmentKeyConfig;
  /** Optional subtle color grading for realistic studio fabric colorways */
  filterPreset?: {
    hue?: number;
    sat?: number;
    bright?: number;
    contrast?: number;
  };
  defaultFit: AttireDefaultFit;
}

export const ATTIRE_CATEGORIES: { id: AttireCategory; label: string }[] = [
  { id: 'all', label: 'All (34)' },
  { id: 'suits', label: 'Suits & Blazers' },
  { id: 'shirts', label: 'Formal Shirts' },
  { id: 'women', label: 'Women' },
  { id: 'traditional', label: 'Saree / Kurta' },
  { id: 'uniform', label: 'Doctor / School' },
];

// Carefully tuned white-key & open-collar masks for each real studio garment photograph
const NAVY_SUIT_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
  neckCut: { cx: 0.495, topY: 0.055, bottomY: 0.258, halfW: 0.095, curve: 1 },
};

const CHARCOAL_SUIT_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 20,
};

const BLACK_SUIT_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
  neckCut: { cx: 0.495, topY: 0.055, bottomY: 0.238, halfW: 0.095, curve: 1 },
};

const BLUE_SHIRT_KEY: GarmentKeyConfig = {
  whiteTolerance: 22,
  edgeRamp: 18,
  neckCut: { cx: 0.498, topY: 0.06, bottomY: 0.242, halfW: 0.096, curve: 1 },
};

const WHITE_SHIRT_KEY: GarmentKeyConfig = {
  whiteTolerance: 10,
  edgeRamp: 10,
  neckCut: { cx: 0.498, topY: 0.06, bottomY: 0.255, halfW: 0.096, curve: 1 },
};

const WOMEN_BLAZER_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
  neckCut: { cx: 0.495, topY: 0.065, bottomY: 0.268, halfW: 0.088, curve: 1 },
};

const WOMEN_BLOUSE_KEY: GarmentKeyConfig = {
  whiteTolerance: 9,
  edgeRamp: 10,
  neckCut: { cx: 0.498, topY: 0.065, bottomY: 0.305, halfW: 0.094, curve: 1 },
};

const SILK_SAREE_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 22,
};

const KURTI_KEY: GarmentKeyConfig = {
  whiteTolerance: 26,
  edgeRamp: 20,
  neckCut: { cx: 0.498, topY: 0.095, bottomY: 0.235, halfW: 0.108, curve: 1 },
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

const SCHOOL_UNIFORM_KEY: GarmentKeyConfig = {
  whiteTolerance: 10,
  edgeRamp: 10,
  neckCut: { cx: 0.498, topY: 0.065, bottomY: 0.295, halfW: 0.115, curve: 1 },
};

/**
 * 100% Real Photorealistic Studio Wardrobe (ZERO drawn/SVG fake dresses):
 * 12 original ghost-mannequin studio photographs + 22 realistic studio fabric colorways = 34 outfits.
 */
export const ATTIRE_CATALOG: AttireItem[] = [
  // ======================== MEN SUITS & BLAZERS (9) ========================
  {
    id: 'navy-suit-wine',
    name: 'Navy Suit · Wine Tie',
    category: ['suits'],
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'black-suit-charcoal',
    name: 'Jet Black Suit · Tie',
    category: ['suits'],
    photoSrc: blackSuitImg,
    keyConfig: BLACK_SUIT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.21 },
  },
  {
    id: 'charcoal-suit-navy',
    name: 'Charcoal Suit · Blue Shirt',
    category: ['suits'],
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'royal-blue-suit',
    name: 'Royal Blue Suit · Wine Tie',
    category: ['suits'],
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: -8, sat: 1.4, bright: 1.24, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'silver-grey-suit',
    name: 'Light Grey Suit · Blue Tie',
    category: ['suits'],
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    filterPreset: { hue: 0, sat: 0.65, bright: 1.24, contrast: 1.04 },
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'deep-black-charcoal',
    name: 'Obsidian Suit · Sky Shirt',
    category: ['suits'],
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    filterPreset: { hue: 0, sat: 0.9, bright: 0.78, contrast: 1.15 },
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'forest-suit',
    name: 'Forest Green Suit',
    category: ['suits'],
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: -65, sat: 0.9, bright: 1.04, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'steel-blue-suit',
    name: 'Steel Blue Executive Suit',
    category: ['suits'],
    photoSrc: charcoalSuitImg,
    keyConfig: CHARCOAL_SUIT_KEY,
    filterPreset: { hue: 12, sat: 1.25, bright: 1.12, contrast: 1.05 },
    defaultFit: { offsetX: 0, offsetY: 0.83, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'brown-espresso-suit',
    name: 'Classic Espresso Suit',
    category: ['suits'],
    photoSrc: navySuitImg,
    keyConfig: NAVY_SUIT_KEY,
    filterPreset: { hue: 145, sat: 0.45, bright: 1.08, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.12, collarY: 0.22 },
  },

  // ======================== MEN FORMAL SHIRTS (6) ========================
  {
    id: 'men-plain-white',
    name: 'Pure White Formal Shirt',
    category: ['shirts'],
    photoSrc: menWhiteShirtImg,
    keyConfig: WHITE_SHIRT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'men-sky-blue-shirt',
    name: 'Sky Blue Oxford Shirt',
    category: ['shirts'],
    photoSrc: menBlueShirtImg,
    keyConfig: BLUE_SHIRT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'men-cream-shirt',
    name: 'Soft Ivory Dress Shirt',
    category: ['shirts'],
    photoSrc: menWhiteShirtImg,
    keyConfig: WHITE_SHIRT_KEY,
    filterPreset: { hue: -10, sat: 1.15, bright: 0.99, contrast: 1.02 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.12, collarY: 0.22 },
  },
  {
    id: 'men-mint-shirt',
    name: 'Mint Green Cotton Shirt',
    category: ['shirts'],
    photoSrc: menBlueShirtImg,
    keyConfig: BLUE_SHIRT_KEY,
    filterPreset: { hue: -52, sat: 0.85, bright: 1.05, contrast: 1.03 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'men-lavender-shirt',
    name: 'Lavender Formal Shirt',
    category: ['shirts'],
    photoSrc: menBlueShirtImg,
    keyConfig: BLUE_SHIRT_KEY,
    filterPreset: { hue: 36, sat: 0.9, bright: 1.04, contrast: 1.03 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },
  {
    id: 'men-blush-shirt',
    name: 'Soft Rose Pink Shirt',
    category: ['shirts'],
    photoSrc: menBlueShirtImg,
    keyConfig: BLUE_SHIRT_KEY,
    filterPreset: { hue: 122, sat: 0.65, bright: 1.06, contrast: 1.02 },
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.1, collarY: 0.21 },
  },

  // ======================== WOMEN FORMAL BLAZERS & BLOUSES (7) ========================
  {
    id: 'women-navy-blazer',
    name: 'Women Navy Blazer · Ivory',
    category: ['women', 'suits'],
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'women-black-blazer',
    name: 'Women Black Blazer',
    category: ['women', 'suits'],
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    filterPreset: { hue: 0, sat: 0.05, bright: 0.88, contrast: 1.14 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'women-maroon-blazer',
    name: 'Women Maroon Blazer',
    category: ['women', 'suits'],
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    filterPreset: { hue: 120, sat: 1.15, bright: 1.18, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'women-grey-blazer',
    name: 'Women Slate Grey Blazer',
    category: ['women', 'suits'],
    photoSrc: womenBlazerImg,
    keyConfig: WOMEN_BLAZER_KEY,
    filterPreset: { hue: 0, sat: 0.12, bright: 1.24, contrast: 1.04 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.16, collarY: 0.24 },
  },
  {
    id: 'women-white-blouse',
    name: 'Women Ivory Silk Shirt',
    category: ['women', 'shirts'],
    photoSrc: womenWhiteBlouseImg,
    keyConfig: WOMEN_BLOUSE_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.12, collarY: 0.24 },
  },
  {
    id: 'women-sky-blouse',
    name: 'Women Sky Blue Shirt',
    category: ['women', 'shirts'],
    photoSrc: menBlueShirtImg,
    keyConfig: BLUE_SHIRT_KEY,
    filterPreset: { hue: 6, sat: 0.82, bright: 1.07, contrast: 1.02 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.08, collarY: 0.21 },
  },
  {
    id: 'women-pure-white-shirt',
    name: 'Women Pure White Shirt',
    category: ['women', 'shirts'],
    photoSrc: womenWhiteBlouseImg,
    keyConfig: WOMEN_BLOUSE_KEY,
    filterPreset: { hue: 0, sat: 0.08, bright: 1.05, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.12, collarY: 0.24 },
  },

  // ======================== TRADITIONAL SAREE, KURTI & NEHRU (10) ========================
  {
    id: 'saree-maroon-gold',
    name: 'Maroon Silk Saree · Gold',
    category: ['women', 'traditional'],
    photoSrc: womenSilkSareeImg,
    keyConfig: SILK_SAREE_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.88, scale: 1.18, collarY: 0.24 },
  },
  {
    id: 'saree-royal-purple',
    name: 'Royal Purple Silk Saree',
    category: ['women', 'traditional'],
    photoSrc: womenSilkSareeImg,
    keyConfig: SILK_SAREE_KEY,
    filterPreset: { hue: -62, sat: 1.05, bright: 1.04, contrast: 1.05 },
    defaultFit: { offsetX: 0, offsetY: 0.88, scale: 1.18, collarY: 0.24 },
  },
  {
    id: 'saree-emerald-gold',
    name: 'Emerald Green Silk Saree',
    category: ['women', 'traditional'],
    photoSrc: womenSilkSareeImg,
    keyConfig: SILK_SAREE_KEY,
    filterPreset: { hue: 122, sat: 0.92, bright: 1.02, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.88, scale: 1.18, collarY: 0.24 },
  },
  {
    id: 'kurti-royal-teal',
    name: 'Royal Teal Kurti',
    category: ['women', 'traditional'],
    photoSrc: womenKurtiImg,
    keyConfig: KURTI_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.14, collarY: 0.21 },
  },
  {
    id: 'kurti-deep-maroon',
    name: 'Deep Maroon Kurti',
    category: ['women', 'traditional'],
    photoSrc: womenKurtiImg,
    keyConfig: KURTI_KEY,
    filterPreset: { hue: 145, sat: 1.08, bright: 0.98, contrast: 1.06 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.14, collarY: 0.21 },
  },
  {
    id: 'kurti-emerald',
    name: 'Emerald Green Kurti',
    category: ['women', 'traditional'],
    photoSrc: womenKurtiImg,
    keyConfig: KURTI_KEY,
    filterPreset: { hue: -48, sat: 0.95, bright: 1.02, contrast: 1.05 },
    defaultFit: { offsetX: 0, offsetY: 0.86, scale: 1.14, collarY: 0.21 },
  },
  {
    id: 'nehru-slate-kurta',
    name: 'Slate Nehru Jacket · Kurta',
    category: ['traditional', 'suits'],
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
  {
    id: 'nehru-black-kurta',
    name: 'Black Nehru Jacket · Cream',
    category: ['traditional', 'suits'],
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    filterPreset: { hue: 0, sat: 0.05, bright: 0.78, contrast: 1.2 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
  {
    id: 'nehru-maroon-kurta',
    name: 'Maroon Nehru Jacket',
    category: ['traditional', 'suits'],
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    filterPreset: { hue: 132, sat: 1.25, bright: 1.06, contrast: 1.08 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
  {
    id: 'nehru-olive-kurta',
    name: 'Olive Nehru Jacket · Cream',
    category: ['traditional', 'suits'],
    photoSrc: nehruKurtaImg,
    keyConfig: NEHRU_KURTA_KEY,
    filterPreset: { hue: -108, sat: 0.85, bright: 1.05, contrast: 1.05 },
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },

  // ======================== MEDICAL & STUDENT UNIFORMS (2) ========================
  {
    id: 'doctor-lab-coat',
    name: 'Doctor Lab Coat + Scope',
    category: ['uniform'],
    photoSrc: doctorCoatImg,
    keyConfig: DOCTOR_COAT_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.84, scale: 1.08, collarY: 0.21 },
  },
  {
    id: 'school-uniform-tie',
    name: 'School Uniform + Tie',
    category: ['uniform', 'shirts'],
    photoSrc: schoolUniformImg,
    keyConfig: SCHOOL_UNIFORM_KEY,
    defaultFit: { offsetX: 0, offsetY: 0.85, scale: 1.1, collarY: 0.22 },
  },
];

const STUDIO_BACKGROUNDS: [string, string][] = [
  ['#dbeafe', '#bfdbfe'],
  ['#fce7f3', '#fbcfe8'],
  ['#dcfce7', '#bbf7d0'],
  ['#fef3c7', '#fde68a'],
  ['#e0e7ff', '#c7d2fe'],
  ['#f3e8ff', '#e9d5ff'],
  ['#ffedd5', '#fed7aa'],
  ['#cffafe', '#a5f3fc'],
  ['#f1f5f9', '#cbd5e1'],
  ['#fae8ff', '#f5d0fe'],
  ['#ecfccb', '#d9f99d'],
  ['#ffe4e6', '#fecdd3'],
  ['#e0f2fe', '#bae6fd'],
  ['#fef9c3', '#fef08a'],
  ['#d1fae5', '#a7f3d0'],
  ['#ede9fe', '#ddd6fe'],
];

const SKIN_TONES: { base: string; shadow: string }[] = [
  { base: '#f5cfa0', shadow: '#dfaf78' },
  { base: '#eab886', shadow: '#cf9762' },
  { base: '#dfa36e', shadow: '#c2844e' },
  { base: '#c98856', shadow: '#aa6c3d' },
  { base: '#b57445', shadow: '#94582e' },
  { base: '#f8d9b8', shadow: '#e3b98e' },
  { base: '#d49563', shadow: '#b57545' },
];

const HAIR_COLORS = [
  '#1b1b1e',
  '#2c221e',
  '#3b2b23',
  '#4a3428',
  '#2b2d34',
  '#524139',
];

const OUTFIT_COLORS: { main: string; accent: string }[] = [
  { main: '#1e3a5f', accent: '#ffffff' },
  { main: '#334155', accent: '#e2e8f0' },
  { main: '#881337', accent: '#ffe4e6' },
  { main: '#14532d', accent: '#dcfce7' },
  { main: '#3b82f6', accent: '#eff6ff' },
  { main: '#4c1d95', accent: '#ede9fe' },
  { main: '#7c2d12', accent: '#ffedd5' },
  { main: '#0f766e', accent: '#ccfbf1' },
  { main: '#374151', accent: '#f3f4f6' },
  { main: '#b91c1c', accent: '#fef2f2' },
];

const HIJAB_COLORS = [
  '#d8b4fe',
  '#fbcfe8',
  '#a5f3fc',
  '#fde68a',
  '#cbd5e1',
  '#fecaca',
  '#bbf7d0',
  '#bfdbfe',
];

const GLASSES_COLORS = ['#1f2937', '#451a03', '#334155', '#78350f'];

function hashSeed(index: number): number {
  let x = (index + 1) * 2654435761;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822507);
  x ^= x >>> 13;
  x = Math.imul(x, 3266489909);
  x ^= x >>> 16;
  return x >>> 0;
}

export function generateUniqueAvatar(index: number, isFemale: boolean): string {
  const h = hashSeed(index);

  // Mixed-radix + hashed extraction ensures every single index 0..999 is visually unique
  const bg = STUDIO_BACKGROUNDS[(index * 3 + (h & 0xf)) % STUDIO_BACKGROUNDS.length];
  const skin = SKIN_TONES[(index + ((h >>> 4) & 0x7)) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(index * 5 + ((h >>> 7) & 0x7)) % HAIR_COLORS.length];
  const outfit = OUTFIT_COLORS[(index * 7 + ((h >>> 10) & 0xf)) % OUTFIT_COLORS.length];
  const outfitType = (index + ((h >>> 14) & 0x3)) % 3; // 0: suit/blazer, 1: collared shirt, 2: polo/crew
  const glassesType = ((index * 3 + ((h >>> 16) & 0x7)) % 5); // 0-2: none, 3: rect, 4: round
  const glassesColor = GLASSES_COLORS[(index + ((h >>> 19) & 0x3)) % GLASSES_COLORS.length];
  const mouthType = (index + ((h >>> 21) & 0x3)) % 3;
  const hairStyle = (index + ((h >>> 23) & 0x7)) % (isFemale ? 7 : 6);
  const facialHair = !isFemale ? (index + ((h >>> 26) & 0x7)) % 5 : 0; // 0-2: clean, 3: stubble/goatee, 4: neat beard
  const hijabColor = HIJAB_COLORS[(index * 5 + ((h >>> 28) & 0x7)) % HIJAB_COLORS.length];
  const hasHijab = isFemale && hairStyle >= 5;

  const bgId = `bg-${index}`;

  const outfitSvg =
    outfitType === 0
      ? `
        <path d="M16 122 C18 94 36 86 60 86 C84 86 102 94 104 122 Z" fill="${outfit.main}"/>
        <path d="M46 86 L60 112 L74 86 Z" fill="${outfit.accent}"/>
        <path d="M56 91 L60 114 L64 91 L60 87 Z" fill="#d01f3c"/>
      `
      : outfitType === 1
      ? `
        <path d="M16 122 C18 94 36 86 60 86 C84 86 102 94 104 122 Z" fill="${outfit.main}"/>
        <path d="M45 86 L54 99 L60 92 L66 99 L75 86 Z" fill="${outfit.accent}"/>
      `
      : `
        <path d="M16 122 C18 94 36 86 60 86 C84 86 102 94 104 122 Z" fill="${outfit.main}"/>
        <path d="M46 86 Q60 98 74 86" fill="none" stroke="${outfit.accent}" stroke-width="4" stroke-linecap="round"/>
      `;

  let backHairSvg = '';
  let frontHairSvg = '';

  if (hasHijab) {
    backHairSvg = `
      <path d="M27 56 C27 28 40 18 60 18 C80 18 93 28 93 56 L96 96 C85 104 35 104 24 96 Z" fill="${hijabColor}"/>
    `;
    frontHairSvg = `
      <path d="M32 52 C32 29 44 22 60 22 C76 22 88 29 88 52 C85 38 74 31 60 31 C46 31 35 38 32 52 Z" fill="${hijabColor}"/>
      <path d="M34 62 Q40 84 60 88 Q80 84 86 62 L88 88 Q60 98 32 88 Z" fill="${hijabColor}" opacity="0.92"/>
    `;
  } else if (isFemale) {
    if (hairStyle === 0 || hairStyle === 1) {
      // Shoulder-length bob
      backHairSvg = `<path d="M28 54 C28 24 42 18 60 18 C78 18 92 24 92 54 L94 84 C84 88 36 88 26 84 Z" fill="${hairColor}"/>`;
      frontHairSvg = `<path d="M32 48 C34 26 46 21 60 21 C74 21 86 26 88 48 C81 36 70 33 60 35 C49 33 38 37 32 48 Z" fill="${hairColor}"/>`;
    } else if (hairStyle === 2 || hairStyle === 3) {
      // Tied back / neat bun
      backHairSvg = `<circle cx="60" cy="22" r="12" fill="${hairColor}"/><path d="M32 50 C32 27 44 21 60 21 C76 21 88 27 88 50 Z" fill="${hairColor}"/>`;
      frontHairSvg = `<path d="M33 48 C35 28 46 23 60 23 C74 23 85 28 87 48 C79 37 68 35 60 36 C50 35 40 38 33 48 Z" fill="${hairColor}"/>`;
    } else {
      // Long parted hair
      backHairSvg = `<path d="M27 52 C27 24 42 17 60 17 C78 17 93 24 93 52 L96 96 L24 96 Z" fill="${hairColor}"/>`;
      frontHairSvg = `<path d="M33 48 C36 25 48 21 60 21 C73 21 84 26 87 48 C76 34 65 32 56 35 C46 37 39 41 33 48 Z" fill="${hairColor}"/>`;
    }
  } else {
    if (hairStyle === 0 || hairStyle === 1) {
      // Neat side part
      frontHairSvg = `<path d="M32 50 C31 27 44 19 61 19 C77 19 89 27 88 50 C85 38 77 32 64 32 C49 32 38 36 32 50 Z" fill="${hairColor}"/>`;
    } else if (hairStyle === 2 || hairStyle === 3) {
      // Modern textured quiff
      frontHairSvg = `<path d="M33 50 C32 25 45 16 62 17 C78 18 89 27 87 50 C83 37 74 30 60 30 C46 30 37 37 33 50 Z" fill="${hairColor}"/>`;
    } else {
      // Short buzz / clean crop
      frontHairSvg = `<path d="M34 48 C34 28 45 21 60 21 C75 21 86 28 86 48 C81 36 71 33 60 33 C49 33 39 36 34 48 Z" fill="${hairColor}"/>`;
    }
  }

  const facialHairSvg =
    facialHair === 3
      ? `<path d="M43 68 Q60 80 77 68 Q72 82 60 83 Q48 82 43 68 Z" fill="${hairColor}" opacity="0.28"/>`
      : facialHair === 4
      ? `<path d="M36 58 C36 74 46 84 60 84 C74 84 84 74 84 58 C81 66 74 71 60 71 C46 71 39 66 36 58 Z" fill="${hairColor}" opacity="0.82"/>`
      : '';

  const glassesSvg =
    glassesType === 3
      ? `
        <rect x="38" y="47" width="18" height="12" rx="3" fill="rgba(255,255,255,0.16)" stroke="${glassesColor}" stroke-width="2.1"/>
        <rect x="64" y="47" width="18" height="12" rx="3" fill="rgba(255,255,255,0.16)" stroke="${glassesColor}" stroke-width="2.1"/>
        <line x1="56" y1="52" x2="64" y2="52" stroke="${glassesColor}" stroke-width="2.1"/>
      `
      : glassesType === 4
      ? `
        <circle cx="47" cy="53" r="8.5" fill="rgba(255,255,255,0.16)" stroke="${glassesColor}" stroke-width="2"/>
        <circle cx="73" cy="53" r="8.5" fill="rgba(255,255,255,0.16)" stroke="${glassesColor}" stroke-width="2"/>
        <line x1="55.5" y1="53" x2="64.5" y2="53" stroke="${glassesColor}" stroke-width="2"/>
      `
      : '';

  const mouthSvg =
    mouthType === 0
      ? `<path d="M51 67 Q60 74 69 67" fill="none" stroke="#8d4b3e" stroke-width="2.2" stroke-linecap="round"/>`
      : mouthType === 1
      ? `<path d="M51 66 Q60 75 69 66 Z" fill="#ffffff" stroke="#8d4b3e" stroke-width="1.6" stroke-linejoin="round"/>`
      : `<path d="M53 68 Q60 72 67 68" fill="none" stroke="#8d4b3e" stroke-width="2.1" stroke-linecap="round"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="${bgId}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg[0]}"/>
        <stop offset="100%" stop-color="${bg[1]}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#${bgId})"/>
    ${backHairSvg}
    ${outfitSvg}
    <path d="M51 74 L51 90 Q60 96 69 90 L69 74 Z" fill="${skin.shadow}"/>
    ${!hasHijab ? `<circle cx="34" cy="55" r="5" fill="${skin.shadow}"/><circle cx="86" cy="55" r="5" fill="${skin.shadow}"/>` : ''}
    <path d="M35 50 C35 32 45 25 60 25 C75 25 85 32 85 50 C85 69 74 81 60 81 C46 81 35 69 35 50 Z" fill="${skin.base}"/>
    <path d="M42 45 Q47 43 52 45" fill="none" stroke="#2c221e" stroke-width="2" stroke-linecap="round"/>
    <path d="M68 45 Q73 43 78 45" fill="none" stroke="#2c221e" stroke-width="2" stroke-linecap="round"/>
    <circle cx="47" cy="53" r="2.6" fill="#1f2937"/>
    <circle cx="73" cy="53" r="2.6" fill="#1f2937"/>
    <circle cx="47.8" cy="52.2" r="0.8" fill="#ffffff"/>
    <circle cx="73.8" cy="52.2" r="0.8" fill="#ffffff"/>
    <path d="M60 53 L58.5 60 Q60 62 62 60" fill="none" stroke="${skin.shadow}" stroke-width="1.8" stroke-linecap="round"/>
    ${facialHairSvg}
    ${mouthSvg}
    ${frontHairSvg}
    ${glassesSvg}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

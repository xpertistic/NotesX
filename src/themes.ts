import type React from 'react';
import type { AppearanceMode, DesignStyle, PaletteId } from './types';

export interface PaletteDefinition {
  id: PaletteId;
  name: string;
  subtitle: string;
  swatchHex: string;
  accentHex: string;
  accentDarkHex: string;
  onAccentHex: string;
  m3eLight: {
    surface: string;
    surfaceContainerLowest: string;
    surfaceContainerLow: string;
    surfaceContainer: string;
    surfaceContainerHigh: string;
    surfaceContainerHighest: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    tertiaryContainer: string;
    onTertiaryContainer: string;
    outlineVariant: string;
  };
  m3eDark: {
    surface: string;
    surfaceContainerLowest: string;
    surfaceContainerLow: string;
    surfaceContainer: string;
    surfaceContainerHigh: string;
    surfaceContainerHighest: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    tertiaryContainer: string;
    onTertiaryContainer: string;
    outlineVariant: string;
  };
  glassLight: {
    orbA: string;
    orbB: string;
    orbC: string;
    canvasBase: string;
  };
  glassDark: {
    orbA: string;
    orbB: string;
    orbC: string;
    canvasBase: string;
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const PALETTES: PaletteDefinition[] = [
  {
    id: 'blue',
    name: 'Blue',
    subtitle: 'Cobalt Sky',
    swatchHex: '#2563EB',
    accentHex: '#1B56D9',
    accentDarkHex: '#A8C7FA',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#F7F9FE',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#EFF4FD',
      surfaceContainer: '#DCE7FB',
      surfaceContainerHigh: '#D2E0FA',
      surfaceContainerHighest: '#E3ECFC',
      primaryContainer: '#D3E3FD',
      onPrimaryContainer: '#041E49',
      secondaryContainer: '#C8E6FF',
      onSecondaryContainer: '#001D35',
      tertiaryContainer: '#E4DFFF',
      onTertiaryContainer: '#1E105C',
      outlineVariant: '#C6D3EC',
    },
    m3eDark: {
      surface: '#0F131C',
      surfaceContainerLowest: '#0A0D14',
      surfaceContainerLow: '#161C2B',
      surfaceContainer: '#1E2840',
      surfaceContainerHigh: '#24314D',
      surfaceContainerHighest: '#2C3A59',
      primaryContainer: '#0842A0',
      onPrimaryContainer: '#D3E3FD',
      secondaryContainer: '#004A77',
      onSecondaryContainer: '#C2E7FF',
      tertiaryContainer: '#3F2B78',
      onTertiaryContainer: '#E4DFFF',
      outlineVariant: '#36445F',
    },
    glassLight: {
      orbA: '#60A5FA',
      orbB: '#38BDF8',
      orbC: '#818CF8',
      canvasBase: '#EEF4FE',
    },
    glassDark: {
      orbA: '#2563EB',
      orbB: '#0284C7',
      orbC: '#4F46E5',
      canvasBase: '#080D18',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald',
    subtitle: 'Verdant Mint',
    swatchHex: '#059669',
    accentHex: '#006C4C',
    accentDarkHex: '#7EDBB4',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#F5FBF8',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#EAF6F0',
      surfaceContainer: '#CFEADF',
      surfaceContainerHigh: '#C3E3D5',
      surfaceContainerHighest: '#DCF0E7',
      primaryContainer: '#B7F3D8',
      onPrimaryContainer: '#002114',
      secondaryContainer: '#CCE8DC',
      onSecondaryContainer: '#072017',
      tertiaryContainer: '#D1E7F5',
      onTertiaryContainer: '#061F2C',
      outlineVariant: '#B7D5C7',
    },
    m3eDark: {
      surface: '#0C1411',
      surfaceContainerLowest: '#080E0B',
      surfaceContainerLow: '#131F1A',
      surfaceContainer: '#1A2E26',
      surfaceContainerHigh: '#21382F',
      surfaceContainerHighest: '#294439',
      primaryContainer: '#005138',
      onPrimaryContainer: '#B7F3D8',
      secondaryContainer: '#334B41',
      onSecondaryContainer: '#CCE8DC',
      tertiaryContainer: '#264B5E',
      onTertiaryContainer: '#D1E7F5',
      outlineVariant: '#344D42',
    },
    glassLight: {
      orbA: '#34D399',
      orbB: '#2DD4BF',
      orbC: '#A3E635',
      canvasBase: '#ECF8F3',
    },
    glassDark: {
      orbA: '#059669',
      orbB: '#0D9488',
      orbC: '#16A34A',
      canvasBase: '#07130E',
    },
  },
  {
    id: 'purple',
    name: 'Purple',
    subtitle: 'Iris Violet',
    swatchHex: '#7C3AED',
    accentHex: '#6540C7',
    accentDarkHex: '#D0BCFF',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#F9F6FE',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#F1EBFC',
      surfaceContainer: '#E2D6F9',
      surfaceContainerHigh: '#D8C8F6',
      surfaceContainerHighest: '#EAE0FC',
      primaryContainer: '#EADDFF',
      onPrimaryContainer: '#21005D',
      secondaryContainer: '#E8DEF8',
      onSecondaryContainer: '#1D192B',
      tertiaryContainer: '#FFD8E4',
      onTertiaryContainer: '#31111D',
      outlineVariant: '#CCBEE8',
    },
    m3eDark: {
      surface: '#12101A',
      surfaceContainerLowest: '#0C0A12',
      surfaceContainerLow: '#1B1728',
      surfaceContainer: '#27203B',
      surfaceContainerHigh: '#302749',
      surfaceContainerHighest: '#393055',
      primaryContainer: '#4F378B',
      onPrimaryContainer: '#EADDFF',
      secondaryContainer: '#4A4458',
      onSecondaryContainer: '#E8DEF8',
      tertiaryContainer: '#633B48',
      onTertiaryContainer: '#FFD8E4',
      outlineVariant: '#483E63',
    },
    glassLight: {
      orbA: '#A78BFA',
      orbB: '#E879F9',
      orbC: '#60A5FA',
      canvasBase: '#F2EDFC',
    },
    glassDark: {
      orbA: '#7C3AED',
      orbB: '#A21CAF',
      orbC: '#4338CA',
      canvasBase: '#0D0919',
    },
  },
  {
    id: 'coral',
    name: 'Coral',
    subtitle: 'Tangerine Clay',
    swatchHex: '#EA580C',
    accentHex: '#B7410E',
    accentDarkHex: '#FFB596',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#FDF7F4',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#FAEEE8',
      surfaceContainer: '#F3DACD',
      surfaceContainerHigh: '#ECCFC1',
      surfaceContainerHighest: '#F6E5DC',
      primaryContainer: '#FFDBCD',
      onPrimaryContainer: '#360F00',
      secondaryContainer: '#F5DDD3',
      onSecondaryContainer: '#2C160C',
      tertiaryContainer: '#EFE3B8',
      onTertiaryContainer: '#231B00',
      outlineVariant: '#DEC3B6',
    },
    m3eDark: {
      surface: '#18110E',
      surfaceContainerLowest: '#110B09',
      surfaceContainerLow: '#231813',
      surfaceContainer: '#322019',
      surfaceContainerHigh: '#3C271F',
      surfaceContainerHighest: '#473026',
      primaryContainer: '#7B2905',
      onPrimaryContainer: '#FFDBCD',
      secondaryContainer: '#5C4035',
      onSecondaryContainer: '#F5DDD3',
      tertiaryContainer: '#4F4624',
      onTertiaryContainer: '#EFE3B8',
      outlineVariant: '#594035',
    },
    glassLight: {
      orbA: '#FB923C',
      orbB: '#FB7185',
      orbC: '#FBBF24',
      canvasBase: '#FBF0EA',
    },
    glassDark: {
      orbA: '#EA580C',
      orbB: '#E11D48',
      orbC: '#D97706',
      canvasBase: '#150B08',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    subtitle: 'Obsidian Slate',
    swatchHex: '#334155',
    accentHex: '#3B4859',
    accentDarkHex: '#C2C9D6',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#F6F7FA',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#ECEFF4',
      surfaceContainer: '#DAE0EA',
      surfaceContainerHigh: '#CFD7E3',
      surfaceContainerHighest: '#E3E8F0',
      primaryContainer: '#D5DDF0',
      onPrimaryContainer: '#111827',
      secondaryContainer: '#DCE1EB',
      onSecondaryContainer: '#171C24',
      tertiaryContainer: '#E2E4D5',
      onTertiaryContainer: '#1C1E14',
      outlineVariant: '#C2CAD8',
    },
    m3eDark: {
      surface: '#0F1217',
      surfaceContainerLowest: '#0A0C10',
      surfaceContainerLow: '#171C23',
      surfaceContainer: '#212833',
      surfaceContainerHigh: '#29313F',
      surfaceContainerHighest: '#323B4B',
      primaryContainer: '#363E4F',
      onPrimaryContainer: '#E2E8F0',
      secondaryContainer: '#3B404C',
      onSecondaryContainer: '#DCE1EB',
      tertiaryContainer: '#414437',
      onTertiaryContainer: '#E2E4D5',
      outlineVariant: '#414B5B',
    },
    glassLight: {
      orbA: '#94A3B8',
      orbB: '#CBD5E1',
      orbC: '#64748B',
      canvasBase: '#EEF1F6',
    },
    glassDark: {
      orbA: '#475569',
      orbB: '#334155',
      orbC: '#64748B',
      canvasBase: '#0A0D12',
    },
  },
  {
    id: 'amber',
    name: 'Amber',
    subtitle: 'Solar Ochre',
    swatchHex: '#D97706',
    accentHex: '#8E4E00',
    accentDarkHex: '#FFB95C',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#FCF9F2',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#F8F0DF',
      surfaceContainer: '#EEDBBE',
      surfaceContainerHigh: '#E6CFAC',
      surfaceContainerHighest: '#F4E8D2',
      primaryContainer: '#FFDEAE',
      onPrimaryContainer: '#2D1600',
      secondaryContainer: '#F2E0C7',
      onSecondaryContainer: '#271907',
      tertiaryContainer: '#D6EAD4',
      onTertiaryContainer: '#0D210E',
      outlineVariant: '#DBC7A5',
    },
    m3eDark: {
      surface: '#16120B',
      surfaceContainerLowest: '#100C07',
      surfaceContainerLow: '#20190F',
      surfaceContainer: '#2E2414',
      surfaceContainerHigh: '#382C19',
      surfaceContainerHighest: '#433520',
      primaryContainer: '#6B3B00',
      onPrimaryContainer: '#FFDEAE',
      secondaryContainer: '#56442D',
      onSecondaryContainer: '#F2E0C7',
      tertiaryContainer: '#314A30',
      onTertiaryContainer: '#D6EAD4',
      outlineVariant: '#56462E',
    },
    glassLight: {
      orbA: '#FBBF24',
      orbB: '#FB923C',
      orbC: '#FACC15',
      canvasBase: '#FAF3E6',
    },
    glassDark: {
      orbA: '#D97706',
      orbB: '#B45309',
      orbC: '#CA8A04',
      canvasBase: '#130F07',
    },
  },
  {
    id: 'rose',
    name: 'Rose',
    subtitle: 'Crimson Blossom',
    swatchHex: '#E11D48',
    accentHex: '#B31643',
    accentDarkHex: '#FFB1C1',
    onAccentHex: '#FFFFFF',
    m3eLight: {
      surface: '#FDF6F8',
      surfaceContainerLowest: '#FFFFFF',
      surfaceContainerLow: '#FAECF0',
      surfaceContainer: '#F3D3DC',
      surfaceContainerHigh: '#EBC5D0',
      surfaceContainerHighest: '#F7E1E7',
      primaryContainer: '#FFD9E1',
      onPrimaryContainer: '#3E0014',
      secondaryContainer: '#F4DCE1',
      onSecondaryContainer: '#2B151B',
      tertiaryContainer: '#F5E0C4',
      onTertiaryContainer: '#281804',
      outlineVariant: '#DFBCC6',
    },
    m3eDark: {
      surface: '#191013',
      surfaceContainerLowest: '#120B0D',
      surfaceContainerLow: '#23171B',
      surfaceContainer: '#331F25',
      surfaceContainerHigh: '#3E262E',
      surfaceContainerHighest: '#492E36',
      primaryContainer: '#890A30',
      onPrimaryContainer: '#FFD9E1',
      secondaryContainer: '#5B3F46',
      onSecondaryContainer: '#F4DCE1',
      tertiaryContainer: '#554126',
      onTertiaryContainer: '#F5E0C4',
      outlineVariant: '#5A3C45',
    },
    glassLight: {
      orbA: '#FB7185',
      orbB: '#F472B6',
      orbC: '#C084FC',
      canvasBase: '#FAEEF2',
    },
    glassDark: {
      orbA: '#E11D48',
      orbB: '#DB2777',
      orbC: '#9333EA',
      canvasBase: '#15080D',
    },
  },
];

export function getPalette(id: PaletteId): PaletteDefinition {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export interface ResolvedThemeTokens {
  palette: PaletteDefinition;
  style: DesignStyle;
  appearance: AppearanceMode;
  accentColor: string;
  onAccentColor: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  dividerColor: string;
  canvasStyle: React.CSSProperties;
  cardClass: string;
  cardStyle: React.CSSProperties;
  windowClass: string;
  windowStyle: React.CSSProperties;
  secondaryContainerClass: string;
  secondaryContainerStyle: React.CSSProperties;
  inputClass: string;
  inputStyle: React.CSSProperties;
  surfaceAltStyle: React.CSSProperties;
  chromeClass: string;
  chromeStyle: React.CSSProperties;
  navButtonActiveClass: string;
  navButtonActiveStyle: React.CSSProperties;
  navButtonIdleClass: string;
  navButtonIdleStyle: React.CSSProperties;
  navButtonSweepClass: string;
  navButtonSweepStyle: React.CSSProperties;
  buttonPrimaryClass: string;
  buttonPrimaryStyle: React.CSSProperties;
  buttonSecondaryClass: string;
  buttonSecondaryStyle: React.CSSProperties;
  segmentedTrackClass: string;
  segmentedTrackStyle: React.CSSProperties;
  segmentedActiveClass: string;
  segmentedActiveStyle: React.CSSProperties;
  fabRadiusClass: string;
  cardRadiusClass: string;
  inputRadiusClass: string;
  glassOrbs: {
    orbA: string;
    orbB: string;
    orbC: string;
  } | null;
}

export function resolveThemeTokens(
  style: DesignStyle,
  appearance: AppearanceMode,
  paletteId: PaletteId
): ResolvedThemeTokens {
  const palette = getPalette(paletteId);
  const isDark = appearance === 'dark';
  const accentColor = isDark ? palette.accentDarkHex : palette.accentHex;
  const onAccentColor = isDark ? '#0B1220' : palette.onAccentHex;

  const m3e = isDark ? palette.m3eDark : palette.m3eLight;
  const glass = isDark ? palette.glassDark : palette.glassLight;

  if (style === 'm3e') {
    // Material 3 Expressive (Now Playing elevated surface tokens):
    // Calm lighter canvas/cards, while navigation/action bars carry deeper vibrant palette chroma.
    return {
      palette,
      style,
      appearance,
      accentColor,
      onAccentColor,
      primaryContainer: m3e.primaryContainer,
      onPrimaryContainer: m3e.onPrimaryContainer,
      tertiaryContainer: m3e.tertiaryContainer,
      onTertiaryContainer: m3e.onTertiaryContainer,
      dividerColor: m3e.outlineVariant,
      canvasStyle: {
        backgroundColor: m3e.surface,
      },
      cardClass:
        'transition-[background-color,box-shadow,opacity] duration-200 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06),0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-[0_4px_14px_-4px_rgba(0,0,0,0.45)]',
      cardStyle: {
        backgroundColor: m3e.surfaceContainerLow,
        borderColor: m3e.outlineVariant,
      },
      windowClass:
        'shadow-[0_18px_46px_-10px_rgba(15,23,42,0.20),0_4px_14px_-4px_rgba(15,23,42,0.08)] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.72)] transition-[background-color,box-shadow,opacity] duration-200 border',
      windowStyle: {
        backgroundColor: m3e.surfaceContainerHigh,
        borderColor: m3e.outlineVariant,
      },
      secondaryContainerClass: 'rounded-[24px] transition-colors duration-200',
      secondaryContainerStyle: {
        backgroundColor: m3e.surfaceContainerHighest,
        borderColor: m3e.outlineVariant,
      },
      inputClass: 'border transition-colors duration-200',
      inputStyle: {
        backgroundColor: m3e.surfaceContainerLowest,
        borderColor: m3e.outlineVariant,
      },
      surfaceAltStyle: {
        backgroundColor: m3e.surfaceContainer,
      },
      // Vibrant palette-tinted bars contrasting cleanly against lighter background
      chromeClass:
        'backdrop-blur-md transition-colors duration-200 shadow-[0_10px_30px_-8px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_34px_-8px_rgba(0,0,0,0.62)]',
      chromeStyle: {
        backgroundColor: isDark
          ? hexToRgba(m3e.surfaceContainerHigh, 0.96)
          : hexToRgba(m3e.surfaceContainer, 0.96),
        borderColor: m3e.outlineVariant,
      },
      navButtonActiveClass:
        'rounded-full active:rounded-[14px] active:scale-[0.96] transition-all duration-200 border border-black',
      navButtonActiveStyle: {
        backgroundColor: hexToRgba(palette.swatchHex, isDark ? 0.34 : 0.22),
        color: isDark ? palette.accentDarkHex : palette.accentHex,
      },
      navButtonIdleClass:
        'rounded-full active:rounded-[14px] active:scale-[0.96] transition-all duration-200 border border-black',
      navButtonIdleStyle: {
        backgroundColor: hexToRgba(palette.swatchHex, isDark ? 0.09 : 0.07),
        color: isDark ? '#CBD5E1' : '#334155',
      },
      // Slightly deeper/richer tint used during multi-button sequential sweep transitions
      navButtonSweepClass:
        'rounded-full scale-[1.03] transition-all duration-150 border border-black',
      navButtonSweepStyle: {
        backgroundColor: hexToRgba(palette.swatchHex, isDark ? 0.52 : 0.36),
        color: isDark ? '#FFFFFF' : palette.accentHex,
        boxShadow: `0 6px 18px -4px ${hexToRgba(palette.swatchHex, 0.42)}`,
      },
      buttonPrimaryClass:
        'rounded-full active:rounded-[14px] border border-black hover:brightness-105 active:scale-[0.97] transition-all duration-150',
      buttonPrimaryStyle: {
        backgroundColor: accentColor,
        color: onAccentColor,
      },
      buttonSecondaryClass:
        'rounded-full active:rounded-[14px] border border-black hover:brightness-95 active:scale-[0.97] transition-all duration-150',
      buttonSecondaryStyle: {
        backgroundColor: m3e.secondaryContainer,
        color: m3e.onSecondaryContainer,
      },
      segmentedTrackClass: 'rounded-full p-1 border border-black/30',
      segmentedTrackStyle: {
        backgroundColor: m3e.surfaceContainer,
      },
      segmentedActiveClass: 'rounded-full border border-black',
      segmentedActiveStyle: {
        backgroundColor: m3e.primaryContainer,
        color: m3e.onPrimaryContainer,
      },
      fabRadiusClass: 'rounded-[22px] active:rounded-[15px]',
      cardRadiusClass: 'rounded-[28px]',
      inputRadiusClass: 'rounded-[22px]',
      glassOrbs: null,
    };
  }

  // Liquid Glass (iOS Style) — lighter serene background & soft cards, vibrant frosted bars, uniform glass utilities
  return {
    palette,
    style,
    appearance,
    accentColor,
    onAccentColor,
    primaryContainer: hexToRgba(palette.swatchHex, isDark ? 0.28 : 0.18),
    onPrimaryContainer: isDark ? '#F8FAFC' : '#0F172A',
    tertiaryContainer: hexToRgba(palette.swatchHex, isDark ? 0.22 : 0.14),
    onTertiaryContainer: isDark ? '#F8FAFC' : '#0F172A',
    dividerColor: isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.65)',
    canvasStyle: {
      backgroundColor: glass.canvasBase,
    },
    cardClass:
      'liquid-glass-surface liquid-glass-highlight border border-white/65 dark:border-white/22 transition-[background-color,box-shadow,opacity] duration-200',
    cardStyle: {
      backgroundColor: isDark
        ? hexToRgba(palette.swatchHex, 0.06)
        : hexToRgba(palette.swatchHex, 0.04),
      backgroundImage: isDark
        ? `linear-gradient(142deg, rgba(255, 255, 255, 0.12) 0%, ${hexToRgba(palette.swatchHex, 0.10)} 45%, rgba(12, 18, 32, 0.34) 100%)`
        : `linear-gradient(142deg, rgba(255, 255, 255, 0.44) 0%, ${hexToRgba(palette.swatchHex, 0.06)} 52%, rgba(255, 255, 255, 0.24) 100%)`,
    },
    windowClass:
      'liquid-glass-window border border-white/75 dark:border-white/26 transition-[background-color,box-shadow,opacity] duration-200',
    windowStyle: {
      backgroundColor: isDark ? 'rgba(13, 19, 32, 0.42)' : 'rgba(255, 255, 255, 0.36)',
      backgroundImage: isDark
        ? `linear-gradient(150deg, rgba(255, 255, 255, 0.14) 0%, ${hexToRgba(palette.swatchHex, 0.14)} 44%, rgba(10, 15, 28, 0.56) 100%)`
        : `linear-gradient(150deg, rgba(255, 255, 255, 0.58) 0%, ${hexToRgba(palette.swatchHex, 0.08)} 48%, rgba(255, 255, 255, 0.38) 100%)`,
    },
    secondaryContainerClass:
      'liquid-glass-surface rounded-[22px] border border-white/55 dark:border-white/18 transition-[background-color,box-shadow,opacity] duration-200',
    secondaryContainerStyle: {
      backgroundColor: isDark
        ? hexToRgba(palette.swatchHex, 0.08)
        : 'rgba(255, 255, 255, 0.22)',
      backgroundImage: isDark
        ? 'linear-gradient(145deg, rgba(255,255,255,0.08), rgba(15,23,42,0.28))'
        : 'linear-gradient(145deg, rgba(255,255,255,0.34), rgba(255,255,255,0.16))',
    },
    inputClass:
      'liquid-glass-surface border border-white/65 dark:border-white/20 transition-[background-color,box-shadow,opacity] duration-200',
    inputStyle: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.34)',
    },
    surfaceAltStyle: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.24)',
    },
    // Navigation & toolbars stay distinctly more vibrant in palette chroma with deep glass lens clarity
    chromeClass:
      'liquid-glass-window border border-white/75 dark:border-white/24 transition-colors duration-200',
    chromeStyle: {
      backgroundColor: isDark
        ? hexToRgba(palette.swatchHex, 0.20)
        : hexToRgba(palette.swatchHex, 0.14),
      backgroundImage: isDark
        ? `linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, ${hexToRgba(palette.swatchHex, 0.28)} 46%, rgba(10, 16, 30, 0.48) 100%)`
        : `linear-gradient(155deg, rgba(255, 255, 255, 0.46) 0%, ${hexToRgba(palette.swatchHex, 0.20)} 52%, rgba(255, 255, 255, 0.28) 100%)`,
    },
    navButtonActiveClass:
      'rounded-full liquid-glass-button border border-black active:scale-[0.96] transition-all duration-200',
    navButtonActiveStyle: {
      backgroundColor: hexToRgba(palette.swatchHex, isDark ? 0.42 : 0.24),
      color: isDark ? '#FFFFFF' : palette.accentHex,
    },
    navButtonIdleClass:
      'rounded-full liquid-glass-surface border border-black hover:brightness-105 active:scale-[0.96] transition-all duration-200',
    navButtonIdleStyle: {
      backgroundColor: isDark ? hexToRgba(palette.swatchHex, 0.10) : 'rgba(255, 255, 255, 0.22)',
      color: isDark ? '#E2E8F0' : '#0F172A',
    },
    navButtonSweepClass:
      'rounded-full liquid-glass-button border border-black scale-[1.03] transition-all duration-150',
    navButtonSweepStyle: {
      backgroundColor: hexToRgba(palette.swatchHex, isDark ? 0.58 : 0.42),
      color: '#FFFFFF',
      boxShadow: `inset 0 1.5px 0 0 rgba(255,255,255,0.75), 0 8px 20px -4px ${hexToRgba(palette.swatchHex, 0.50)}`,
    },
    buttonPrimaryClass:
      'rounded-full liquid-glass-button border border-black hover:brightness-110 active:scale-[0.97] transition-all',
    buttonPrimaryStyle: {
      backgroundColor: isDark ? `${accentColor}CC` : `${accentColor}C2`,
      color: onAccentColor,
      boxShadow: `inset 0 1.5px 0 0 rgba(255,255,255,0.68), 0 10px 26px -6px ${accentColor}66`,
    },
    buttonSecondaryClass:
      'rounded-full liquid-glass-button border border-black hover:brightness-105 active:scale-[0.97] transition-all',
    buttonSecondaryStyle: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.30)',
      color: isDark ? '#F8FAFC' : '#0F172A',
    },
    segmentedTrackClass:
      'rounded-full liquid-glass-surface border border-black/35 p-1',
    segmentedTrackStyle: {
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.22)',
    },
    segmentedActiveClass:
      'rounded-full liquid-glass-button border border-black',
    segmentedActiveStyle: {
      backgroundColor: isDark ? hexToRgba(palette.swatchHex, 0.34) : 'rgba(255, 255, 255, 0.62)',
      color: isDark ? '#FFFFFF' : '#0F172A',
    },
    fabRadiusClass: 'rounded-full',
    cardRadiusClass: 'rounded-[26px]',
    inputRadiusClass: 'rounded-full',
    glassOrbs: {
      orbA: glass.orbA,
      orbB: glass.orbB,
      orbC: glass.orbC,
    },
  };
}

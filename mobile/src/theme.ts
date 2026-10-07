import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Design tokens sampled from the HERZ Energia Figma exports (design/*.png).
 * The design is light-only, so the app forces the light appearance (app.json).
 */
export const colors = {
  // brand
  primary: '#087C44',
  primaryPressed: '#066837',
  primarySoft: '#E9F6EF',
  primaryTint: '#F1F8F5',
  primaryBorder: '#CFE8DA',
  brandRed: '#E7171E',

  // text
  navy: '#011347',
  text: '#1B2340',
  muted: '#6E7391',
  subtle: '#9A9DB2',

  // surfaces
  background: '#FFFFFF',
  canvas: '#FAFBFA',
  card: '#FFFFFF',
  field: '#F8F8FA',
  border: '#ECECF1',
  divider: '#F0F0F4',

  // status
  danger: '#D63440',
  dangerSoft: '#FEEAEA',
  dangerText: '#C93C45',
  warning: '#B7791F',
  warningSoft: '#FDF3DD',
  info: '#2767C4',
  infoSoft: '#DCEEFE',
  purple: '#6B4FD8',
  purpleSoft: '#EBE5FE',
  teal: '#0F8A8A',
  tealSoft: '#DDF4F3',
  slate: '#55607A',
  slateSoft: '#EEF0F5',

  white: '#FFFFFF',
  overlay: 'rgba(1, 19, 71, 0.45)',
} as const;

/** Kept for components written against the previous theme API. */
export type Palette = typeof colors;
export function useTheme(): Palette {
  return colors;
}

export const fontAssets = {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
};

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36, color: colors.navy, letterSpacing: -0.6 },
  h1: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.navy, letterSpacing: -0.4 },
  h2: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 25, color: colors.navy, letterSpacing: -0.2 },
  h3: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.navy },
  title: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text },
  bodyMuted: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  small: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.text },
  button: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const shadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#0B1B4A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  default: { elevation: 2 },
}) as ViewStyle;

/** Screen side padding, used by every page so edges line up. */
export const gutter = 18;

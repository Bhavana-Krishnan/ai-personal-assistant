// VEDA design tokens.
// Palette: kajal (warm charcoal) and turmeric (haldi), with leaf green for "on track"
// and chilli red for "over". Turmeric is reserved for the Speak button and the
// single most important action on a screen.
import { useColorScheme } from "react-native";

export const palette = {
  ink: "#2B2420",
  inkSoft: "#4A3F38",
  haldi: "#E3A008",
  haldiDeep: "#B97F00",
  leaf: "#2F7D5B",
  chilli: "#C2410C",
  mist: "#F5F2EE",
  white: "#FFFFFF",
  slate: "#6B635C",
  line: "#E4DED6",
  night: "#171310",
  nightRaised: "#221D19",
  nightLine: "#3A322C",
  moon: "#F5F0EA",
  moonMuted: "#B5ABA0",
};

export type Theme = ReturnType<typeof makeTheme>;

function makeTheme(dark: boolean) {
  return {
    dark,
    bg: dark ? palette.night : palette.mist,
    surface: dark ? palette.nightRaised : palette.white,
    text: dark ? palette.moon : palette.ink,
    muted: dark ? palette.moonMuted : palette.slate,
    line: dark ? palette.nightLine : palette.line,
    accent: palette.haldi,
    onAccent: palette.ink,
    primary: dark ? palette.moon : palette.ink,
    onPrimary: dark ? palette.night : palette.white,
    good: palette.leaf,
    bad: palette.chilli,
    tint: dark ? "rgba(227,160,8,0.14)" : "rgba(227,160,8,0.16)",
    inkTint: dark ? "rgba(245,240,234,0.06)" : "rgba(43,36,32,0.06)",
  };
}

const light = makeTheme(false);
const dark = makeTheme(true);
export function useTheme(): Theme { return useColorScheme() === "dark" ? dark : light; }

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const radius = { row: 12, sheet: 20, pill: 999 };

// Baloo 2 (Ek Type) for headings: rounded, warm, designed in India, with sister
// families for Devanagari, Tamil and Telugu. Body text uses the system font for
// best readability and full Indic script support.
export const font = {
  display: "Baloo2_700Bold",
  heading: "Baloo2_600SemiBold",
};

export const type = {
  hero: { fontFamily: font.display, fontSize: 34, lineHeight: 40 },
  h1: { fontFamily: font.display, fontSize: 26, lineHeight: 32 },
  h2: { fontFamily: font.heading, fontSize: 20, lineHeight: 26 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  tiny: { fontSize: 12.5, lineHeight: 17 },
  time: { fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums" as const], fontWeight: "600" as const },
};

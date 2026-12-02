// The soft label colors (like Asana's), and a steady one per name so a salesperson always has the same color.
export const LABEL_COLORS = [
  { bg: "#e3ecfb", fg: "#2c5bb5" }, // blue
  { bg: "#f6e6fb", fg: "#8a3aa8" }, // purple
  { bg: "#dcf3ea", fg: "#22775a" }, // green
  { bg: "#fde9d7", fg: "#a55a12" }, // orange
  { bg: "#fbe3ec", fg: "#b23266" }, // pink
  { bg: "#dff3f4", fg: "#1f7a80" }, // teal
  { bg: "#fbf1cf", fg: "#856404" }, // yellow
  { bg: "#ece9e6", fg: "#55524f" }, // gray
] as const;

export function labelColor(name: string | null | undefined) {
  const n = String(name ?? "").trim().toLowerCase();
  if (!n) return LABEL_COLORS[7];
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LABEL_COLORS[h % 7];
}

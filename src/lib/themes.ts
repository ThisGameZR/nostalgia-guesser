export const THEMES = [
  {
    id: "default",
    label: "Midnight",
    description: "The house look: near-black with a magenta wash.",
    locked: false,
  },
  {
    id: "synthwave",
    label: "Synthwave",
    description: "Deep purple and hot pink, straight off a VHS sleeve.",
    locked: true,
  },
  {
    id: "crt",
    label: "CRT Green",
    description: "Phosphor green on charcoal, like a terminal at 2am.",
    locked: true,
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && THEMES.some((theme) => theme.id === value);
}

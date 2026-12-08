/**
 * Edit these lists to keep the morning digest short.
 * A highlighted title is kept even when it also matches an ignore keyword.
 */
export const eventFilterConfig = {
  ignoreKeywords: ["زادروز", "درگذشت"],
  highlightKeywords: [
    "روز مادر",
    "روز پدر",
    "روز معلم",
    "روز پزشک",
    "ولنتاین",
    "Valentine",
    "Mother",
    "Father",
  ],
} as const;

export function isHighlighted(title: string): boolean {
  const folded = title.toLowerCase();
  return eventFilterConfig.highlightKeywords.some((keyword) =>
    folded.includes(keyword.toLowerCase()),
  );
}

export function isIgnored(title: string): boolean {
  if (isHighlighted(title)) return false;
  const folded = title.toLowerCase();
  return eventFilterConfig.ignoreKeywords.some((keyword) => folded.includes(keyword.toLowerCase()));
}

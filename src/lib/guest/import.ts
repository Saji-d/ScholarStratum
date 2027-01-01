import type { GuestItem } from "./reading-list";

function aliases(item: Pick<GuestItem, "key" | "doi" | "arxivId">): string[] {
  return [
    item.key.toLowerCase(),
    item.doi ? `doi:${item.doi.toLowerCase()}` : undefined,
    item.arxivId ? `arxiv:${item.arxivId.toLowerCase()}` : undefined,
  ].filter((alias): alias is string => alias !== undefined);
}

export function planGuestImport(
  guest: GuestItem[],
  existingKeys: Set<string>,
): { toImport: GuestItem[]; alreadySaved: GuestItem[] } {
  const known = new Set([...existingKeys].map((key) => key.toLowerCase()));
  const toImport: GuestItem[] = [];
  const alreadySaved: GuestItem[] = [];

  for (const item of guest) {
    const itemAliases = aliases(item);
    if (itemAliases.some((alias) => known.has(alias))) {
      alreadySaved.push(item);
      continue;
    }
    toImport.push(item);
    for (const alias of itemAliases) known.add(alias);
  }
  return { toImport, alreadySaved };
}

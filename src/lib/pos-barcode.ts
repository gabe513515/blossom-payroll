export type BarcodeCatalogItem = {
  id: number;
  sku: string;
  name: string;
  archived?: boolean;
};

/**
 * Exact case-insensitive SKU lookup for USB keyboard-wedge barcode scanners.
 * Returns null if the scanned input is blank or no active catalog item matches.
 */
export function findItemByBarcodeSku<T extends BarcodeCatalogItem>(
  items: readonly T[],
  rawCode: string,
): T | null {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) return null;
  for (const item of items) {
    if (item.archived) continue;
    const sku = item.sku.trim().toLowerCase();
    if (sku !== "" && sku === normalized) return item;
  }
  return null;
}

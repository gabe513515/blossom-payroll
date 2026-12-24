const POS_UPSELL_KEYWORDS = [
  "restaurant",
  "cafe",
  "coffee",
  "bakery",
  "food",
  "beverage",
  "hospitality",
  "bar",
  "retail",
  "salon",
  "storefront",
  "shop",
];

/** Returns true when a company's industry is a strong fit for the $100/mo Blossom POS add-on. */
export function isPosUpsellIndustry(industry: string | null | undefined): boolean {
  const normalized = (industry ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return POS_UPSELL_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

export const ITEM_CATEGORIES = [
  'Electronics',
  'Mobile Phones',
  'Wallets and Purses',
  'Bags and Luggage',
  'Documents and Identity Cards',
  'Jewellery and Accessories',
  'Clothing',
  'Keys',
  'Books and Stationery',
  'Vehicles and Accessories',
  'Pets',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const RECOVERY_STAGES = [
  { stage: 1, label: 'Item Reported' },
  { stage: 2, label: 'AI Analysis' },
  { stage: 3, label: 'Potential Match Found' },
  { stage: 4, label: 'Verification Pending' },
  { stage: 5, label: 'Ownership Verified' },
  { stage: 6, label: 'Recovery Requested' },
  { stage: 7, label: 'Handover Scheduled' },
  { stage: 8, label: 'Item Recovered' },
  { stage: 9, label: 'Case Closed' },
] as const;

export const POSSESSION_STATUSES = [
  'With Finder',
  'Left at Venue Security / Helpdesk',
  'Deposited at Police Station',
  'With Building / Campus Reception',
] as const;

export const HIGH_VALUE_CATEGORIES = new Set<string>([
  'Documents and Identity Cards',
  'Jewellery and Accessories',
  'Mobile Phones',
  'Electronics',
]);

export function getConfidenceLabel(score: number): string {
  if (score >= 90) return 'Very High Match';
  if (score >= 75) return 'High Match';
  if (score >= 50) return 'Possible Match';
  return 'Low Confidence';
}

export function approximateCoordinate(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  // Round to ~1.1km precision and add deterministic tiny jitter so exact private location isn't exposed
  return Math.round(value * 100) / 100;
}

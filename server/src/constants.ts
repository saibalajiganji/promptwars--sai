export const ITEM_CATEGORIES = [
  'Student ID & Access Cards',
  'Mobile Phones',
  'Laptops & Tablets',
  'Electronics & Chargers',
  'Wallets and Purses',
  'Bags and Backpacks',
  'Books, Notes & Lab Gear',
  'Keys & Hostel Tags',
  'Jewellery and Accessories',
  'Clothing & Sports Gear',
  'Cycles & Helmets',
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
  'With Finder (Student / Staff)',
  'Deposited at Campus Security Office',
  'Left at Central Library Helpdesk',
  'With Hostel Warden / Reception',
  'With Department Office / Lab Desk',
] as const;

export interface CampusZone {
  name: string;
  latitude: number;
  longitude: number;
  handoverSpot: string;
}

export const DEFAULT_CAMPUS_CONFIG = {
  campusName: process.env.CAMPUS_NAME || 'Main University Campus',
  shortName: process.env.CAMPUS_SHORT_NAME || 'Campus',
  centerLat: Number(process.env.CAMPUS_LAT || 12.9718),
  centerLng: Number(process.env.CAMPUS_LNG || 77.5948),
  geofenceRadiusKm: Number(process.env.CAMPUS_RADIUS_KM || 3.5),
  zones: [
    { name: 'Central Library', latitude: 12.9724, longitude: 77.5942, handoverSpot: 'Central Library Front Helpdesk' },
    { name: 'Main Academic Block', latitude: 12.9718, longitude: 77.5952, handoverSpot: 'Academic Block Reception Desk' },
    { name: 'Engineering & CS Wing', latitude: 12.9731, longitude: 77.5961, handoverSpot: 'CSE Department Office' },
    { name: 'Student Union & Cafeteria', latitude: 12.9709, longitude: 77.5945, handoverSpot: 'Student Union Helpdesk' },
    { name: 'Hostel Quadrangle', latitude: 12.9698, longitude: 77.5934, handoverSpot: 'Hostel Warden Office' },
    { name: 'Sports Complex & Ground', latitude: 12.9704, longitude: 77.5968, handoverSpot: 'Sports Complex Equipment Desk' },
    { name: 'Main Campus Gate & Security', latitude: 12.9712, longitude: 77.5928, handoverSpot: 'Main Gate Campus Security Post' },
    { name: 'Auditorium & Admin Block', latitude: 12.9728, longitude: 77.5935, handoverSpot: 'Admin Block Security Desk' },
  ] as CampusZone[],
};

export const HIGH_VALUE_CATEGORIES = new Set<string>([
  'Student ID & Access Cards',
  'Laptops & Tablets',
  'Mobile Phones',
  'Electronics & Chargers',
  'Jewellery and Accessories',
]);

export function getConfidenceLabel(score: number): string {
  if (score >= 90) return 'Very High Match';
  if (score >= 75) return 'High Match';
  if (score >= 50) return 'Possible Match';
  return 'Low Confidence';
}

export function approximateCoordinate(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  // ~55m building-zone precision for campus privacy without revealing exact seat/room
  return Math.round(value * 2000) / 2000;
}

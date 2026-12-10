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

export interface CampusConfig {
  campusName: string;
  shortName: string;
  centerLat: number;
  centerLng: number;
  geofenceRadiusKm: number;
  zones: CampusZone[];
}

export const DEFAULT_CAMPUS_CONFIG: CampusConfig = {
  campusName: 'Main University Campus',
  shortName: 'Campus',
  centerLat: 12.9718,
  centerLng: 77.5948,
  geofenceRadiusKm: 3.5,
  zones: [
    { name: 'Central Library', latitude: 12.9724, longitude: 77.5942, handoverSpot: 'Central Library Front Helpdesk' },
    { name: 'Main Academic Block', latitude: 12.9718, longitude: 77.5952, handoverSpot: 'Academic Block Reception Desk' },
    { name: 'Engineering & CS Wing', latitude: 12.9731, longitude: 77.5961, handoverSpot: 'CSE Department Office' },
    { name: 'Student Union & Cafeteria', latitude: 12.9709, longitude: 77.5945, handoverSpot: 'Student Union Helpdesk' },
    { name: 'Hostel Quadrangle', latitude: 12.9698, longitude: 77.5934, handoverSpot: 'Hostel Warden Office' },
    { name: 'Sports Complex & Ground', latitude: 12.9704, longitude: 77.5968, handoverSpot: 'Sports Complex Equipment Desk' },
    { name: 'Main Campus Gate & Security', latitude: 12.9712, longitude: 77.5928, handoverSpot: 'Main Gate Campus Security Post' },
    { name: 'Auditorium & Admin Block', latitude: 12.9728, longitude: 77.5935, handoverSpot: 'Admin Block Security Desk' },
  ],
};

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  role: 'user' | 'admin';
  preferred_notification_method: 'in_app' | 'email' | 'sms' | 'whatsapp';
  email_notifications: boolean;
  sms_notifications: boolean;
  whatsapp_notifications: boolean;
  created_at: string;
}

export interface ItemImage {
  id: number;
  file_path: string;
  original_name: string;
  ai_vision_summary?: string;
  ai_tags?: string;
  ai_dominant_colors?: string;
}

export interface PublicItem {
  id: number;
  type: 'lost' | 'found';
  item_name: string;
  category: string;
  description: string;
  date?: string;
  date_lost?: string;
  date_found?: string;
  time_lost?: string;
  time_found?: string;
  area: string;
  city: string;
  approx_latitude: number | null;
  approx_longitude: number | null;
  brand_model: string;
  colour: string;
  identifying_characteristics?: string;
  visible_characteristics?: string;
  possession_status?: string;
  preferred_handover_location?: string;
  reward_info?: string;
  status: string;
  is_demo: boolean;
  created_at: string;
  images: ItemImage[];
  top_match_score?: number;
  distance_km?: number | null;
}

export interface MatchRecord {
  id: number;
  lost_item_id: number;
  found_item_id: number;
  overall_score: number;
  confidence_label: string;
  image_score: number;
  description_score: number;
  location_score: number;
  timestamp_score: number;
  category_score: number;
  weights: Record<string, number>;
  ai_explanation: string;
  matching_highlights: string[];
  status: string;
  owner_decision: string;
  finder_decision: string;
  feedback_note: string;
  viewer_role_in_match: 'owner' | 'finder' | 'admin' | 'viewer';
  verification_status: string;
  recovery_stage: number | null;
  recovery_stage_label: string | null;
  conversation_id: number | null;
  lost_item: PublicItem & { last_known_location?: string; distinguishing_marks?: string };
  found_item: PublicItem & { location_found?: string };
  created_at: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  channel: string;
  delivery_status: string;
  related_entity_type: string;
  related_entity_id: number | null;
  is_read: number;
  created_at: string;
}

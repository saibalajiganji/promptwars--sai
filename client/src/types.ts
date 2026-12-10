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

export const POSSESSION_STATUSES = [
  'With Finder',
  'Left at Venue Security / Helpdesk',
  'Deposited at Police Station',
  'With Building / Campus Reception',
] as const;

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

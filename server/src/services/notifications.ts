import { getDb } from '../db/database.js';

export interface NotifyParams {
  userId: number;
  type:
    | 'potential_match'
    | 'high_confidence_match'
    | 'verification_requested'
    | 'verification_completed'
    | 'new_message'
    | 'recovery_accepted'
    | 'recovery_updated'
    | 'item_recovered'
    | 'admin_alert';
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: number;
  deduplicate?: boolean;
}

export function createNotification(params: NotifyParams): number | null {
  const db = getDb();

  if (params.deduplicate && params.relatedEntityType && params.relatedEntityId !== undefined) {
    const existing = db
      .prepare(
        `SELECT id FROM notifications
         WHERE user_id = ? AND type = ? AND related_entity_type = ? AND related_entity_id = ?`
      )
      .get(params.userId, params.type, params.relatedEntityType, params.relatedEntityId) as
      | { id: number }
      | undefined;
    if (existing) return null;
  }

  const user = db
    .prepare(
      `SELECT preferred_notification_method, email_notifications, sms_notifications, whatsapp_notifications, email, phone
       FROM users WHERE id = ?`
    )
    .get(params.userId) as
    | {
        preferred_notification_method: string;
        email_notifications: number;
        sms_notifications: number;
        whatsapp_notifications: number;
        email: string;
        phone: string;
      }
    | undefined;

  const channel = user?.preferred_notification_method || 'in_app';
  const deliveryStatus =
    channel === 'in_app'
      ? 'delivered'
      : process.env.SMTP_HOST || process.env.TWILIO_ACCOUNT_SID
      ? 'dispatched'
      : 'delivered_in_app_fallback';

  const result = db
    .prepare(
      `INSERT INTO notifications
       (user_id, type, title, message, channel, delivery_status, related_entity_type, related_entity_id, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      params.userId,
      params.type,
      params.title,
      params.message,
      channel,
      deliveryStatus,
      params.relatedEntityType || '',
      params.relatedEntityId ?? null
    );

  return Number(result.lastInsertRowid);
}

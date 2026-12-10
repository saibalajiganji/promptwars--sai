import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthedRequest, optionalAuth, requireAuth } from '../auth.js';
import { approximateCoordinate, ITEM_CATEGORIES, POSSESSION_STATUSES } from '../constants.js';
import { imageUpload } from '../middleware/upload.js';
import { analyzeImageFile } from '../ai/vision.js';
import { extractItemFeatures, generateTextEmbedding } from '../ai/nlp.js';
import { haversineDistanceKm } from '../ai/geoTime.js';
import { runNewFoundItemWorkflow, runNewLostItemWorkflow } from '../ai/agentWorkflows.js';
import { getCampusConfig } from './public.js';

const router = Router();

const lostItemSchema = z.object({
  item_name: z.string().trim().min(2).max(140),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(10, 'Please provide a detailed description (at least 10 characters)').max(3000),
  date_lost: z.string().trim().min(4),
  time_lost: z.string().trim().optional().default('12:00'),
  last_known_location: z.string().trim().min(2).max(240),
  city: z.string().trim().max(100).optional().default(''),
  area: z.string().trim().min(2, 'Please select or enter a campus zone/building').max(120),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  brand_model: z.string().trim().max(120).optional().default(''),
  colour: z.string().trim().min(2).max(60),
  distinguishing_marks: z.string().trim().max(500).optional().default(''),
  identifying_characteristics: z.string().trim().max(600).optional().default(''),
  confidential_details: z.string().trim().max(600).optional().default(''),
  reward_info: z.string().trim().max(200).optional().default(''),
});

const foundItemSchema = z.object({
  item_name: z.string().trim().min(2).max(140),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(10, 'Please describe the found item (at least 10 characters)').max(3000),
  date_found: z.string().trim().min(4),
  time_found: z.string().trim().optional().default('12:00'),
  location_found: z.string().trim().min(2).max(240),
  city: z.string().trim().max(100).optional().default(''),
  area: z.string().trim().min(2, 'Please select or enter a campus zone/building').max(120),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  colour: z.string().trim().min(2).max(60),
  brand_model: z.string().trim().max(120).optional().default(''),
  visible_characteristics: z.string().trim().max(600).optional().default(''),
  possession_status: z.enum(POSSESSION_STATUSES).optional().default('With Finder (Student / Staff)'),
  preferred_handover_location: z.string().trim().min(2).max(240),
  confidential_notes: z.string().trim().max(600).optional().default(''),
});

function parseTimestampMs(dateStr: string, timeStr: string): number {
  const combined = `${dateStr}T${timeStr || '12:00'}:00`;
  const parsed = Date.parse(combined);
  if (!Number.isNaN(parsed)) return parsed;
  const dateOnly = Date.parse(dateStr);
  return Number.isNaN(dateOnly) ? Date.now() : dateOnly;
}

function getImagesFor(itemType: 'lost' | 'found', itemId: number) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, file_path, original_name, ai_vision_summary, ai_tags, ai_dominant_colors
       FROM item_images WHERE item_type = ? AND item_id = ?`
    )
    .all(itemType, itemId);
}

function sanitizePublicLostItem(row: Record<string, unknown>, includePrivate = false) {
  const base = {
    id: row.id,
    type: 'lost' as const,
    user_id: includePrivate ? row.user_id : undefined,
    item_name: row.item_name,
    category: row.category,
    description: row.description,
    date_lost: row.date_lost,
    time_lost: row.time_lost,
    lost_timestamp: row.lost_timestamp,
    area: row.area,
    city: row.city,
    approx_latitude: row.approx_latitude,
    approx_longitude: row.approx_longitude,
    brand_model: row.brand_model,
    colour: row.colour,
    distinguishing_marks: includePrivate ? row.distinguishing_marks : undefined,
    identifying_characteristics: row.identifying_characteristics,
    reward_info: row.reward_info,
    status: row.status,
    is_demo: Boolean(row.is_demo),
    created_at: row.created_at,
    images: getImagesFor('lost', Number(row.id)),
  };
  if (includePrivate) {
    return {
      ...base,
      last_known_location: row.last_known_location,
      latitude: row.latitude,
      longitude: row.longitude,
      confidential_details: row.confidential_details,
    };
  }
  return base;
}

function sanitizePublicFoundItem(row: Record<string, unknown>, includePrivate = false) {
  const base = {
    id: row.id,
    type: 'found' as const,
    user_id: includePrivate ? row.user_id : undefined,
    item_name: row.item_name,
    category: row.category,
    description: row.description,
    date_found: row.date_found,
    time_found: row.time_found,
    found_timestamp: row.found_timestamp,
    area: row.area,
    city: row.city,
    approx_latitude: row.approx_latitude,
    approx_longitude: row.approx_longitude,
    colour: row.colour,
    brand_model: row.brand_model,
    visible_characteristics: row.visible_characteristics,
    possession_status: row.possession_status,
    preferred_handover_location: includePrivate ? row.preferred_handover_location : undefined,
    status: row.status,
    is_demo: Boolean(row.is_demo),
    created_at: row.created_at,
    images: getImagesFor('found', Number(row.id)),
  };
  if (includePrivate) {
    return {
      ...base,
      location_found: row.location_found,
      latitude: row.latitude,
      longitude: row.longitude,
      confidential_notes: row.confidential_notes,
    };
  }
  return base;
}

router.post('/lost', requireAuth, imageUpload.array('images', 5), async (req: AuthedRequest, res) => {
  const parsed = lostItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lost item report data' });
    return;
  }

  const d = parsed.data;
  const campus = getCampusConfig();
  const campusCity = d.city.trim() || campus.campusName;

  let lat = d.latitude ?? null;
  let lng = d.longitude ?? null;
  if (lat === null || lng === null) {
    const matchedZone = campus.zones.find((z: { name: string }) => z.name.toLowerCase() === d.area.toLowerCase());
    if (matchedZone) {
      lat = matchedZone.latitude;
      lng = matchedZone.longitude;
    }
  } else {
    const distFromCampus = haversineDistanceKm(campus.centerLat, campus.centerLng, lat, lng);
    if (distFromCampus !== null && distFromCampus > campus.geofenceRadiusKm) {
      res.status(400).json({
        error: `Selected map point is ${distFromCampus} km from ${campus.campusName}. FINDIT AI only accepts items lost within campus (${campus.geofenceRadiusKm} km geofence).`,
      });
      return;
    }
  }

  const db = getDb();
  const ts = parseTimestampMs(d.date_lost, d.time_lost);
  const approxLat = approximateCoordinate(lat);
  const approxLng = approximateCoordinate(lng);

  const features = extractItemFeatures({
    itemName: d.item_name,
    category: d.category,
    description: d.description,
    brandModel: d.brand_model,
    colour: d.colour,
    marks: `${d.distinguishing_marks} ${d.identifying_characteristics}`,
  });

  const embedding = await generateTextEmbedding(
    `${d.item_name} ${d.category} ${d.brand_model} ${d.colour} ${d.description} ${d.distinguishing_marks} ${d.identifying_characteristics}`
  );

  const ins = db
    .prepare(
      `INSERT INTO lost_items (
        user_id, item_name, category, description, date_lost, time_lost, lost_timestamp,
        last_known_location, city, area, latitude, longitude, approx_latitude, approx_longitude,
        brand_model, colour, distinguishing_marks, identifying_characteristics, confidential_details,
        reward_info, status, ai_extracted_features, ai_embedding
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?)`
    )
    .run(
      req.user!.id,
      d.item_name,
      d.category,
      d.description,
      d.date_lost,
      d.time_lost,
      ts,
      d.last_known_location,
      campusCity,
      d.area,
      lat,
      lng,
      approxLat,
      approxLng,
      d.brand_model,
      d.colour,
      d.distinguishing_marks,
      d.identifying_characteristics,
      d.confidential_details,
      d.reward_info,
      JSON.stringify(features),
      JSON.stringify(embedding)
    );

  const lostItemId = Number(ins.lastInsertRowid);
  const files = (req.files as Express.Multer.File[]) || [];

  for (const file of files) {
    const analysis = await analyzeImageFile(file.path, file.mimetype, {
      itemName: d.item_name,
      category: d.category,
      colour: d.colour,
      brandModel: d.brand_model,
    });
    db.prepare(
      `INSERT INTO item_images (
        item_type, item_id, file_path, original_name, mime_type, size_bytes,
        ai_vision_summary, ai_tags, ai_dominant_colors, ai_embedding
      ) VALUES ('lost', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      lostItemId,
      `/uploads/${file.filename}`,
      file.originalname,
      file.mimetype,
      file.size,
      analysis.visionSummary,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.dominantColors),
      JSON.stringify(analysis.embedding)
    );
  }

  const matches = runNewLostItemWorkflow(lostItemId);
  const savedItem = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(lostItemId) as Record<string, unknown>;

  res.status(201).json({
    item: sanitizePublicLostItem(savedItem, true),
    matchesDiscovered: matches,
  });
});

router.post('/found', requireAuth, imageUpload.array('images', 5), async (req: AuthedRequest, res) => {
  const parsed = foundItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid found item report data' });
    return;
  }

  const d = parsed.data;
  const campus = getCampusConfig();
  const campusCity = d.city.trim() || campus.campusName;

  let lat = d.latitude ?? null;
  let lng = d.longitude ?? null;
  if (lat === null || lng === null) {
    const matchedZone = campus.zones.find((z: { name: string }) => z.name.toLowerCase() === d.area.toLowerCase());
    if (matchedZone) {
      lat = matchedZone.latitude;
      lng = matchedZone.longitude;
    }
  } else {
    const distFromCampus = haversineDistanceKm(campus.centerLat, campus.centerLng, lat, lng);
    if (distFromCampus !== null && distFromCampus > campus.geofenceRadiusKm) {
      res.status(400).json({
        error: `Selected map point is ${distFromCampus} km from ${campus.campusName}. FINDIT AI only accepts items found within campus (${campus.geofenceRadiusKm} km geofence).`,
      });
      return;
    }
  }

  const db = getDb();
  const ts = parseTimestampMs(d.date_found, d.time_found);
  const approxLat = approximateCoordinate(lat);
  const approxLng = approximateCoordinate(lng);

  const features = extractItemFeatures({
    itemName: d.item_name,
    category: d.category,
    description: d.description,
    brandModel: d.brand_model,
    colour: d.colour,
    marks: d.visible_characteristics,
  });

  const embedding = await generateTextEmbedding(
    `${d.item_name} ${d.category} ${d.brand_model} ${d.colour} ${d.description} ${d.visible_characteristics}`
  );

  const ins = db
    .prepare(
      `INSERT INTO found_items (
        user_id, item_name, category, description, date_found, time_found, found_timestamp,
        location_found, city, area, latitude, longitude, approx_latitude, approx_longitude,
        colour, brand_model, visible_characteristics, possession_status, preferred_handover_location,
        confidential_notes, status, ai_extracted_features, ai_embedding
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?)`
    )
    .run(
      req.user!.id,
      d.item_name,
      d.category,
      d.description,
      d.date_found,
      d.time_found,
      ts,
      d.location_found,
      campusCity,
      d.area,
      lat,
      lng,
      approxLat,
      approxLng,
      d.colour,
      d.brand_model,
      d.visible_characteristics,
      d.possession_status,
      d.preferred_handover_location,
      d.confidential_notes,
      JSON.stringify(features),
      JSON.stringify(embedding)
    );

  const foundItemId = Number(ins.lastInsertRowid);
  const files = (req.files as Express.Multer.File[]) || [];

  for (const file of files) {
    const analysis = await analyzeImageFile(file.path, file.mimetype, {
      itemName: d.item_name,
      category: d.category,
      colour: d.colour,
      brandModel: d.brand_model,
    });
    db.prepare(
      `INSERT INTO item_images (
        item_type, item_id, file_path, original_name, mime_type, size_bytes,
        ai_vision_summary, ai_tags, ai_dominant_colors, ai_embedding
      ) VALUES ('found', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      foundItemId,
      `/uploads/${file.filename}`,
      file.originalname,
      file.mimetype,
      file.size,
      analysis.visionSummary,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.dominantColors),
      JSON.stringify(analysis.embedding)
    );
  }

  const matches = runNewFoundItemWorkflow(foundItemId);
  const savedItem = db.prepare('SELECT * FROM found_items WHERE id = ?').get(foundItemId) as Record<string, unknown>;

  res.status(201).json({
    item: sanitizePublicFoundItem(savedItem, true),
    matchesDiscovered: matches,
  });
});

router.get('/search', optionalAuth, (req: AuthedRequest, res) => {
  const {
    q = '',
    type = 'all',
    category = '',
    location = '',
    dateFrom = '',
    dateTo = '',
    status = '',
    sort = 'newest',
    lat,
    lng,
  } = req.query as Record<string, string>;

  const db = getDb();
  const qLower = q.trim().toLowerCase();
  const locLower = location.trim().toLowerCase();
  const refLat = lat ? Number(lat) : null;
  const refLng = lng ? Number(lng) : null;

  const results: Array<Record<string, unknown>> = [];

  const getTopMatchScore = (itemType: 'lost' | 'found', id: number): number => {
    const col = itemType === 'lost' ? 'lost_item_id' : 'found_item_id';
    const row = db
      .prepare(`SELECT MAX(overall_score) as top_score FROM ai_matches WHERE ${col} = ?`)
      .get(id) as { top_score: number | null } | undefined;
    return row?.top_score ?? 0;
  };

  if (type === 'all' || type === 'lost') {
    const rows = db.prepare('SELECT * FROM lost_items WHERE is_removed = 0').all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      if (category && r.category !== category) continue;
      if (status && r.status !== status) continue;
      if (dateFrom && String(r.date_lost) < dateFrom) continue;
      if (dateTo && String(r.date_lost) > dateTo) continue;
      if (locLower) {
        const locHay = `${r.city} ${r.area}`.toLowerCase();
        if (!locHay.includes(locLower)) continue;
      }
      if (qLower) {
        const hay = `${r.item_name} ${r.description} ${r.brand_model} ${r.colour} ${r.area} ${r.city}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      const distanceKm = haversineDistanceKm(refLat, refLng, r.approx_latitude as number, r.approx_longitude as number);
      results.push({
        ...sanitizePublicLostItem(r, false),
        date: r.date_lost,
        top_match_score: getTopMatchScore('lost', Number(r.id)),
        distance_km: distanceKm,
      });
    }
  }

  if (type === 'all' || type === 'found') {
    const rows = db.prepare('SELECT * FROM found_items WHERE is_removed = 0').all() as Array<Record<string, unknown>>;
    for (const r of rows) {
      if (category && r.category !== category) continue;
      if (status && r.status !== status) continue;
      if (dateFrom && String(r.date_found) < dateFrom) continue;
      if (dateTo && String(r.date_found) > dateTo) continue;
      if (locLower) {
        const locHay = `${r.city} ${r.area}`.toLowerCase();
        if (!locHay.includes(locLower)) continue;
      }
      if (qLower) {
        const hay = `${r.item_name} ${r.description} ${r.brand_model} ${r.colour} ${r.area} ${r.city}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      const distanceKm = haversineDistanceKm(refLat, refLng, r.approx_latitude as number, r.approx_longitude as number);
      results.push({
        ...sanitizePublicFoundItem(r, false),
        date: r.date_found,
        top_match_score: getTopMatchScore('found', Number(r.id)),
        distance_km: distanceKm,
      });
    }
  }

  if (sort === 'confidence') {
    results.sort((a, b) => Number(b.top_match_score || 0) - Number(a.top_match_score || 0));
  } else if (sort === 'nearest' && refLat !== null && refLng !== null) {
    results.sort((a, b) => {
      const da = a.distance_km === null || a.distance_km === undefined ? 99999 : Number(a.distance_km);
      const dbDist = b.distance_km === null || b.distance_km === undefined ? 99999 : Number(b.distance_km);
      return da - dbDist;
    });
  } else {
    results.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }

  res.json({ items: results });
});

router.get('/map', (_req, res) => {
  const db = getDb();
  const lostRows = db
    .prepare(
      `SELECT id, item_name, category, city, area, approx_latitude, approx_longitude, date_lost, status, colour, is_demo
       FROM lost_items WHERE is_removed = 0 AND approx_latitude IS NOT NULL AND approx_longitude IS NOT NULL`
    )
    .all() as Array<Record<string, unknown>>;

  const foundRows = db
    .prepare(
      `SELECT id, item_name, category, city, area, approx_latitude, approx_longitude, date_found, status, colour, is_demo
       FROM found_items WHERE is_removed = 0 AND approx_latitude IS NOT NULL AND approx_longitude IS NOT NULL`
    )
    .all() as Array<Record<string, unknown>>;

  const locationMatches = db
    .prepare(
      `SELECT m.id, m.overall_score, m.confidence_label, m.location_score,
              l.item_name AS lost_name, l.area AS lost_area, l.approx_latitude AS lost_lat, l.approx_longitude AS lost_lng,
              f.item_name AS found_name, f.area AS found_area, f.approx_latitude AS found_lat, f.approx_longitude AS found_lng
       FROM ai_matches m
       JOIN lost_items l ON l.id = m.lost_item_id
       JOIN found_items f ON f.id = m.found_item_id
       WHERE l.is_removed = 0 AND f.is_removed = 0 AND m.location_score >= 60
       ORDER BY m.overall_score DESC LIMIT 20`
    )
    .all();

  res.json({
    pins: [
      ...lostRows.map((r) => ({ ...r, type: 'lost', date: r.date_lost, images: getImagesFor('lost', Number(r.id)) })),
      ...foundRows.map((r) => ({ ...r, type: 'found', date: r.date_found, images: getImagesFor('found', Number(r.id)) })),
    ],
    locationMatches,
  });
});

router.get('/my', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lost = db
    .prepare('SELECT * FROM lost_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC')
    .all(req.user!.id)
    .map((r) => sanitizePublicLostItem(r as Record<string, unknown>, true));

  const found = db
    .prepare('SELECT * FROM found_items WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC')
    .all(req.user!.id)
    .map((r) => sanitizePublicFoundItem(r as Record<string, unknown>, true));

  res.json({ lost, found });
});

router.get('/:type/:id', optionalAuth, (req: AuthedRequest, res) => {
  const { type, id } = req.params;
  const db = getDb();
  if (type === 'lost') {
    const row = db.prepare('SELECT * FROM lost_items WHERE id = ? AND is_removed = 0').get(Number(id)) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Lost item report not found' });
      return;
    }
    const isPrivileged = req.user && (req.user.id === Number(row.user_id) || req.user.role === 'admin');
    res.json({ item: sanitizePublicLostItem(row, Boolean(isPrivileged)) });
    return;
  }
  if (type === 'found') {
    const row = db.prepare('SELECT * FROM found_items WHERE id = ? AND is_removed = 0').get(Number(id)) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Found item report not found' });
      return;
    }
    const isPrivileged = req.user && (req.user.id === Number(row.user_id) || req.user.role === 'admin');
    res.json({ item: sanitizePublicFoundItem(row, Boolean(isPrivileged)) });
    return;
  }
  res.status(400).json({ error: 'Invalid item type' });
});

router.delete('/:type/:id', requireAuth, (req: AuthedRequest, res) => {
  const { type, id } = req.params;
  const table = type === 'lost' ? 'lost_items' : type === 'found' ? 'found_items' : null;
  if (!table) {
    res.status(400).json({ error: 'Invalid item type' });
    return;
  }

  const db = getDb();
  const row = db.prepare(`SELECT id, user_id FROM ${table} WHERE id = ?`).get(Number(id)) as
    | { id: number; user_id: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to delete this report' });
    return;
  }

  db.prepare(`UPDATE ${table} SET is_removed = 1, status = 'removed', updated_at = datetime('now') WHERE id = ?`).run(
    row.id
  );
  res.json({ message: 'Report deleted successfully' });
});

export default router;

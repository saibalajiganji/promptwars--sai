import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { fileURLToPath } from 'node:url';
import { getDb } from './database.js';
import { hashPassword } from '../auth.js';
import { computeSemanticEmbedding, extractItemFeatures } from '../ai/nlp.js';
import { approximateCoordinate } from '../constants.js';
import { analyzeImageFile } from '../ai/vision.js';
import { runNewFoundItemWorkflow, runNewLostItemWorkflow } from '../ai/agentWorkflows.js';
import { UPLOADS_DIR } from '../middleware/upload.js';

const __filename = fileURLToPath(import.meta.url);

function createDemoPng(filename: string, bg: [number, number, number], accent: [number, number, number]): string {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filePath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    const png = new PNG({ width: 160, height: 120 });
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        const idx = (png.width * y + x) << 2;
        const inCenter = x > 35 && x < 125 && y > 22 && y < 98;
        const c = inCenter ? accent : bg;
        png.data[idx] = c[0];
        png.data[idx + 1] = c[1];
        png.data[idx + 2] = c[2];
        png.data[idx + 3] = 255;
      }
    }
    fs.writeFileSync(filePath, PNG.sync.write(png));
  }
  return filePath;
}

export async function seedDemoDataIfEmpty(): Promise<void> {
  const db = getDb();
  const userCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
  if (userCount > 0) return;

  // Demo users
  const adminPw = hashPassword('Admin123!');
  const userPw = hashPassword('Demo123!');

  const adminId = Number(
    db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, phone, role, preferred_notification_method)
         VALUES ('Elena Vance (Admin)', 'admin@findit.ai', ?, '+1-555-0100', 'admin', 'in_app')`
      )
      .run(adminPw).lastInsertRowid
  );

  const ownerId = Number(
    db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, phone, role, preferred_notification_method)
         VALUES ('Aarav Mehta', 'aarav@demo.findit.ai', ?, '+1-555-0142', 'user', 'in_app')`
      )
      .run(userPw).lastInsertRowid
  );

  const finderId = Number(
    db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, phone, role, preferred_notification_method)
         VALUES ('Maya Lin', 'maya@demo.findit.ai', ?, '+1-555-0198', 'user', 'email')`
      )
      .run(userPw).lastInsertRowid
  );

  const now = Date.now();
  const hour = 3600 * 1000;

  // Demo Lost Items (On-Campus Only)
  const lostSeed = [
    {
      user_id: ownerId,
      item_name: 'iPhone 15 Pro (Midnight Titanium)',
      category: 'Mobile Phones',
      description: 'Lost my midnight black iPhone 15 Pro inside a slim navy MagSafe case near Central Library 2nd floor reading desks.',
      date_lost: '2026-12-08',
      time_lost: '17:30',
      lost_timestamp: now - 40 * hour,
      last_known_location: 'Central Library 2nd Floor Quiet Study Desk 14',
      city: 'Main University Campus',
      area: 'Central Library',
      latitude: 12.9724,
      longitude: 77.5942,
      brand_model: 'Apple iPhone 15 Pro',
      colour: 'Black',
      distinguishing_marks: 'Tiny diagonal hairline scratch near bottom speaker grille and blue mountain sticker inside case',
      identifying_characteristics: 'Navy MagSafe silicone case with camera bump guard',
      confidential_details: 'Lock screen wallpaper shows golden retriever puppy; last 4 digits of IMEI 8492',
      reward_info: 'Campus coffee treat offered',
      imgFile: 'demo-lost-iphone.png',
      bg: [22, 34, 64] as [number, number, number],
      accent: [18, 20, 26] as [number, number, number],
    },
    {
      user_id: ownerId,
      item_name: 'Brown Leather Wallet & Student ID',
      category: 'Wallets and Purses',
      description: 'Classic chestnut brown leather bifold wallet misplaced near Student Union & Cafeteria outdoor tables.',
      date_lost: '2026-12-07',
      time_lost: '11:15',
      lost_timestamp: now - 70 * hour,
      last_known_location: 'Student Union Cafeteria West Table 4',
      city: 'Main University Campus',
      area: 'Student Union & Cafeteria',
      latitude: 12.9709,
      longitude: 77.5945,
      brand_model: 'Fossil Derrick',
      colour: 'Brown',
      distinguishing_marks: 'Embossed initials A.M. on bottom right corner',
      identifying_characteristics: 'Contains campus library card and meal pass',
      confidential_details: 'Contains green gym membership card and 3 store loyalty cards',
      reward_info: '',
      imgFile: 'demo-lost-wallet.png',
      bg: [230, 224, 215] as [number, number, number],
      accent: [120, 72, 40] as [number, number, number],
    },
    {
      user_id: finderId,
      item_name: 'Silver Sony WH-1000XM5 Headphones',
      category: 'Electronics & Chargers',
      description: 'Matte silver wireless noise-cancelling headphones in a grey fabric travel zip case left in Engineering Lab.',
      date_lost: '2026-12-05',
      time_lost: '15:00',
      lost_timestamp: now - 115 * hour,
      last_known_location: 'Engineering & CS Wing Lab 302',
      city: 'Main University Campus',
      area: 'Engineering & CS Wing',
      latitude: 12.9731,
      longitude: 77.5961,
      brand_model: 'Sony WH-1000XM5',
      colour: 'Silver',
      distinguishing_marks: 'Small teal cable tie clipped to USB-C charging cord',
      identifying_characteristics: 'Grey molded travel pouch',
      confidential_details: 'Bluetooth device name is "Maya Studio XM5"',
      reward_info: 'Cafeteria voucher gratitude',
      imgFile: 'demo-lost-headphones.png',
      bg: [236, 240, 246] as [number, number, number],
      accent: [182, 188, 198] as [number, number, number],
    },
  ];

  const lostIds: number[] = [];
  for (const item of lostSeed) {
    const features = extractItemFeatures({
      itemName: item.item_name,
      category: item.category,
      description: item.description,
      brandModel: item.brand_model,
      colour: item.colour,
      marks: `${item.distinguishing_marks} ${item.identifying_characteristics}`,
    });
    const emb = computeSemanticEmbedding(
      `${item.item_name} ${item.category} ${item.brand_model} ${item.colour} ${item.description} ${item.distinguishing_marks}`
    );

    const id = Number(
      db
        .prepare(
          `INSERT INTO lost_items (
            user_id, item_name, category, description, date_lost, time_lost, lost_timestamp,
            last_known_location, city, area, latitude, longitude, approx_latitude, approx_longitude,
            brand_model, colour, distinguishing_marks, identifying_characteristics, confidential_details,
            reward_info, status, ai_extracted_features, ai_embedding, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?, 1)`
        )
        .run(
          item.user_id,
          item.item_name,
          item.category,
          item.description,
          item.date_lost,
          item.time_lost,
          item.lost_timestamp,
          item.last_known_location,
          item.city,
          item.area,
          item.latitude,
          item.longitude,
          approximateCoordinate(item.latitude),
          approximateCoordinate(item.longitude),
          item.brand_model,
          item.colour,
          item.distinguishing_marks,
          item.identifying_characteristics,
          item.confidential_details,
          item.reward_info,
          JSON.stringify(features),
          JSON.stringify(emb)
        ).lastInsertRowid
    );
    lostIds.push(id);

    const pngPath = createDemoPng(item.imgFile, item.bg, item.accent);
    const analysis = await analyzeImageFile(pngPath, 'image/png', {
      itemName: item.item_name,
      category: item.category,
      colour: item.colour,
      brandModel: item.brand_model,
    });
    db.prepare(
      `INSERT INTO item_images (item_type, item_id, file_path, original_name, mime_type, size_bytes, ai_vision_summary, ai_tags, ai_dominant_colors, ai_embedding)
       VALUES ('lost', ?, ?, ?, 'image/png', 1024, ?, ?, ?, ?)`
    ).run(
      id,
      `/uploads/${item.imgFile}`,
      item.imgFile,
      analysis.visionSummary,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.dominantColors),
      JSON.stringify(analysis.embedding)
    );
  }

  // Demo Found Items (On-Campus Only)
  const foundSeed = [
    {
      user_id: finderId,
      item_name: 'Apple Smartphone in Navy Silicone Case',
      category: 'Mobile Phones',
      description: 'Found a black iPhone Pro model inside a navy MagSafe case at Central Library 2nd floor study area.',
      date_found: '2026-12-08',
      time_found: '18:20',
      found_timestamp: now - 39 * hour,
      location_found: 'Central Library 2nd Floor Study Carrel',
      city: 'Main University Campus',
      area: 'Central Library',
      latitude: 12.9725,
      longitude: 77.5943,
      colour: 'Black',
      brand_model: 'Apple iPhone',
      visible_characteristics: 'Dark navy protective case, small scuff near bottom edge',
      possession_status: 'Left at Central Library Helpdesk',
      preferred_handover_location: 'Central Library Front Helpdesk',
      confidential_notes: 'Deposited with head librarian at front desk',
      imgFile: 'demo-found-iphone.png',
      bg: [20, 36, 70] as [number, number, number],
      accent: [18, 22, 28] as [number, number, number],
    },
    {
      user_id: ownerId,
      item_name: 'Silver Over-Ear Wireless Headphones in Grey Case',
      category: 'Electronics & Chargers',
      description: 'Found silver Sony wireless headphones inside a grey fabric zip pouch left in CS Lab 302.',
      date_found: '2026-12-05',
      time_found: '16:10',
      found_timestamp: now - 114 * hour,
      location_found: 'Engineering & CS Wing Lab 302',
      city: 'Main University Campus',
      area: 'Engineering & CS Wing',
      latitude: 12.973,
      longitude: 77.596,
      colour: 'Silver',
      brand_model: 'Sony WH-1000XM5',
      visible_characteristics: 'Grey fabric case with a small teal clip inside',
      possession_status: 'With Department Office / Lab Desk',
      preferred_handover_location: 'CSE Department Office',
      confidential_notes: 'Kept with lab coordinator',
      imgFile: 'demo-found-headphones.png',
      bg: [232, 238, 245] as [number, number, number],
      accent: [180, 186, 195] as [number, number, number],
    },
  ];

  const foundIds: number[] = [];
  for (const item of foundSeed) {
    const features = extractItemFeatures({
      itemName: item.item_name,
      category: item.category,
      description: item.description,
      brandModel: item.brand_model,
      colour: item.colour,
      marks: item.visible_characteristics,
    });
    const emb = computeSemanticEmbedding(
      `${item.item_name} ${item.category} ${item.brand_model} ${item.colour} ${item.description} ${item.visible_characteristics}`
    );

    const id = Number(
      db
        .prepare(
          `INSERT INTO found_items (
            user_id, item_name, category, description, date_found, time_found, found_timestamp,
            location_found, city, area, latitude, longitude, approx_latitude, approx_longitude,
            colour, brand_model, visible_characteristics, possession_status, preferred_handover_location,
            confidential_notes, status, ai_extracted_features, ai_embedding, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?, 1)`
        )
        .run(
          item.user_id,
          item.item_name,
          item.category,
          item.description,
          item.date_found,
          item.time_found,
          item.found_timestamp,
          item.location_found,
          item.city,
          item.area,
          item.latitude,
          item.longitude,
          approximateCoordinate(item.latitude),
          approximateCoordinate(item.longitude),
          item.colour,
          item.brand_model,
          item.visible_characteristics,
          item.possession_status,
          item.preferred_handover_location,
          item.confidential_notes,
          JSON.stringify(features),
          JSON.stringify(emb)
        ).lastInsertRowid
    );
    foundIds.push(id);

    const pngPath = createDemoPng(item.imgFile, item.bg, item.accent);
    const analysis = await analyzeImageFile(pngPath, 'image/png', {
      itemName: item.item_name,
      category: item.category,
      colour: item.colour,
      brandModel: item.brand_model,
    });
    db.prepare(
      `INSERT INTO item_images (item_type, item_id, file_path, original_name, mime_type, size_bytes, ai_vision_summary, ai_tags, ai_dominant_colors, ai_embedding)
       VALUES ('found', ?, ?, ?, 'image/png', 1024, ?, ?, ?, ?)`
    ).run(
      id,
      `/uploads/${item.imgFile}`,
      item.imgFile,
      analysis.visionSummary,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.dominantColors),
      JSON.stringify(analysis.embedding)
    );
  }

  // Trigger real AI workflows on seeded items
  for (const lid of lostIds) runNewLostItemWorkflow(lid);
  for (const fid of foundIds) runNewFoundItemWorkflow(fid);

  // Mark the Sony Headphones match as a completed demo recovery story
  const headphoneMatch = db
    .prepare(
      `SELECT id FROM ai_matches WHERE lost_item_id = ? AND found_item_id = ?`
    )
    .get(lostIds[2], foundIds[1]) as { id: number } | undefined;

  if (headphoneMatch) {
    db.prepare(`UPDATE ai_matches SET status = 'recovered', owner_decision = 'accepted', finder_decision = 'accepted' WHERE id = ?`).run(
      headphoneMatch.id
    );
    db.prepare(
      `INSERT INTO verification_sessions (match_id, claimant_user_id, status, attempts_used, max_attempts, current_question_index)
       VALUES (?, ?, 'Verification Passed', 2, 5, 1)`
    ).run(headphoneMatch.id, finderId);

    const recId = Number(
      db
        .prepare(
          `INSERT INTO recovery_requests (
            match_id, requester_user_id, current_stage, stage_label,
            suggested_handover_location, scheduled_datetime,
            owner_confirmed_handover, finder_confirmed_handover,
            owner_feedback, finder_feedback
          ) VALUES (?, ?, 9, 'Case Closed', 'CSE Department Office', '2026-12-06 11:00', 1, 1,
            'Demo Story: AI matched my headphones in the CS Lab within minutes and kept my details safe!',
            'Demo Story: Easy handover at the CSE department desk.')`
        )
        .run(headphoneMatch.id, finderId).lastInsertRowid
    );

    db.prepare(
      `INSERT INTO recovery_history (recovery_id, match_id, stage_number, stage_label, actor_user_id, actor_type, notes)
       VALUES (?, ?, 8, 'Item Recovered', ?, 'user', 'Demo recovery completed and verified by both parties.')`
    ).run(recId, headphoneMatch.id, adminId);
    db.prepare(`UPDATE lost_items SET status = 'recovered' WHERE id = ?`).run(lostIds[2]);
    db.prepare(`UPDATE found_items SET status = 'recovered' WHERE id = ?`).run(foundIds[1]);
  }
}

const isDirectSeed = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectSeed) {
  seedDemoDataIfEmpty().then(() => {
    console.log('FINDIT AI demo data ready.');
  });
}

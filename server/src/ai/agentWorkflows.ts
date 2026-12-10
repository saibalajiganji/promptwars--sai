import { getDb } from '../db/database.js';
import { HIGH_VALUE_CATEGORIES } from '../constants.js';
import { createNotification } from '../services/notifications.js';
import { evaluateMatchPair, FoundItemRow, getMatchingWeights, LostItemRow } from './matchingEngine.js';
import { evaluateVerificationAnswer } from './nlp.js';
import { StoredImageMeta } from './vision.js';

function logAgentAction(
  workflowName: string,
  triggerEvent: string,
  entityType: string,
  entityId: number,
  summary: string,
  details: Record<string, unknown> = {}
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO ai_agent_logs (workflow_name, trigger_event, entity_type, entity_id, summary, details_json, status)
     VALUES (?, ?, ?, ?, ?, ?, 'completed')`
  ).run(workflowName, triggerEvent, entityType, entityId, summary, JSON.stringify(details));
}

function getItemImages(itemType: 'lost' | 'found', itemId: number): StoredImageMeta[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT ai_vision_summary, ai_tags, ai_dominant_colors, ai_embedding
       FROM item_images WHERE item_type = ? AND item_id = ?`
    )
    .all(itemType, itemId) as StoredImageMeta[];
}

function upsertMatchRecord(
  lost: LostItemRow,
  found: FoundItemRow,
  lostImgs: StoredImageMeta[],
  foundImgs: StoredImageMeta[]
): { matchId: number; overallScore: number; confidenceLabel: string; isNew: boolean } | null {
  const db = getDb();
  const weights = getMatchingWeights();
  const evaluation = evaluateMatchPair(lost, found, lostImgs, foundImgs, weights);

  // Store matches with meaningful similarity (>= 40)
  if (evaluation.overall_score < 40) {
    return null;
  }

  const existing = db
    .prepare('SELECT id, status FROM ai_matches WHERE lost_item_id = ? AND found_item_id = ?')
    .get(lost.id, found.id) as { id: number; status: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE ai_matches
       SET overall_score = ?, confidence_label = ?, image_score = ?, description_score = ?,
           location_score = ?, timestamp_score = ?, category_score = ?, weights_json = ?,
           ai_explanation = ?, matching_highlights_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      evaluation.overall_score,
      evaluation.confidence_label,
      evaluation.image_score,
      evaluation.description_score,
      evaluation.location_score,
      evaluation.timestamp_score,
      evaluation.category_score,
      JSON.stringify(evaluation.weights),
      evaluation.ai_explanation,
      JSON.stringify(evaluation.matching_highlights),
      existing.id
    );
    return {
      matchId: existing.id,
      overallScore: evaluation.overall_score,
      confidenceLabel: evaluation.confidence_label,
      isNew: false,
    };
  }

  const ins = db
    .prepare(
      `INSERT INTO ai_matches (
        lost_item_id, found_item_id, overall_score, confidence_label,
        image_score, description_score, location_score, timestamp_score, category_score,
        weights_json, ai_explanation, matching_highlights_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'discovered')`
    )
    .run(
      lost.id,
      found.id,
      evaluation.overall_score,
      evaluation.confidence_label,
      evaluation.image_score,
      evaluation.description_score,
      evaluation.location_score,
      evaluation.timestamp_score,
      evaluation.category_score,
      JSON.stringify(evaluation.weights),
      evaluation.ai_explanation,
      JSON.stringify(evaluation.matching_highlights)
    );

  return {
    matchId: Number(ins.lastInsertRowid),
    overallScore: evaluation.overall_score,
    confidenceLabel: evaluation.confidence_label,
    isNew: true,
  };
}

function notifyMatchParticipants(
  matchId: number,
  lost: LostItemRow,
  found: FoundItemRow,
  score: number,
  confidenceLabel: string
): void {
  const isHigh = score >= 75;
  const notifType = isHigh ? 'high_confidence_match' : 'potential_match';
  const prefix = isHigh ? 'High-Confidence AI Match' : 'Potential AI Match';

  createNotification({
    userId: lost.user_id,
    type: notifType,
    title: `${prefix} (${score}%) for "${lost.item_name}"`,
    message: `FINDIT AI found a ${confidenceLabel} (${score}%) in ${found.area}, ${found.city}. Review the match and start protected ownership verification.`,
    relatedEntityType: 'ai_match',
    relatedEntityId: matchId,
    deduplicate: true,
  });

  if (found.user_id !== lost.user_id) {
    createNotification({
      userId: found.user_id,
      type: notifType,
      title: `${prefix} (${score}%) for Found "${found.item_name}"`,
      message: `FINDIT AI matched your found item report with a lost item report (${score}% confidence). Await verification before sharing handover details.`,
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
      deduplicate: true,
    });
  }
}

export function runNewLostItemWorkflow(lostItemId: number): Array<{ matchId: number; score: number }> {
  const db = getDb();
  const lost = db
    .prepare('SELECT * FROM lost_items WHERE id = ? AND is_removed = 0')
    .get(lostItemId) as LostItemRow | undefined;
  if (!lost) return [];

  const lostImgs = getItemImages('lost', lost.id);
  const candidates = db
    .prepare(
      `SELECT * FROM found_items
       WHERE is_removed = 0 AND status NOT IN ('recovered', 'closed')
       ORDER BY created_at DESC`
    )
    .all() as unknown as FoundItemRow[];

  const discovered: Array<{ matchId: number; score: number }> = [];

  for (const found of candidates) {
    const foundImgs = getItemImages('found', found.id);
    const res = upsertMatchRecord(lost, found, lostImgs, foundImgs);
    if (res) {
      discovered.push({ matchId: res.matchId, score: res.overallScore });
      if (res.overallScore >= 50) {
        notifyMatchParticipants(res.matchId, lost, found, res.overallScore, res.confidenceLabel);
      }
    }
  }

  discovered.sort((a, b) => b.score - a.score);

  const hasStrongMatch = discovered.some((d) => d.score >= 50);
  db.prepare(`UPDATE lost_items SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hasStrongMatch ? 'potential_match_found' : 'ai_analyzed',
    lost.id
  );

  logAgentAction(
    'Workflow 1: New Lost Item',
    'lost_item_submitted',
    'lost_item',
    lost.id,
    `Analyzed "${lost.item_name}" against ${candidates.length} found report(s); discovered ${discovered.length} candidate match(es).`,
    { candidatesEvaluated: candidates.length, matchesFound: discovered.length, topScore: discovered[0]?.score ?? 0 }
  );

  return discovered;
}

export function runNewFoundItemWorkflow(foundItemId: number): Array<{ matchId: number; score: number }> {
  const db = getDb();
  const found = db
    .prepare('SELECT * FROM found_items WHERE id = ? AND is_removed = 0')
    .get(foundItemId) as FoundItemRow | undefined;
  if (!found) return [];

  const foundImgs = getItemImages('found', found.id);
  const candidates = db
    .prepare(
      `SELECT * FROM lost_items
       WHERE is_removed = 0 AND status NOT IN ('recovered', 'closed')
       ORDER BY created_at DESC`
    )
    .all() as unknown as LostItemRow[];

  const discovered: Array<{ matchId: number; score: number }> = [];

  for (const lost of candidates) {
    const lostImgs = getItemImages('lost', lost.id);
    const res = upsertMatchRecord(lost, found, lostImgs, foundImgs);
    if (res) {
      discovered.push({ matchId: res.matchId, score: res.overallScore });
      if (res.overallScore >= 50) {
        notifyMatchParticipants(res.matchId, lost, found, res.overallScore, res.confidenceLabel);
        db.prepare(
          `UPDATE lost_items SET status = 'potential_match_found', updated_at = datetime('now')
           WHERE id = ? AND status IN ('reported', 'ai_analyzed')`
        ).run(lost.id);
      }
    }
  }

  discovered.sort((a, b) => b.score - a.score);

  const hasStrongMatch = discovered.some((d) => d.score >= 50);
  db.prepare(`UPDATE found_items SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hasStrongMatch ? 'potential_match_found' : 'ai_analyzed',
    found.id
  );

  logAgentAction(
    'Workflow 2: New Found Item',
    'found_item_submitted',
    'found_item',
    found.id,
    `Analyzed found "${found.item_name}" against ${candidates.length} lost report(s); discovered ${discovered.length} candidate match(es).`,
    { candidatesEvaluated: candidates.length, matchesFound: discovered.length, topScore: discovered[0]?.score ?? 0 }
  );

  return discovered;
}

export function reEvaluateAllMatches(): { evaluatedPairs: number; updatedMatches: number } {
  const db = getDb();
  const lostItems = db
    .prepare(`SELECT * FROM lost_items WHERE is_removed = 0 AND status NOT IN ('recovered', 'closed')`)
    .all() as unknown as LostItemRow[];
  const foundItems = db
    .prepare(`SELECT * FROM found_items WHERE is_removed = 0 AND status NOT IN ('recovered', 'closed')`)
    .all() as unknown as FoundItemRow[];

  let evaluatedPairs = 0;
  let updatedMatches = 0;

  for (const lost of lostItems) {
    const lostImgs = getItemImages('lost', lost.id);
    for (const found of foundItems) {
      evaluatedPairs++;
      const foundImgs = getItemImages('found', found.id);
      const res = upsertMatchRecord(lost, found, lostImgs, foundImgs);
      if (res) updatedMatches++;
    }
  }

  logAgentAction(
    'Batch Re-Evaluation',
    'admin_weight_update',
    'platform',
    0,
    `Re-evaluated ${evaluatedPairs} lost/found pairs with updated AI weights; ${updatedMatches} candidate matches active.`,
    { evaluatedPairs, updatedMatches }
  );

  return { evaluatedPairs, updatedMatches };
}

function buildVerificationQuestions(lost: LostItemRow, found: FoundItemRow): Array<{
  questionText: string;
  expectedSource: string;
  expectedReference: string;
  isHighValueCheck: boolean;
}> {
  const isHighValue = HIGH_VALUE_CATEGORIES.has(lost.category);
  const questions: Array<{
    questionText: string;
    expectedSource: string;
    expectedReference: string;
    isHighValueCheck: boolean;
  }> = [];

  if (lost.confidential_details && lost.confidential_details.trim().length > 2) {
    questions.push({
      questionText:
        lost.category === 'Mobile Phones' || lost.category === 'Laptops & Tablets'
          ? 'Please describe a private identifying detail of the device (such as lock-screen wallpaper, sticker inside lid/case, or last 4 characters of a protected identifier).'
          : lost.category === 'Wallets and Purses'
          ? 'Please describe specific contents or a private detail inside the wallet/purse that is not visible in public photos.'
          : lost.category === 'Student ID & Access Cards'
          ? 'Please provide a partial verification detail from the campus ID/card (such as department/batch year or last 4 digits — do not post full sensitive numbers publicly).'
          : 'Can you identify a private detail or non-visible characteristic recorded on your ownership profile?',
      expectedSource: 'confidential_details',
      expectedReference: lost.confidential_details,
      isHighValueCheck: isHighValue,
    });
  }

  if (lost.distinguishing_marks && lost.distinguishing_marks.trim().length > 2) {
    questions.push({
      questionText:
        'Can you describe the specific distinguishing scratch, sticker, engraving, or wear mark on the item?',
      expectedSource: 'distinguishing_marks',
      expectedReference: lost.distinguishing_marks,
      isHighValueCheck: false,
    });
  }

  if (lost.identifying_characteristics && lost.identifying_characteristics.trim().length > 2) {
    questions.push({
      questionText:
        'What additional identifying accessory, tag, or unique feature accompanies this item?',
      expectedSource: 'identifying_characteristics',
      expectedReference: lost.identifying_characteristics,
      isHighValueCheck: false,
    });
  }

  if (questions.length < 2) {
    questions.push({
      questionText: `Please confirm the exact brand/model and any subtle detail of the ${lost.item_name} (e.g., purchase timeframe, strap/case design, or internal item).`,
      expectedSource: 'brand_and_description',
      expectedReference: `${lost.brand_model} ${lost.colour} ${lost.description}`.trim(),
      isHighValueCheck: isHighValue,
    });
  }

  if (isHighValue && questions.length < 3) {
    questions.push({
      questionText:
        'High-value / sensitive item check: Please describe approximately when and where the item was last in your possession and one secondary confirming trait.',
      expectedSource: 'location_and_marks',
      expectedReference: `${lost.last_known_location} ${lost.area} ${lost.date_lost} ${lost.distinguishing_marks}`.trim(),
      isHighValueCheck: true,
    });
  }

  // Ensure at least 2 questions, max 3
  return questions.slice(0, 3);
}

export function ensureRecoveryRecord(matchId: number, requesterUserId: number): number {
  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM recovery_requests WHERE match_id = ?')
    .get(matchId) as { id: number } | undefined;

  if (existing) return existing.id;

  const ins = db
    .prepare(
      `INSERT INTO recovery_requests (match_id, requester_user_id, current_stage, stage_label)
       VALUES (?, ?, 3, 'Potential Match Found')`
    )
    .run(matchId, requesterUserId);

  const recoveryId = Number(ins.lastInsertRowid);
  db.prepare(
    `INSERT INTO recovery_history (recovery_id, match_id, stage_number, stage_label, actor_user_id, actor_type, notes)
     VALUES (?, ?, 3, 'Potential Match Found', ?, 'ai_agent', 'AI agent initialized recovery tracking for candidate match.')`
  ).run(recoveryId, matchId, requesterUserId);

  return recoveryId;
}

export function advanceRecoveryStage(
  matchId: number,
  stageNumber: number,
  stageLabel: string,
  actorUserId: number | null,
  actorType: 'user' | 'ai_agent' | 'admin',
  notes: string
): void {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, current_stage FROM recovery_requests WHERE match_id = ?')
    .get(matchId) as { id: number; current_stage: number } | undefined;

  if (!existing) return;

  db.prepare(
    `UPDATE recovery_requests
     SET current_stage = ?, stage_label = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(stageNumber, stageLabel, existing.id);

  db.prepare(
    `INSERT INTO recovery_history (recovery_id, match_id, stage_number, stage_label, actor_user_id, actor_type, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(existing.id, matchId, stageNumber, stageLabel, actorUserId, actorType, notes);
}

export function initiateOwnershipVerification(matchId: number, claimantUserId: number) {
  const db = getDb();
  const match = db
    .prepare('SELECT * FROM ai_matches WHERE id = ?')
    .get(matchId) as { id: number; lost_item_id: number; found_item_id: number; status: string } | undefined;

  if (!match) throw new Error('Match not found');

  const lost = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(match.lost_item_id) as unknown as LostItemRow;
  const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(match.found_item_id) as unknown as FoundItemRow;

  let session = db
    .prepare('SELECT * FROM verification_sessions WHERE match_id = ?')
    .get(matchId) as
    | {
        id: number;
        match_id: number;
        claimant_user_id: number;
        status: string;
        attempts_used: number;
        max_attempts: number;
        current_question_index: number;
        requires_admin_review: number;
      }
    | undefined;

  if (!session) {
    const isIdentityDoc = lost.category === 'Student ID & Access Cards';
    const ins = db
      .prepare(
        `INSERT INTO verification_sessions (match_id, claimant_user_id, status, attempts_used, max_attempts, current_question_index, requires_admin_review)
         VALUES (?, ?, 'Verification Pending', 0, 5, 0, ?)`
      )
      .run(matchId, claimantUserId, isIdentityDoc ? 1 : 0);

    const generated = buildVerificationQuestions(lost, found);
    generated.forEach((q, idx) => {
      db.prepare(
        `INSERT INTO verification_questions (match_id, question_order, question_text, expected_source, expected_reference, is_high_value_check)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(matchId, idx, q.questionText, q.expectedSource, q.expectedReference, q.isHighValueCheck ? 1 : 0);
    });

    db.prepare(`UPDATE ai_matches SET status = 'verification_pending', updated_at = datetime('now') WHERE id = ?`).run(
      matchId
    );

    ensureRecoveryRecord(matchId, claimantUserId);
    advanceRecoveryStage(
      matchId,
      4,
      'Verification Pending',
      claimantUserId,
      'ai_agent',
      'AI Verification Agent generated protected ownership questions.'
    );

    createNotification({
      userId: lost.user_id,
      type: 'verification_requested',
      title: `Ownership Verification Started for "${lost.item_name}"`,
      message: 'Please answer the AI verification questions one at a time to confirm ownership safely.',
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
      deduplicate: true,
    });

    logAgentAction(
      'Workflow 3: Ownership Verification',
      'verification_initiated',
      'ai_match',
      matchId,
      `Generated ${generated.length} protected verification question(s) for "${lost.item_name}".`,
      { questionCount: generated.length, highValueCategory: HIGH_VALUE_CATEGORIES.has(lost.category) }
    );

    session = db
      .prepare('SELECT * FROM verification_sessions WHERE id = ?')
      .get(Number(ins.lastInsertRowid)) as typeof session;
  }

  const questions = db
    .prepare(
      `SELECT id, match_id, question_order, question_text, is_high_value_check, created_at
       FROM verification_questions WHERE match_id = ? ORDER BY question_order ASC`
    )
    .all(matchId);

  const responses = db
    .prepare(
      `SELECT id, question_id, answer_text, attempt_number, ai_evaluation_score, ai_evaluation_reasoning, outcome, created_at
       FROM verification_responses WHERE match_id = ? ORDER BY created_at ASC`
    )
    .all(matchId);

  return { session, questions, responses };
}

export async function submitVerificationAnswer(
  matchId: number,
  claimantUserId: number,
  answerText: string
) {
  const db = getDb();
  const { session } = initiateOwnershipVerification(matchId, claimantUserId);
  if (!session) throw new Error('Verification session unavailable');

  if (session.status === 'Verification Passed' || session.status === 'Verification Failed') {
    throw new Error(`Verification already finalized with status: ${session.status}`);
  }

  if (session.attempts_used >= session.max_attempts) {
    db.prepare(
      `UPDATE verification_sessions SET status = 'Admin Review Required', requires_admin_review = 1, updated_at = datetime('now') WHERE id = ?`
    ).run(session.id);
    throw new Error('Maximum verification attempts reached; case escalated to administrator review.');
  }

  const questions = db
    .prepare('SELECT * FROM verification_questions WHERE match_id = ? ORDER BY question_order ASC')
    .all(matchId) as Array<{
    id: number;
    question_order: number;
    question_text: string;
    expected_reference: string;
    is_high_value_check: number;
  }>;

  const currentQuestion = questions[Math.min(session.current_question_index, questions.length - 1)];
  if (!currentQuestion) throw new Error('No verification questions available');

  const match = db.prepare('SELECT * FROM ai_matches WHERE id = ?').get(matchId) as {
    lost_item_id: number;
    found_item_id: number;
  };
  const lost = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(match.lost_item_id) as unknown as LostItemRow;
  const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(match.found_item_id) as unknown as FoundItemRow;

  const evalResult = await evaluateVerificationAnswer({
    questionText: currentQuestion.question_text,
    expectedReference: currentQuestion.expected_reference,
    claimantAnswer: answerText,
  });

  const attemptNum = session.attempts_used + 1;
  let nextQuestionIdx = session.current_question_index;
  let newSessionStatus = session.status;
  let requiresAdmin = session.requires_admin_review;

  const isIdentityDoc = lost.category === 'Student ID & Access Cards';
  const hasMoreQuestions = session.current_question_index < questions.length - 1;

  if (evalResult.passed) {
    if (hasMoreQuestions) {
      nextQuestionIdx = session.current_question_index + 1;
      newSessionStatus = 'Additional Verification Required';
    } else if (isIdentityDoc) {
      newSessionStatus = 'Admin Review Required';
      requiresAdmin = 1;
    } else {
      newSessionStatus = 'Verification Passed';
    }
  } else if (evalResult.score >= 0.42 && attemptNum < session.max_attempts) {
    if (hasMoreQuestions) {
      nextQuestionIdx = session.current_question_index + 1;
    }
    newSessionStatus = 'Additional Verification Required';
  } else if (attemptNum >= session.max_attempts) {
    newSessionStatus = 'Verification Failed';
    requiresAdmin = 1;
  } else {
    newSessionStatus = 'Additional Verification Required';
  }

  const responseOutcome = evalResult.passed
    ? 'Passed'
    : evalResult.score >= 0.42
    ? 'Additional Verification Required'
    : 'Needs Review';

  db.prepare(
    `INSERT INTO verification_responses
     (match_id, question_id, claimant_user_id, answer_text, attempt_number, ai_evaluation_score, ai_evaluation_reasoning, outcome)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    matchId,
    currentQuestion.id,
    claimantUserId,
    answerText,
    attemptNum,
    evalResult.score,
    evalResult.reasoning,
    responseOutcome
  );

  db.prepare(
    `UPDATE verification_sessions
     SET status = ?, attempts_used = ?, current_question_index = ?, requires_admin_review = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(newSessionStatus, attemptNum, nextQuestionIdx, requiresAdmin, session.id);

  if (newSessionStatus === 'Verification Passed') {
    db.prepare(`UPDATE ai_matches SET status = 'verified', updated_at = datetime('now') WHERE id = ?`).run(matchId);
    advanceRecoveryStage(
      matchId,
      5,
      'Ownership Verified',
      claimantUserId,
      'ai_agent',
      'AI Verification Agent confirmed answer consistency against protected ownership records.'
    );
    createNotification({
      userId: lost.user_id,
      type: 'verification_completed',
      title: `Ownership Verified for "${lost.item_name}"`,
      message: 'Your ownership verification passed! You can now consent to open secure messaging and schedule recovery.',
      relatedEntityType: 'ai_match',
      relatedEntityId: matchId,
    });
    if (found.user_id !== lost.user_id) {
      createNotification({
        userId: found.user_id,
        type: 'verification_completed',
        title: `Claimant Ownership Verified ("${found.item_name}")`,
        message: 'The claimant passed AI ownership verification. You can now coordinate a safe public handover.',
        relatedEntityType: 'ai_match',
        relatedEntityId: matchId,
      });
    }
  } else if (newSessionStatus === 'Admin Review Required' || newSessionStatus === 'Verification Failed') {
    db.prepare(`UPDATE ai_matches SET status = 'admin_review', updated_at = datetime('now') WHERE id = ?`).run(matchId);
    const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all() as Array<{ id: number }>;
    for (const admin of admins) {
      createNotification({
        userId: admin.id,
        type: 'admin_alert',
        title: `Verification Escalation: Match #${matchId}`,
        message: `Verification for "${lost.item_name}" (${lost.category}) requires administrator review (${newSessionStatus}).`,
        relatedEntityType: 'ai_match',
        relatedEntityId: matchId,
        deduplicate: true,
      });
    }
  }

  logAgentAction(
    'Workflow 3: Ownership Verification',
    'verification_answer_evaluated',
    'ai_match',
    matchId,
    `Evaluated answer #${attemptNum} for "${lost.item_name}": score ${evalResult.score} -> ${newSessionStatus}.`,
    { attempt: attemptNum, score: evalResult.score, status: newSessionStatus }
  );

  return initiateOwnershipVerification(matchId, claimantUserId);
}

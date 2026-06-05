import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");
const dataDir = join(projectRoot, "data");
const dbPath = join(dataDir, "risk-stratification.sqlite");

export async function openDatabase() {
  await mkdir(dataDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  createSchema(db);
  seedDatabase(db);
  backfillLearnedSignalsFromFeedback(db);
  return db;
}

function createSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS members (
      member_id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      gender TEXT NOT NULL,
      address_line1 TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      zip_code TEXT NOT NULL,
      phone TEXT NOT NULL,
      plan_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS hospital_admits (
      admit_id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
      admit_date TEXT NOT NULL,
      discharge_date TEXT NOT NULL,
      diagnosis_category TEXT NOT NULL,
      facility_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wellness_records (
      wellness_id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
      score TEXT NOT NULL CHECK (score IN ('Good', 'Average', 'Bad')),
      recorded_at TEXT NOT NULL,
      source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      note_id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      note_text TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS risk_scores (
      risk_score_id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
      risk_level TEXT NOT NULL CHECK (risk_level IN ('Low', 'Medium', 'High')),
      numeric_score INTEGER NOT NULL,
      confidence REAL NOT NULL,
      rationale TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending_human_review', 'approved', 'disapproved')),
      human_corrected_risk_level TEXT CHECK (human_corrected_risk_level IN ('Low', 'Medium', 'High')),
      reviewer_comment TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS risk_score_feedback (
      feedback_id TEXT PRIMARY KEY,
      risk_score_id TEXT NOT NULL REFERENCES risk_scores(risk_score_id) ON DELETE CASCADE,
      member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
      ai_risk_level TEXT NOT NULL,
      human_corrected_risk_level TEXT NOT NULL,
      reviewer_comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS learned_risk_signals (
      signal_id TEXT PRIMARY KEY,
      phrase TEXT NOT NULL UNIQUE,
      risk_weight INTEGER NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')),
      evidence_count INTEGER NOT NULL DEFAULT 1,
      last_feedback_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function seedDatabase(db) {
  if (db.prepare("SELECT COUNT(*) AS count FROM members").get().count > 0) {
    return;
  }

  const insertMember = db.prepare(`
    INSERT INTO members (
      member_id, first_name, last_name, date_of_birth, gender,
      address_line1, city, state, zip_code, phone, plan_type
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAdmit = db.prepare(`
    INSERT INTO hospital_admits (
      admit_id, member_id, admit_date, discharge_date, diagnosis_category, facility_name
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertWellness = db.prepare(`
    INSERT INTO wellness_records (wellness_id, member_id, score, recorded_at, source)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertNote = db.prepare(`
    INSERT INTO notes (note_id, member_id, created_at, note_text)
    VALUES (?, ?, ?, ?)
  `);

  runInTransaction(db, () => {
    for (const row of seedMembers) insertMember.run(...row);
    for (const row of seedAdmits) insertAdmit.run(...row);
    for (const row of seedWellness) insertWellness.run(...row);
    for (const row of seedNotes) insertNote.run(...row);
  });
}

export function getMembers(db, search = "") {
  const term = `%${search.trim()}%`;
  return db.prepare(`
    SELECT
      member_id AS memberId,
      first_name AS firstName,
      last_name AS lastName,
      date_of_birth AS dateOfBirth,
      gender,
      address_line1 AS addressLine1,
      city,
      state,
      zip_code AS zipCode,
      phone,
      plan_type AS planType
    FROM members
    WHERE ? = '%%'
      OR first_name LIKE ?
      OR last_name LIKE ?
      OR member_id LIKE ?
      OR zip_code LIKE ?
    ORDER BY last_name, first_name
  `).all(term, term, term, term, term);
}

export function getMemberProfile(db, memberId) {
  const member = db.prepare(`
    SELECT
      member_id AS memberId,
      first_name AS firstName,
      last_name AS lastName,
      date_of_birth AS dateOfBirth,
      gender,
      address_line1 AS addressLine1,
      city,
      state,
      zip_code AS zipCode,
      phone,
      plan_type AS planType
    FROM members
    WHERE member_id = ?
  `).get(memberId);

  if (!member) return null;

  return {
    member,
    hospitalAdmits: db.prepare(`
      SELECT admit_id AS admitId, admit_date AS admitDate, discharge_date AS dischargeDate,
             diagnosis_category AS diagnosisCategory, facility_name AS facilityName
      FROM hospital_admits
      WHERE member_id = ?
      ORDER BY admit_date DESC
    `).all(memberId),
    wellnessRecords: db.prepare(`
      SELECT wellness_id AS wellnessId, score, recorded_at AS recordedAt, source
      FROM wellness_records
      WHERE member_id = ?
      ORDER BY recorded_at DESC
    `).all(memberId),
    notes: db.prepare(`
      SELECT note_id AS noteId, created_at AS createdAt, note_text AS noteText
      FROM notes
      WHERE member_id = ?
      ORDER BY created_at DESC
    `).all(memberId),
    riskScores: db.prepare(`
      SELECT
        risk_score_id AS riskScoreId,
        risk_level AS riskLevel,
        numeric_score AS numericScore,
        confidence,
        rationale,
        status,
        human_corrected_risk_level AS humanCorrectedRiskLevel,
        reviewer_comment AS reviewerComment,
        reviewed_by AS reviewedBy,
        reviewed_at AS reviewedAt,
        created_at AS createdAt
      FROM risk_scores
      WHERE member_id = ?
      ORDER BY created_at DESC
    `).all(memberId)
  };
}

export function getActiveLearnedRiskSignals(db) {
  return db.prepare(`
    SELECT
      signal_id AS signalId,
      phrase,
      risk_weight AS riskWeight,
      source,
      status,
      evidence_count AS evidenceCount,
      last_feedback_id AS lastFeedbackId,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM learned_risk_signals
    WHERE status = 'active'
    ORDER BY phrase
  `).all();
}

export function insertRiskScore(db, score) {
  db.prepare(`
    INSERT INTO risk_scores (
      risk_score_id, member_id, risk_level, numeric_score, confidence, rationale, status
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending_human_review')
  `).run(score.riskScoreId, score.memberId, score.riskLevel, score.numericScore, score.confidence, score.rationale);
}

export function reviewRiskScore(db, riskScoreId, review) {
  const existing = db.prepare(`
    SELECT risk_score_id AS riskScoreId, member_id AS memberId, risk_level AS riskLevel
    FROM risk_scores
    WHERE risk_score_id = ?
  `).get(riskScoreId);

  if (!existing) return null;

  const correctedLevel = review.status === "approved" ? existing.riskLevel : review.humanCorrectedRiskLevel;
  const reviewedAt = new Date().toISOString();
  let feedbackId = null;

  runInTransaction(db, () => {
    db.prepare(`
      UPDATE risk_scores
      SET status = ?, human_corrected_risk_level = ?, reviewer_comment = ?,
          reviewed_by = ?, reviewed_at = ?
      WHERE risk_score_id = ?
    `).run(review.status, correctedLevel, review.reviewerComment, review.reviewedBy, reviewedAt, riskScoreId);

    if (review.status === "disapproved") {
      feedbackId = `FB-${riskScoreId}-${Date.now()}`;
      db.prepare(`
        INSERT INTO risk_score_feedback (
          feedback_id, risk_score_id, member_id, ai_risk_level,
          human_corrected_risk_level, reviewer_comment, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        feedbackId,
        riskScoreId,
        existing.memberId,
        existing.riskLevel,
        correctedLevel,
        review.reviewerComment,
        reviewedAt
      );

      promoteLearnedSignalsFromFeedback(db, {
        feedbackId,
        memberId: existing.memberId,
        correctedLevel,
        reviewerComment: review.reviewerComment
      });
    }
  });

  return getMemberProfile(db, existing.memberId);
}

function promoteLearnedSignalsFromFeedback(db, feedback) {
  if (feedback.correctedLevel !== "High") {
    return;
  }

  const profile = getMemberProfile(db, feedback.memberId);
  if (!profile) {
    return;
  }

  const evidenceText = [
    feedback.reviewerComment,
    ...profile.notes.map((note) => note.noteText)
  ].join(" ").toLowerCase();

  const matchedSignals = learningCandidates.filter((candidate) => evidenceText.includes(candidate.phrase));

  for (const signal of matchedSignals) {
    upsertLearnedRiskSignal(db, {
      ...signal,
      feedbackId: feedback.feedbackId
    });
  }
}

function backfillLearnedSignalsFromFeedback(db) {
  const feedbackRows = db.prepare(`
    SELECT
      feedback_id AS feedbackId,
      member_id AS memberId,
      human_corrected_risk_level AS correctedLevel,
      reviewer_comment AS reviewerComment
    FROM risk_score_feedback
    WHERE human_corrected_risk_level = 'High'
  `).all();

  runInTransaction(db, () => {
    for (const feedback of feedbackRows) {
      promoteLearnedSignalsFromFeedback(db, feedback);
    }
  });
}

function upsertLearnedRiskSignal(db, signal) {
  const existing = db.prepare(`
    SELECT signal_id AS signalId, last_feedback_id AS lastFeedbackId
    FROM learned_risk_signals
    WHERE phrase = ?
  `).get(signal.phrase);

  if (existing) {
    if (existing.lastFeedbackId === signal.feedbackId) {
      return;
    }

    db.prepare(`
      UPDATE learned_risk_signals
      SET
        status = 'active',
        risk_weight = ?,
        evidence_count = evidence_count + 1,
        last_feedback_id = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE phrase = ?
    `).run(signal.riskWeight, signal.feedbackId, signal.phrase);
    return;
  }

  db.prepare(`
    INSERT INTO learned_risk_signals (
      signal_id, phrase, risk_weight, source, status, evidence_count, last_feedback_id
    ) VALUES (?, ?, ?, 'human_feedback', 'active', 1, ?)
  `).run(`LRS-${Date.now()}`, signal.phrase, signal.riskWeight, signal.feedbackId);
}

function runInTransaction(db, callback) {
  db.exec("BEGIN;");

  try {
    callback();
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

const seedMembers = [
  ["M001", "Avery", "Patel", "1954-02-14", "F", "123 North Lake Shore Dr", "Chicago", "IL", "60611", "312-555-0101", "Medicare Advantage"],
  ["M002", "Marcus", "Johnson", "1968-09-03", "M", "441 East 79th St", "Chicago", "IL", "60619", "773-555-0102", "Commercial"],
  ["M003", "Elena", "Garcia", "1945-06-27", "F", "88 West Foster Ave", "Chicago", "IL", "60625", "872-555-0103", "Medicare Advantage"],
  ["M004", "Noah", "Kim", "1983-11-19", "M", "920 West Madison St", "Chicago", "IL", "60607", "312-555-0104", "Commercial"],
  ["M005", "Priya", "Shah", "1959-04-08", "F", "711 North Milwaukee Ave", "Chicago", "IL", "60647", "773-555-0105", "Medicare Advantage"]
];

const seedAdmits = [
  ["A001", "M001", "2026-03-12", "2026-03-17", "Heart failure", "Northside Medical Center"],
  ["A002", "M001", "2025-10-05", "2025-10-07", "Fluid overload", "Northside Medical Center"],
  ["A003", "M003", "2026-04-20", "2026-04-27", "COPD exacerbation", "Lakeview Hospital"],
  ["A004", "M003", "2026-01-11", "2026-01-16", "Pneumonia", "Lakeview Hospital"],
  ["A005", "M003", "2025-09-19", "2025-09-22", "Respiratory distress", "Lakeview Hospital"],
  ["A006", "M004", "2025-12-02", "2025-12-03", "Injury", "West Loop Health"],
  ["A007", "M005", "2026-01-18", "2026-01-21", "Diabetes complication", "Northside Medical Center"]
];

const seedWellness = [
  ["W001", "M001", "Average", "2026-05-15", "Care management survey"],
  ["W002", "M002", "Good", "2026-05-16", "Annual wellness visit"],
  ["W003", "M003", "Bad", "2026-05-13", "Care management survey"],
  ["W004", "M004", "Good", "2026-05-18", "Primary care follow-up"],
  ["W005", "M005", "Average", "2026-05-10", "Diabetes program check-in"]
];

const seedNotes = [
  ["N001", "M001", "2026-05-17", "Lives alone and recently missed two cardiology follow-ups. Daughter helps with groceries on weekends."],
  ["N002", "M002", "2026-05-17", "Works full time, attends annual wellness visits, no recent care gaps reported."],
  ["N003", "M003", "2026-05-18", "Uses home oxygen, has transportation barriers, and reported confusion about medication schedule."],
  ["N004", "M004", "2026-05-19", "Recovering well from a sports injury. Has primary care follow-up scheduled."],
  ["N005", "M005", "2026-05-20", "A1C trending up, missed nutrition counseling appointment, but spouse is engaged in care plan."]
];

const learningCandidates = [
  {
    phrase: "lives alone",
    riskWeight: 2
  }
];

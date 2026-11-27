import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { QUESTION_BANK, type OptionLetter, type SanitizedQuestion } from './questions.ts';

export type ExamStatus =
  | 'belum_mulai'
  | 'sedang_mengerjakan'
  | 'selesai'
  | 'waktu_habis'
  | 'terputus';

export type ViolationPolicy = 'log_only' | 'warn' | 'auto_submit';

export interface ViolationEvent {
  id: string;
  type:
    | 'tab_switch'
    | 'window_blur'
    | 'fullscreen_exit'
    | 'copy_attempt'
    | 'shortcut_blocked'
    | 'context_menu';
  detail: string;
  timestamp: number;
}

export interface StudentRecord {
  no: number;
  username: string;
  name: string;
  className: string;
  passwordHash: string | null;
  status: ExamStatus;
  locked: boolean;
  loggedOutExplicitly: boolean;
  resumeAuthorizedByAdmin: boolean;
  sessionNonce: string | null;
  deviceToken: string | null;
  lastHeartbeatAt: number | null;
  startedAt: number | null;
  endsAt: number | null;
  submittedAt: number | null;
  durationSeconds: number | null;
  questionOrder: number[];
  // Map questionId -> array of canonical OptionLetters in displayed order [A, B, C, D, E]
  optionOrders: Record<number, OptionLetter[]>;
  // Map questionId -> canonical OptionLetter selected by student
  answers: Record<number, OptionLetter>;
  violations: ViolationEvent[];
  violationCount: number;
  endedByViolation: boolean;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
}

export interface ExamConfig {
  title: string;
  durationMinutes: number;
  isExamActive: boolean;
  scheduledOpenAt: string;
  deadlineAt: string;
  maxViolations: number;
  violationPolicy: ViolationPolicy;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showScoreToStudent: boolean;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  actor: string;
  role: 'admin' | 'student' | 'system';
  action: string;
  target: string;
  detail: string;
  timestamp: number;
}

interface PersistedDatabase {
  admin: {
    username: string;
    passwordHash: string | null;
    claimedAt: number | null;
  };
  config: ExamConfig;
  students: Record<string, StudentRecord>;
  auditLogs: AuditLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'exam-store.json');

// Session signing key from env or ephemeral CSPRNG fallback (never persisted in .env.example)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_DEADLINE_ISO = '2026-11-29T18:00:00+07:00';

const DISPLAY_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const target = Buffer.from(hexDigest, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function createInitialStudents(): Record<string, StudentRecord> {
  const map: Record<string, StudentRecord> = {};
  for (let i = 1; i <= 33; i++) {
    const num = String(i).padStart(2, '0');
    const username = `XI${num}`;
    map[username] = {
      no: i,
      username,
      name: `Peserta ${username}`,
      className: 'XI',
      passwordHash: null,
      status: 'belum_mulai',
      locked: false,
      loggedOutExplicitly: false,
      resumeAuthorizedByAdmin: false,
      sessionNonce: null,
      deviceToken: null,
      lastHeartbeatAt: null,
      startedAt: null,
      endsAt: null,
      submittedAt: null,
      durationSeconds: null,
      questionOrder: [],
      optionOrders: {},
      answers: {},
      violations: [],
      violationCount: 0,
      endedByViolation: false,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: QUESTION_BANK.length,
      score: 0,
    };
  }
  return map;
}

function createInitialDatabase(): PersistedDatabase {
  const adminUsername = (process.env.ADMIN_USERNAME || 'GURU_XI').trim() || 'GURU_XI';
  return {
    admin: {
      username: adminUsername,
      passwordHash: null,
      claimedAt: null,
    },
    config: {
      title: 'SIMULASI UJIAN MATEMATIKA XI',
      durationMinutes: 60,
      isExamActive: true,
      scheduledOpenAt: '',
      deadlineAt: DEFAULT_DEADLINE_ISO,
      maxViolations: 3,
      violationPolicy: 'warn',
      shuffleQuestions: true,
      shuffleOptions: true,
      showScoreToStudent: false,
      updatedAt: Date.now(),
    },
    students: createInitialStudents(),
    auditLogs: [],
  };
}

function loadDatabase(): PersistedDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const initial = createInitialDatabase();
    seedEnvCredentials(initial);
    persistSync(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PersistedDatabase;
    if (!parsed.students || Object.keys(parsed.students).length < 33) {
      const defaults = createInitialStudents();
      parsed.students = { ...defaults, ...(parsed.students || {}) };
    }
    if (!parsed.config) {
      parsed.config = createInitialDatabase().config;
    }
    if (!Array.isArray(parsed.auditLogs)) {
      parsed.auditLogs = [];
    }
    seedEnvCredentials(parsed);
    persistSync(parsed);
    return parsed;
  } catch {
    const fresh = createInitialDatabase();
    seedEnvCredentials(fresh);
    persistSync(fresh);
    return fresh;
  }
}

function seedEnvCredentials(db: PersistedDatabase): void {
  const rawJson = process.env.STUDENT_PASSWORDS_JSON;
  if (rawJson && rawJson.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, string>;
      for (const [uname, pwd] of Object.entries(parsed)) {
        const key = uname.trim().toUpperCase();
        if (db.students[key] && typeof pwd === 'string' && pwd.trim().length >= 4) {
          if (!db.students[key].passwordHash) {
            db.students[key].passwordHash = hashPassword(pwd.trim());
          }
        }
      }
    } catch {
      // Ignore malformed env JSON without crashing boot
    }
  }
}

function persistSync(data: PersistedDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, DB_PATH);
}

const db: PersistedDatabase = loadDatabase();
let lockQueue: Promise<unknown> = Promise.resolve();

export function withStoreLock<T>(fn: (state: PersistedDatabase) => T | Promise<T>): Promise<T> {
  const run = lockQueue.then(async () => {
    const result = await fn(db);
    persistSync(db);
    return result;
  });
  lockQueue = run.catch(() => undefined);
  return run;
}

export function getStoreSnapshot(): PersistedDatabase {
  return db;
}

export function appendAuditLog(
  state: PersistedDatabase,
  entry: Omit<AuditLog, 'id' | 'timestamp'>
): AuditLog {
  const log: AuditLog = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    ...entry,
  };
  state.auditLogs.unshift(log);
  if (state.auditLogs.length > 2000) {
    state.auditLogs.length = 2000;
  }
  return log;
}

export interface SessionTokenPayload {
  sub: string;
  role: 'student' | 'admin';
  sid: string;
  exp: number;
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed || !parsed.sub || !parsed.role || !parsed.sid || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function isAdminClaimed(state: PersistedDatabase = db): boolean {
  return isEnvAdminConfigured() || Boolean(state.admin.passwordHash);
}

export function verifyAdminCredentials(username: string, password: string, state: PersistedDatabase = db): boolean {
  const expectedUser = (process.env.ADMIN_USERNAME || state.admin.username || 'GURU_XI').trim();
  if (username.trim().toUpperCase() !== expectedUser.toUpperCase()) {
    return false;
  }
  const envPwd = process.env.ADMIN_PASSWORD?.trim();
  if (envPwd && envPwd.length > 0) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(envPwd, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (!state.admin.passwordHash) {
    return false;
  }
  return verifyPassword(password, state.admin.passwordHash);
}

function cryptoShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function prepareStudentExamOrder(student: StudentRecord, config: ExamConfig): void {
  const baseOrder = QUESTION_BANK.map((q) => q.id);
  student.questionOrder = config.shuffleQuestions ? cryptoShuffle(baseOrder) : baseOrder;

  const optionOrders: Record<number, OptionLetter[]> = {};
  for (const q of QUESTION_BANK) {
    optionOrders[q.id] = config.shuffleOptions ? cryptoShuffle(DISPLAY_LETTERS) : [...DISPLAY_LETTERS];
  }
  student.optionOrders = optionOrders;
}

export function buildSanitizedQuestionsForStudent(student: StudentRecord): Array<
  SanitizedQuestion & { displayNumber: number; selectedDisplayKey: OptionLetter | null }
> {
  const order =
    student.questionOrder && student.questionOrder.length === QUESTION_BANK.length
      ? student.questionOrder
      : QUESTION_BANK.map((q) => q.id);

  const byId = new Map(QUESTION_BANK.map((q) => [q.id, q]));

  return order.map((qId, idx) => {
    const q = byId.get(qId)!;
    const canonicalSequence = student.optionOrders?.[qId] ?? DISPLAY_LETTERS;
    const savedCanonical = student.answers[qId] ?? null;

    let selectedDisplayKey: OptionLetter | null = null;
    const options = DISPLAY_LETTERS.map((displayLetter, optIdx) => {
      const canonicalLetter = canonicalSequence[optIdx];
      if (savedCanonical === canonicalLetter) {
        selectedDisplayKey = displayLetter;
      }
      return {
        key: displayLetter,
        text: q.options[canonicalLetter],
      };
    });

    return {
      id: q.id,
      displayNumber: idx + 1,
      topic: q.topic,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      imageAlt: q.imageAlt,
      options,
      selectedDisplayKey,
    };
  });
}

export function gradeStudentExam(
  student: StudentRecord,
  finalStatus: 'selesai' | 'waktu_habis',
  submittedAt: number,
  endedByViolation = false
): void {
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;

  for (const q of QUESTION_BANK) {
    const chosen = student.answers[q.id];
    if (!chosen) {
      unanswered += 1;
    } else if (chosen === q.correctOption) {
      correct += 1;
    } else {
      wrong += 1;
    }
  }

  student.correctCount = correct;
  student.wrongCount = wrong;
  student.unansweredCount = unanswered;
  student.score = Number(((correct / QUESTION_BANK.length) * 100).toFixed(2));
  student.status = finalStatus;
  student.submittedAt = submittedAt;
  student.endedByViolation = endedByViolation;
  student.locked = true;
  if (student.startedAt) {
    student.durationSeconds = Math.max(
      0,
      Math.round((Math.min(submittedAt, student.endsAt ?? submittedAt) - student.startedAt) / 1000)
    );
  } else {
    student.durationSeconds = 0;
  }
}

export function sweepExpiredAndDisconnectedSessions(): void {
  const now = Date.now();
  let changed = false;

  for (const student of Object.values(db.students)) {
    if (student.status === 'sedang_mengerjakan' || student.status === 'terputus') {
      if (student.endsAt && now >= student.endsAt) {
        gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
        appendAuditLog(db, {
          actor: 'SYSTEM',
          role: 'system',
          action: 'AUTO_SUBMIT_EXPIRED',
          target: student.username,
          detail: `Waktu ujian habis otomatis oleh server. Nilai: ${student.score} (${student.correctCount}/30).`,
        });
        changed = true;
      } else if (
        student.status === 'sedang_mengerjakan' &&
        student.lastHeartbeatAt &&
        now - student.lastHeartbeatAt > 25_000
      ) {
        student.status = 'terputus';
        changed = true;
      }
    }
  }

  if (changed) {
    persistSync(db);
  }
}

export function formatAdminStudentSummary(student: StudentRecord, now = Date.now()) {
  const remainingMs =
    (student.status === 'sedang_mengerjakan' || student.status === 'terputus') && student.endsAt
      ? Math.max(0, student.endsAt - now)
      : 0;

  return {
    no: student.no,
    username: student.username,
    name: student.name,
    className: student.className,
    hasPassword: Boolean(student.passwordHash),
    status: student.status,
    locked: student.locked,
    resumeAuthorizedByAdmin: student.resumeAuthorizedByAdmin,
    startedAt: student.startedAt,
    endsAt: student.endsAt,
    submittedAt: student.submittedAt,
    durationSeconds: student.durationSeconds,
    remainingMs,
    answeredCount: Object.keys(student.answers).length,
    correctCount: student.correctCount,
    wrongCount: student.wrongCount,
    unansweredCount: student.unansweredCount,
    score: student.score,
    violationCount: student.violationCount,
    violations: student.violations,
    endedByViolation: student.endedByViolation,
    lastHeartbeatAt: student.lastHeartbeatAt,
  };
}

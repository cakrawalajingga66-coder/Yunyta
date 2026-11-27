import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { QUESTION_BANK, type OptionLetter } from './server/questions.ts';
import {
  appendAuditLog,
  buildSanitizedQuestionsForStudent,
  formatAdminStudentSummary,
  getStoreSnapshot,
  gradeStudentExam,
  hashPassword,
  isAdminClaimed,
  isEnvAdminConfigured,
  prepareStudentExamOrder,
  signSessionToken,
  sweepExpiredAndDisconnectedSessions,
  verifyAdminCredentials,
  verifyPassword,
  verifySessionToken,
  withStoreLock,
  type SessionTokenPayload,
  type ViolationEvent,
  type ViolationPolicy,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface AuthenticatedRequest extends Request {
  session?: SessionTokenPayload;
}

function getBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.exam_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

function setCrossContextCookie(
  res: Response,
  name: string,
  value: string,
  maxAgeMs: number
): void {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  res.append('Set-Cookie', parts.join('; '));
}

function clearCrossContextCookie(res: Response, name: string): void {
  const parts = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    'Max-Age=0',
  ];
  res.append('Set-Cookie', parts.join('; '));
}

function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;

  if (hasBearer || hasCustomHeader) {
    next();
    return;
  }
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        next();
        return;
      }
    } catch {
      // Invalid origin
    }
  }
  res.status(403).json({ error: 'Permintaan tidak valid (origin check failed).' });
}

function requireAuth(role?: 'student' | 'admin') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = getBearerOrCookieToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sesi telah kedaluwarsa atau tidak valid.' });
      return;
    }
    if (role && payload.role !== role) {
      res.status(403).json({ error: 'Akses ditolak untuk peran ini.' });
      return;
    }
    if (payload.role === 'student') {
      const store = getStoreSnapshot();
      const student = store.students[payload.sub];
      if (!student || student.sessionNonce !== payload.sid) {
        res.status(401).json({ error: 'Sesi Anda telah digantikan atau tidak lagi aktif.' });
        return;
      }
    }
    req.session = payload;
    next();
  };
}

function isExamWindowOpen(config: ReturnType<typeof getStoreSnapshot>['config'], now: number): {
  open: boolean;
  reason?: string;
} {
  if (!config.isExamActive) {
    return { open: false, reason: 'Ujian sedang dinonaktifkan oleh guru pengawas.' };
  }
  if (config.scheduledOpenAt && config.scheduledOpenAt.trim().length > 0) {
    const openMs = Date.parse(config.scheduledOpenAt);
    if (!Number.isNaN(openMs) && now < openMs) {
      return {
        open: false,
        reason: `Ujian dijadwalkan dibuka pada ${new Date(openMs).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB.`,
      };
    }
  }
  if (config.deadlineAt && config.deadlineAt.trim().length > 0) {
    const deadlineMs = Date.parse(config.deadlineAt);
    if (!Number.isNaN(deadlineMs) && now > deadlineMs) {
      return {
        open: false,
        reason: 'Batas akhir akses ujian (29 November 2026 pukul 18.00 WIB) telah berakhir.',
      };
    }
  }
  return { open: true };
}

function generateReadablePassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));
  app.use(cookieParser());
  app.use('/api', verifyMutationOrigin);

  // Protect raw source PDF from unauthorized student download (contains pages 5-11 answer keys)
  app.use('/assets/aistudio', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = getBearerOrCookieToken(req);
    const payload = token ? verifySessionToken(token) : null;
    if (!payload || payload.role !== 'admin') {
      res.status(403).send('Akses ditolak.');
      return;
    }
    next();
  });

  // Periodic background sweep for expired timers & disconnected heartbeats
  setInterval(() => {
    sweepExpiredAndDisconnectedSessions();
  }, 5000);

  // ---------------------------------------------------------------------------
  // Public / Auth Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverNow: Date.now() });
  });

  app.get('/api/auth/status', (req, res) => {
    sweepExpiredAndDisconnectedSessions();
    const store = getStoreSnapshot();
    const token = getBearerOrCookieToken(req);
    const session = token ? verifySessionToken(token) : null;

    const initializedStudents = Object.values(store.students).filter((s) => Boolean(s.passwordHash)).length;

    let activeUser: { role: 'student' | 'admin'; username: string; name: string } | null = null;
    if (session) {
      if (session.role === 'admin') {
        activeUser = { role: 'admin', username: store.admin.username, name: 'Guru Administrator' };
      } else {
        const student = store.students[session.sub];
        if (student && student.sessionNonce === session.sid) {
          activeUser = { role: 'student', username: student.username, name: student.name };
        }
      }
    }

    res.json({
      adminClaimed: isAdminClaimed(store),
      envAdminConfigured: isEnvAdminConfigured(),
      adminUsername: store.admin.username,
      initializedStudentsCount: initializedStudents,
      totalStudentsCount: 33,
      activeUser,
      examPublicInfo: {
        title: store.config.title,
        durationMinutes: store.config.durationMinutes,
        isExamActive: store.config.isExamActive,
        scheduledOpenAt: store.config.scheduledOpenAt,
        deadlineAt: store.config.deadlineAt,
        serverNow: Date.now(),
      },
    });
  });

  // One-time bootstrap claim for GURU_XI when ADMIN_PASSWORD env var is not configured
  app.post('/api/auth/admin-claim', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }
    if (password.trim().length < 6) {
      res.status(400).json({ error: 'Password administrator minimal 6 karakter.' });
      return;
    }

    const result = await withStoreLock((state) => {
      if (isAdminClaimed(state)) {
        return { ok: false as const, status: 403, error: 'Akun administrator sudah diaktifkan.' };
      }
      if (username.trim().toUpperCase() !== state.admin.username.toUpperCase()) {
        return {
          ok: false as const,
          status: 400,
          error: `Username administrator harus ${state.admin.username}.`,
        };
      }

      state.admin.passwordHash = hashPassword(password.trim());
      state.admin.claimedAt = Date.now();
      appendAuditLog(state, {
        actor: state.admin.username,
        role: 'admin',
        action: 'ADMIN_ACCOUNT_CLAIMED',
        target: state.admin.username,
        detail: 'Password administrator guru berhasil diaktivasi untuk pertama kali.',
      });

      const sid = crypto.randomUUID();
      const token = signSessionToken({
        sub: state.admin.username,
        role: 'admin',
        sid,
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });

      return { ok: true as const, token, username: state.admin.username };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    setCrossContextCookie(res, 'exam_token', result.token, 12 * 60 * 60 * 1000);
    res.json({
      token: result.token,
      role: 'admin',
      username: result.username,
    });
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const result = await withStoreLock((state) => {
      if (!isAdminClaimed(state)) {
        return {
          ok: false as const,
          status: 403,
          error: 'Akun administrator belum diaktifkan. Silakan buat password aktivasi terlebih dahulu.',
        };
      }
      if (!verifyAdminCredentials(username, password, state)) {
        appendAuditLog(state, {
          actor: username.trim().slice(0, 32) || 'UNKNOWN',
          role: 'system',
          action: 'ADMIN_LOGIN_FAILED',
          target: state.admin.username,
          detail: 'Percobaan login administrator dengan kredensial salah.',
        });
        return { ok: false as const, status: 401, error: 'Username atau password administrator salah.' };
      }

      const sid = crypto.randomUUID();
      const token = signSessionToken({
        sub: state.admin.username,
        role: 'admin',
        sid,
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });

      appendAuditLog(state, {
        actor: state.admin.username,
        role: 'admin',
        action: 'ADMIN_LOGIN',
        target: 'DASHBOARD',
        detail: 'Guru administrator masuk ke dashboard.',
      });

      return { ok: true as const, token, username: state.admin.username };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    setCrossContextCookie(res, 'exam_token', result.token, 12 * 60 * 60 * 1000);
    res.json({
      token: result.token,
      role: 'admin',
      username: result.username,
    });
  });

  app.post('/api/auth/student-login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const cleanUsername = username.trim().toUpperCase();
    const deviceCookie =
      typeof req.cookies?.exam_device_id === 'string' && req.cookies.exam_device_id.length >= 16
        ? req.cookies.exam_device_id
        : null;

    const result = await withStoreLock((state) => {
      sweepExpiredAndDisconnectedSessions();
      const now = Date.now();

      const student = state.students[cleanUsername];
      if (!student) {
        return { ok: false as const, status: 401, error: 'Username peserta tidak terdaftar.' };
      }
      if (!student.passwordHash) {
        return {
          ok: false as const,
          status: 403,
          error: 'Kredensial akun ini belum diaktifkan oleh guru pengawas.',
        };
      }
      if (!verifyPassword(password.trim(), student.passwordHash)) {
        appendAuditLog(state, {
          actor: cleanUsername,
          role: 'student',
          action: 'LOGIN_FAILED',
          target: cleanUsername,
          detail: 'Password peserta salah saat mencoba masuk.',
        });
        return { ok: false as const, status: 401, error: 'Username atau password salah.' };
      }

      // Check global exam window
      const windowCheck = isExamWindowOpen(state.config, now);
      if (!windowCheck.open && student.status !== 'selesai' && student.status !== 'waktu_habis') {
        return { ok: false as const, status: 403, error: windowCheck.reason! };
      }

      // Check if exam already completed or expired
      if (student.status === 'selesai' || student.status === 'waktu_habis') {
        appendAuditLog(state, {
          actor: cleanUsername,
          role: 'student',
          action: 'SECOND_LOGIN_BLOCKED',
          target: cleanUsername,
          detail: 'Percobaan login ulang setelah ujian selesai ditolak oleh server.',
        });
        return {
          ok: false as const,
          status: 403,
          error:
            'Akun ini sudah menyelesaikan ujian dan dikunci permanen. Login kedua tidak diperbolehkan.',
        };
      }

      // Check if student already started exam (locked === true)
      if (student.locked) {
        if (student.endsAt && now >= student.endsAt) {
          gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
          appendAuditLog(state, {
            actor: 'SYSTEM',
            role: 'system',
            action: 'AUTO_SUBMIT_EXPIRED',
            target: cleanUsername,
            detail: `Waktu habis sebelum login ulang. Nilai: ${student.score}.`,
          });
          return {
            ok: false as const,
            status: 403,
            error: 'Waktu ujian Anda telah habis dan jawaban telah dikumpulkan otomatis.',
          };
        }

        const sameDevice = Boolean(deviceCookie && student.deviceToken && deviceCookie === student.deviceToken);
        const activeElsewhere =
          Boolean(student.lastHeartbeatAt && now - student.lastHeartbeatAt < 25_000) && !sameDevice;

        if (activeElsewhere) {
          appendAuditLog(state, {
            actor: cleanUsername,
            role: 'student',
            action: 'SECOND_LOGIN_BLOCKED',
            target: cleanUsername,
            detail: 'Login kedua ditolak karena sesi aktif sedang berjalan di perangkat/browser lain.',
          });
          return {
            ok: false as const,
            status: 403,
            error:
              'Login kedua ditolak: akun ini sedang aktif pada sesi atau perangkat lain.',
          };
        }

        if (!sameDevice && !student.resumeAuthorizedByAdmin) {
          appendAuditLog(state, {
            actor: cleanUsername,
            role: 'student',
            action: 'SECOND_LOGIN_BLOCKED',
            target: cleanUsername,
            detail:
              'Percobaan masuk dari perangkat/sesi berbeda setelah akun terkunci ditolak (butuh izin guru atau perangkat asli).',
          });
          return {
            ok: false as const,
            status: 403,
            error:
              'Login kedua ditolak: akun sudah dikunci pada sesi pertama. Gunakan browser/perangkat awal atau hubungi guru pengawas.',
          };
        }

        if (student.loggedOutExplicitly && !student.resumeAuthorizedByAdmin) {
          appendAuditLog(state, {
            actor: cleanUsername,
            role: 'student',
            action: 'SECOND_LOGIN_BLOCKED',
            target: cleanUsername,
            detail: 'Percobaan login kedua setelah keluar sesi ditolak.',
          });
          return {
            ok: false as const,
            status: 403,
            error:
              'Akun dikunci setelah keluar dari sesi ujian. Satu akun hanya dapat mengerjakan satu kali.',
          };
        }

        // Reconnection permitted for same device (or admin-authorized recovery) within remaining time
        const nextDeviceToken = deviceCookie || crypto.randomBytes(24).toString('hex');
        student.deviceToken = nextDeviceToken;
        student.resumeAuthorizedByAdmin = false;
        student.loggedOutExplicitly = false;
        student.status = 'sedang_mengerjakan';
        student.lastHeartbeatAt = now;
        student.sessionNonce = crypto.randomUUID();

        appendAuditLog(state, {
          actor: cleanUsername,
          role: 'student',
          action: 'SESSION_RESUMED',
          target: cleanUsername,
          detail: 'Peserta melanjutkan sesi ujian yang sama setelah autentikasi ulang.',
        });

        const token = signSessionToken({
          sub: cleanUsername,
          role: 'student',
          sid: student.sessionNonce,
          exp: (student.endsAt ?? now + 60 * 60_000) + 15 * 60_000,
        });

        return {
          ok: true as const,
          token,
          deviceToken: nextDeviceToken,
          student,
        };
      }

      // Status is 'belum_mulai' — check if another browser just logged into instructions within 20s
      if (
        student.sessionNonce &&
        student.lastHeartbeatAt &&
        now - student.lastHeartbeatAt < 20_000 &&
        (!deviceCookie || deviceCookie !== student.deviceToken)
      ) {
        return {
          ok: false as const,
          status: 403,
          error: 'Akun ini sedang dibuka pada perangkat atau tab lain.',
        };
      }

      const nextDeviceToken = deviceCookie || crypto.randomBytes(24).toString('hex');
      student.deviceToken = nextDeviceToken;
      student.sessionNonce = crypto.randomUUID();
      student.lastHeartbeatAt = now;

      appendAuditLog(state, {
        actor: cleanUsername,
        role: 'student',
        action: 'STUDENT_LOGIN',
        target: cleanUsername,
        detail: 'Peserta berhasil masuk ke halaman petunjuk ujian.',
      });

      const token = signSessionToken({
        sub: cleanUsername,
        role: 'student',
        sid: student.sessionNonce,
        exp: now + 6 * 60 * 60 * 1000,
      });

      return {
        ok: true as const,
        token,
        deviceToken: nextDeviceToken,
        student,
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    setCrossContextCookie(res, 'exam_token', result.token, 6 * 60 * 60 * 1000);
    setCrossContextCookie(res, 'exam_device_id', result.deviceToken, 24 * 60 * 60 * 1000);

    res.json({
      token: result.token,
      role: 'student',
      username: result.student.username,
      name: result.student.name,
      className: result.student.className,
      status: result.student.status,
    });
  });

  app.post('/api/auth/logout', async (req: AuthenticatedRequest, res) => {
    const token = getBearerOrCookieToken(req);
    const payload = token ? verifySessionToken(token) : null;

    if (payload && payload.role === 'student') {
      await withStoreLock((state) => {
        const student = state.students[payload.sub];
        if (student && student.sessionNonce === payload.sid) {
          if (student.locked && student.status === 'sedang_mengerjakan') {
            student.loggedOutExplicitly = true;
            student.status = 'terputus';
            appendAuditLog(state, {
              actor: student.username,
              role: 'student',
              action: 'STUDENT_LOGOUT_LOCKED',
              target: student.username,
              detail: 'Peserta keluar saat ujian berlangsung; akun dikunci dari login ulang.',
            });
          }
          student.sessionNonce = null;
        }
      });
    }

    clearCrossContextCookie(res, 'exam_token');
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Student Exam Endpoints (NEVER expose answer keys or explanations!)
  // ---------------------------------------------------------------------------
  app.get('/api/exam/session', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const payload = await withStoreLock((state) => {
      sweepExpiredAndDisconnectedSessions();
      const student = state.students[username];
      const now = Date.now();
      const config = state.config;

      if (
        (student.status === 'sedang_mengerjakan' || student.status === 'terputus') &&
        student.endsAt &&
        now >= student.endsAt
      ) {
        gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
        appendAuditLog(state, {
          actor: 'SYSTEM',
          role: 'system',
          action: 'AUTO_SUBMIT_EXPIRED',
          target: student.username,
          detail: `Waktu habis otomatis saat sinkronisasi sesi. Nilai: ${student.score}.`,
        });
      }

      const remainingMs =
        (student.status === 'sedang_mengerjakan' || student.status === 'terputus') && student.endsAt
          ? Math.max(0, student.endsAt - now)
          : 0;

      const isCompleted = student.status === 'selesai' || student.status === 'waktu_habis';

      return {
        username: student.username,
        name: student.name,
        className: student.className,
        status: student.status,
        locked: student.locked,
        startedAt: student.startedAt,
        endsAt: student.endsAt,
        submittedAt: student.submittedAt,
        serverNow: now,
        remainingMs,
        durationMinutes: config.durationMinutes,
        deadlineAt: config.deadlineAt,
        totalQuestions: QUESTION_BANK.length,
        violationCount: student.violationCount,
        maxViolations: config.maxViolations,
        violationPolicy: config.violationPolicy,
        endedByViolation: student.endedByViolation,
        // Score ONLY exposed if exam is completed AND teacher enabled showScoreToStudent
        scoreVisible: isCompleted && config.showScoreToStudent,
        score: isCompleted && config.showScoreToStudent ? student.score : null,
        correctCount: isCompleted && config.showScoreToStudent ? student.correctCount : null,
      };
    });

    res.json(payload);
  });

  app.post('/api/exam/start', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;

    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];
      const windowCheck = isExamWindowOpen(state.config, now);
      if (!windowCheck.open) {
        return { ok: false as const, status: 403, error: windowCheck.reason! };
      }

      if (student.status === 'selesai' || student.status === 'waktu_habis') {
        return { ok: false as const, status: 403, error: 'Ujian sudah selesai dan tidak dapat dimulai ulang.' };
      }

      if (student.status === 'belum_mulai') {
        const deadlineMs = Date.parse(state.config.deadlineAt);
        const durationEnd = now + state.config.durationMinutes * 60_000;
        const cappedEnd =
          !Number.isNaN(deadlineMs) && deadlineMs < durationEnd ? deadlineMs : durationEnd;

        student.startedAt = now;
        student.endsAt = cappedEnd;
        student.status = 'sedang_mengerjakan';
        student.locked = true;
        student.loggedOutExplicitly = false;
        student.lastHeartbeatAt = now;
        prepareStudentExamOrder(student, state.config);

        appendAuditLog(state, {
          actor: username,
          role: 'student',
          action: 'EXAM_STARTED',
          target: username,
          detail: `Ujian dimulai & akun dikunci. Berakhir pada ${new Date(cappedEnd).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB.`,
        });
      } else {
        // Resuming existing active session
        if (student.endsAt && now >= student.endsAt) {
          gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
          return { ok: false as const, status: 403, error: 'Waktu ujian telah berakhir.' };
        }
        student.status = 'sedang_mengerjakan';
        student.lastHeartbeatAt = now;
      }

      return {
        ok: true as const,
        questions: buildSanitizedQuestionsForStudent(student),
        startedAt: student.startedAt,
        endsAt: student.endsAt,
        serverNow: now,
        remainingMs: Math.max(0, (student.endsAt ?? now) - now),
        violationCount: student.violationCount,
        maxViolations: state.config.maxViolations,
        violationPolicy: state.config.violationPolicy,
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  app.get('/api/exam/questions', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];
      if (student.status === 'belum_mulai') {
        return { ok: false as const, status: 400, error: 'Ujian belum dimulai.' };
      }
      if (student.status === 'selesai' || student.status === 'waktu_habis') {
        return { ok: false as const, status: 403, error: 'Ujian sudah selesai.' };
      }
      if (student.endsAt && now >= student.endsAt) {
        gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
        return { ok: false as const, status: 403, error: 'Waktu ujian telah berakhir.' };
      }

      student.status = 'sedang_mengerjakan';
      student.lastHeartbeatAt = now;

      return {
        ok: true as const,
        questions: buildSanitizedQuestionsForStudent(student),
        startedAt: student.startedAt,
        endsAt: student.endsAt,
        serverNow: now,
        remainingMs: Math.max(0, (student.endsAt ?? now) - now),
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  app.post('/api/exam/answer', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const { questionId, displayOption } = req.body ?? {};
    const qId = Number(questionId);
    const validLetters: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

    if (!Number.isInteger(qId) || qId < 1 || qId > QUESTION_BANK.length) {
      res.status(400).json({ error: 'Nomor soal tidak valid.' });
      return;
    }
    if (!validLetters.includes(displayOption)) {
      res.status(400).json({ error: 'Pilihan jawaban tidak valid.' });
      return;
    }

    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];

      if (student.status !== 'sedang_mengerjakan' && student.status !== 'terputus') {
        return { ok: false as const, status: 403, error: 'Ujian tidak dalam status aktif.' };
      }
      if (student.endsAt && now >= student.endsAt) {
        gradeStudentExam(student, 'waktu_habis', student.endsAt, false);
        appendAuditLog(state, {
          actor: 'SYSTEM',
          role: 'system',
          action: 'AUTO_SUBMIT_EXPIRED',
          target: username,
          detail: `Waktu habis saat menyimpan jawaban. Nilai akhir: ${student.score}.`,
        });
        return { ok: false as const, status: 403, error: 'Waktu ujian telah habis.', expired: true };
      }

      const displayIndex = validLetters.indexOf(displayOption);
      const canonicalOrder = student.optionOrders?.[qId] ?? validLetters;
      const canonicalLetter = canonicalOrder[displayIndex];

      student.answers[qId] = canonicalLetter;
      student.status = 'sedang_mengerjakan';
      student.lastHeartbeatAt = now;

      return {
        ok: true as const,
        questionId: qId,
        displayOption,
        answeredCount: Object.keys(student.answers).length,
        serverNow: now,
        remainingMs: Math.max(0, (student.endsAt ?? now) - now),
      };
    });

    if (!result.ok) {
      res.status(result.status).json(result);
      return;
    }

    res.json(result);
  });

  app.post('/api/exam/heartbeat', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];

      if (student.status === 'selesai' || student.status === 'waktu_habis') {
        return {
          status: student.status,
          expired: true,
          serverNow: now,
          remainingMs: 0,
          violationCount: student.violationCount,
          endedByViolation: student.endedByViolation,
        };
      }

      if (student.status === 'sedang_mengerjakan' || student.status === 'terputus') {
        const deadlineMs = Date.parse(state.config.deadlineAt);
        const pastDeadline = !Number.isNaN(deadlineMs) && now > deadlineMs;
        if (!state.config.isExamActive || pastDeadline || (student.endsAt && now >= student.endsAt)) {
          gradeStudentExam(student, 'waktu_habis', Math.min(now, student.endsAt ?? now), false);
          appendAuditLog(state, {
            actor: 'SYSTEM',
            role: 'system',
            action: 'AUTO_SUBMIT_EXPIRED',
            target: username,
            detail: `Waktu ujian berakhir otomatis. Nilai: ${student.score} (${student.correctCount}/30).`,
          });
          return {
            status: 'waktu_habis' as const,
            expired: true,
            serverNow: now,
            remainingMs: 0,
            violationCount: student.violationCount,
            endedByViolation: student.endedByViolation,
          };
        }

        student.status = 'sedang_mengerjakan';
        student.lastHeartbeatAt = now;
        return {
          status: student.status,
          expired: false,
          serverNow: now,
          endsAt: student.endsAt,
          remainingMs: Math.max(0, (student.endsAt ?? now) - now),
          violationCount: student.violationCount,
          endedByViolation: student.endedByViolation,
        };
      }

      student.lastHeartbeatAt = now;
      return {
        status: student.status,
        expired: false,
        serverNow: now,
        remainingMs: 0,
        violationCount: student.violationCount,
        endedByViolation: false,
      };
    });

    res.json(result);
  });

  app.post('/api/exam/violation', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const { type, detail } = req.body ?? {};
    const allowedTypes: ViolationEvent['type'][] = [
      'tab_switch',
      'window_blur',
      'fullscreen_exit',
      'copy_attempt',
      'shortcut_blocked',
      'context_menu',
    ];

    if (!allowedTypes.includes(type)) {
      res.status(400).json({ error: 'Jenis pelanggaran tidak valid.' });
      return;
    }

    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];
      if (student.status !== 'sedang_mengerjakan' && student.status !== 'terputus') {
        return {
          recorded: false,
          status: student.status,
          violationCount: student.violationCount,
          policy: state.config.violationPolicy,
          maxViolations: state.config.maxViolations,
          autoSubmitted: false,
        };
      }

      const event: ViolationEvent = {
        id: crypto.randomUUID(),
        type,
        detail: typeof detail === 'string' ? detail.slice(0, 200) : type,
        timestamp: now,
      };
      student.violations.push(event);
      student.violationCount += 1;

      appendAuditLog(state, {
        actor: username,
        role: 'student',
        action: 'VIOLATION_RECORDED',
        target: username,
        detail: `Pelanggaran ke-${student.violationCount} (${type}): ${event.detail}`,
      });

      let autoSubmitted = false;
      if (
        state.config.violationPolicy === 'auto_submit' &&
        student.violationCount >= state.config.maxViolations
      ) {
        gradeStudentExam(student, 'selesai', now, true);
        autoSubmitted = true;
        appendAuditLog(state, {
          actor: 'SYSTEM',
          role: 'system',
          action: 'AUTO_SUBMIT_VIOLATION',
          target: username,
          detail: `Ujian diakhiri otomatis karena mencapai batas ${state.config.maxViolations} pelanggaran. Nilai: ${student.score}.`,
        });
      }

      return {
        recorded: true,
        status: student.status,
        violationCount: student.violationCount,
        policy: state.config.violationPolicy,
        maxViolations: state.config.maxViolations,
        autoSubmitted,
      };
    });

    res.json(result);
  });

  app.post('/api/exam/submit', requireAuth('student'), async (req: AuthenticatedRequest, res) => {
    const username = req.session!.sub;
    const result = await withStoreLock((state) => {
      const now = Date.now();
      const student = state.students[username];

      if (student.status === 'belum_mulai') {
        return { ok: false as const, status: 400, error: 'Ujian belum dimulai.' };
      }
      if (student.status !== 'selesai' && student.status !== 'waktu_habis') {
        const finalStatus = student.endsAt && now >= student.endsAt ? 'waktu_habis' : 'selesai';
        gradeStudentExam(student, finalStatus, now, false);
        appendAuditLog(state, {
          actor: username,
          role: 'student',
          action: 'EXAM_SUBMITTED',
          target: username,
          detail: `Peserta menyelesaikan dan mengumpulkan ujian (${student.correctCount}/30 benar, nilai ${student.score}).`,
        });
      }

      const showScore = state.config.showScoreToStudent;
      return {
        ok: true as const,
        status: student.status,
        submittedAt: student.submittedAt,
        scoreVisible: showScore,
        score: showScore ? student.score : null,
        correctCount: showScore ? student.correctCount : null,
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  // ---------------------------------------------------------------------------
  // Teacher Admin Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAuth('admin'), (_req, res) => {
    sweepExpiredAndDisconnectedSessions();
    const store = getStoreSnapshot();
    const now = Date.now();
    const studentsList = Object.values(store.students)
      .sort((a, b) => a.no - b.no)
      .map((s) => formatAdminStudentSummary(s, now));

    const completed = studentsList.filter((s) => s.status === 'selesai' || s.status === 'waktu_habis');
    const scores = completed.map((s) => s.score);
    const avgScore =
      scores.length > 0 ? Number((scores.reduce((acc, v) => acc + v, 0) / scores.length).toFixed(2)) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;

    // Item analysis across completed exams (or all exams with answers)
    const completedRecords = Object.values(store.students).filter(
      (s) => s.status === 'selesai' || s.status === 'waktu_habis'
    );
    const denom = completedRecords.length;

    const itemAnalysis = QUESTION_BANK.map((q) => {
      let correctCount = 0;
      let wrongCount = 0;
      let unansweredCount = 0;
      for (const s of completedRecords) {
        const ans = s.answers[q.id];
        if (!ans) unansweredCount++;
        else if (ans === q.correctOption) correctCount++;
        else wrongCount++;
      }
      const correctPct = denom > 0 ? Number(((correctCount / denom) * 100).toFixed(1)) : 0;
      const wrongPct = denom > 0 ? Number(((wrongCount / denom) * 100).toFixed(1)) : 0;
      const unansweredPct = denom > 0 ? Number(((unansweredCount / denom) * 100).toFixed(1)) : 0;
      return {
        id: q.id,
        topic: q.topic,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
        correctOption: q.correctOption,
        explanation: q.explanation,
        correctCount,
        wrongCount,
        unansweredCount,
        correctPct,
        wrongPct,
        unansweredPct,
      };
    });

    let easiestQuestion: { id: number; correctPct: number } | null = null;
    let hardestQuestion: { id: number; correctPct: number } | null = null;
    if (denom > 0) {
      const sortedByCorrect = [...itemAnalysis].sort((a, b) => b.correctPct - a.correctPct);
      easiestQuestion = { id: sortedByCorrect[0].id, correctPct: sortedByCorrect[0].correctPct };
      hardestQuestion = {
        id: sortedByCorrect[sortedByCorrect.length - 1].id,
        correctPct: sortedByCorrect[sortedByCorrect.length - 1].correctPct,
      };
    }

    res.json({
      serverNow: now,
      config: store.config,
      summary: {
        totalStudents: studentsList.length,
        belumMulai: studentsList.filter((s) => s.status === 'belum_mulai').length,
        sedangMengerjakan: studentsList.filter((s) => s.status === 'sedang_mengerjakan').length,
        selesai: studentsList.filter((s) => s.status === 'selesai').length,
        waktuHabis: studentsList.filter((s) => s.status === 'waktu_habis').length,
        terputus: studentsList.filter((s) => s.status === 'terputus').length,
        withViolations: studentsList.filter((s) => s.violationCount > 0).length,
        initializedCredentials: studentsList.filter((s) => s.hasPassword).length,
        avgScore,
        maxScore,
        minScore,
      },
      students: studentsList,
      itemAnalysis,
      easiestQuestion,
      hardestQuestion,
      auditLogs: store.auditLogs.slice(0, 200),
    });
  });

  app.get('/api/admin/students/:username/answers', requireAuth('admin'), (req, res) => {
    const clean = String(req.params.username || '').trim().toUpperCase();
    const store = getStoreSnapshot();
    const student = store.students[clean];
    if (!student) {
      res.status(404).json({ error: 'Peserta tidak ditemukan.' });
      return;
    }

    const details = QUESTION_BANK.map((q) => {
      const studentAnswer = student.answers[q.id] ?? null;
      return {
        id: q.id,
        topic: q.topic,
        studentAnswer,
        correctOption: q.correctOption,
        isCorrect: studentAnswer !== null && studentAnswer === q.correctOption,
      };
    });

    res.json({
      username: student.username,
      name: student.name,
      className: student.className,
      status: student.status,
      score: student.score,
      details,
    });
  });

  app.patch('/api/admin/students/:username', requireAuth('admin'), async (req, res) => {
    const clean = String(req.params.username || '').trim().toUpperCase();
    const { name, className, newPassword } = req.body ?? {};

    const result = await withStoreLock((state) => {
      const student = state.students[clean];
      if (!student) {
        return { ok: false as const, status: 404, error: 'Peserta tidak ditemukan.' };
      }

      const changes: string[] = [];
      if (typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 120) {
        student.name = name.trim();
        changes.push('nama');
      }
      if (typeof className === 'string' && className.trim().length >= 1 && className.trim().length <= 40) {
        student.className = className.trim();
        changes.push('kelas');
      }
      if (typeof newPassword === 'string' && newPassword.trim().length > 0) {
        if (student.status !== 'belum_mulai') {
          return {
            ok: false as const,
            status: 400,
            error: 'Kredensial hanya dapat diatur ulang sebelum peserta memulai ujian.',
          };
        }
        if (newPassword.trim().length < 4) {
          return { ok: false as const, status: 400, error: 'Password minimal 4 karakter.' };
        }
        student.passwordHash = hashPassword(newPassword.trim());
        changes.push('password');
      }

      if (changes.length > 0) {
        appendAuditLog(state, {
          actor: state.admin.username,
          role: 'admin',
          action: 'STUDENT_UPDATED',
          target: clean,
          detail: `Memperbarui ${changes.join(', ')} peserta ${clean}.`,
        });
      }

      return { ok: true as const, student: formatAdminStudentSummary(student) };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  app.post('/api/admin/students/bulk-credentials', requireAuth('admin'), async (req, res) => {
    const { mode, rawText, onlyUninitialized } = req.body ?? {};

    const result = await withStoreLock((state) => {
      const updatedUsernames: string[] = [];
      const generatedList: Array<{ no: number; username: string; name: string; password: string }> = [];

      if (mode === 'generate') {
        for (const student of Object.values(state.students).sort((a, b) => a.no - b.no)) {
          if (student.status !== 'belum_mulai') continue;
          if (onlyUninitialized && student.passwordHash) continue;
          const pwd = generateReadablePassword(8);
          student.passwordHash = hashPassword(pwd);
          updatedUsernames.push(student.username);
          generatedList.push({
            no: student.no,
            username: student.username,
            name: student.name,
            password: pwd,
          });
        }
        appendAuditLog(state, {
          actor: state.admin.username,
          role: 'admin',
          action: 'BULK_GENERATE_CREDENTIALS',
          target: 'XI01-XI33',
          detail: `Membuat kredensial acak ter-hash untuk ${updatedUsernames.length} akun siswa.`,
        });
        return { ok: true as const, updatedCount: updatedUsernames.length, generatedList };
      }

      if (mode === 'import' && typeof rawText === 'string') {
        const lines = rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        for (const line of lines) {
          const match = line.match(/\b(XI\d{2})\b[\s,;\t|]+([A-Za-z0-9!@#$%^&*_\-]{4,32})/i);
          if (!match) continue;
          const uname = match[1].toUpperCase();
          const pwd = match[2].trim();
          const student = state.students[uname];
          if (!student || student.status !== 'belum_mulai') continue;
          student.passwordHash = hashPassword(pwd);
          updatedUsernames.push(uname);
        }

        if (updatedUsernames.length === 0) {
          return {
            ok: false as const,
            status: 400,
            error:
              'Tidak ada pasangan Username (XI01–XI33) dan Password yang valid ditemukan. Pastikan format: XI01 PASSWORD atau No XI01 PASSWORD.',
          };
        }

        appendAuditLog(state, {
          actor: state.admin.username,
          role: 'admin',
          action: 'BULK_IMPORT_CREDENTIALS',
          target: 'XI01-XI33',
          detail: `Mengimpor dan mengamankan (scrypt hash) kredensial untuk ${updatedUsernames.length} akun siswa.`,
        });

        return { ok: true as const, updatedCount: updatedUsernames.length, generatedList: [] };
      }

      return { ok: false as const, status: 400, error: 'Mode impor kredensial tidak valid.' };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  app.post('/api/admin/students/:username/authorize-resume', requireAuth('admin'), async (req, res) => {
    const clean = String(req.params.username || '').trim().toUpperCase();
    const { reason } = req.body ?? {};

    const result = await withStoreLock((state) => {
      const student = state.students[clean];
      if (!student) {
        return { ok: false as const, status: 404, error: 'Peserta tidak ditemukan.' };
      }
      if (student.status !== 'sedang_mengerjakan' && student.status !== 'terputus') {
        return {
          ok: false as const,
          status: 400,
          error: 'Izin lanjut sesi hanya berlaku untuk peserta yang sedang mengerjakan atau terputus.',
        };
      }
      student.resumeAuthorizedByAdmin = true;
      student.loggedOutExplicitly = false;
      appendAuditLog(state, {
        actor: state.admin.username,
        role: 'admin',
        action: 'AUTHORIZE_RESUME',
        target: clean,
        detail: `Guru mengizinkan peserta ${clean} melanjutkan sesi pada perangkat pengganti. Alasan: ${
          typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 200) : 'Gangguan teknis'
        }.`,
      });
      return { ok: true as const, student: formatAdminStudentSummary(student) };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/students/:username/reset-exam', requireAuth('admin'), async (req, res) => {
    const clean = String(req.params.username || '').trim().toUpperCase();
    const { reason } = req.body ?? {};

    if (typeof reason !== 'string' || reason.trim().length < 5) {
      res.status(400).json({
        error: 'Reset ujian peserta wajib menyertakan alasan minimal 5 karakter untuk pencatatan audit.',
      });
      return;
    }

    const result = await withStoreLock((state) => {
      const student = state.students[clean];
      if (!student) {
        return { ok: false as const, status: 404, error: 'Peserta tidak ditemukan.' };
      }
      const prevStatus = student.status;
      const prevScore = student.score;

      student.status = 'belum_mulai';
      student.locked = false;
      student.loggedOutExplicitly = false;
      student.resumeAuthorizedByAdmin = false;
      student.sessionNonce = null;
      student.deviceToken = null;
      student.lastHeartbeatAt = null;
      student.startedAt = null;
      student.endsAt = null;
      student.submittedAt = null;
      student.durationSeconds = null;
      student.questionOrder = [];
      student.optionOrders = {};
      student.answers = {};
      student.violations = [];
      student.violationCount = 0;
      student.endedByViolation = false;
      student.correctCount = 0;
      student.wrongCount = 0;
      student.unansweredCount = QUESTION_BANK.length;
      student.score = 0;

      appendAuditLog(state, {
        actor: state.admin.username,
        role: 'admin',
        action: 'ADMIN_RESET_EXAM',
        target: clean,
        detail: `Reset sesi ujian ${clean} (sebelumnya ${prevStatus}, nilai ${prevScore}). Alasan: ${reason.trim().slice(0, 250)}.`,
      });

      return { ok: true as const, student: formatAdminStudentSummary(student) };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.patch('/api/admin/config', requireAuth('admin'), async (req, res) => {
    const body = req.body ?? {};
    const validPolicies: ViolationPolicy[] = ['log_only', 'warn', 'auto_submit'];

    const result = await withStoreLock((state) => {
      const cfg = state.config;
      if (typeof body.durationMinutes === 'number' && body.durationMinutes >= 5 && body.durationMinutes <= 300) {
        cfg.durationMinutes = Math.round(body.durationMinutes);
      }
      if (typeof body.isExamActive === 'boolean') {
        cfg.isExamActive = body.isExamActive;
      }
      if (typeof body.scheduledOpenAt === 'string') {
        cfg.scheduledOpenAt = body.scheduledOpenAt.trim().slice(0, 64);
      }
      if (typeof body.deadlineAt === 'string' && body.deadlineAt.trim().length > 0) {
        cfg.deadlineAt = body.deadlineAt.trim().slice(0, 64);
      }
      if (typeof body.maxViolations === 'number' && body.maxViolations >= 1 && body.maxViolations <= 50) {
        cfg.maxViolations = Math.round(body.maxViolations);
      }
      if (validPolicies.includes(body.violationPolicy)) {
        cfg.violationPolicy = body.violationPolicy;
      }
      if (typeof body.shuffleQuestions === 'boolean') {
        cfg.shuffleQuestions = body.shuffleQuestions;
      }
      if (typeof body.shuffleOptions === 'boolean') {
        cfg.shuffleOptions = body.shuffleOptions;
      }
      if (typeof body.showScoreToStudent === 'boolean') {
        cfg.showScoreToStudent = body.showScoreToStudent;
      }
      cfg.updatedAt = Date.now();

      appendAuditLog(state, {
        actor: state.admin.username,
        role: 'admin',
        action: 'CONFIG_UPDATED',
        target: 'EXAM_CONFIG',
        detail: `Pengaturan diperbarui: aktif=${cfg.isExamActive}, durasi=${cfg.durationMinutes}m, kebijakan=${cfg.violationPolicy}, tampilNilai=${cfg.showScoreToStudent}.`,
      });

      return cfg;
    });

    res.json({ config: result });
  });

  // ---------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Production Bundle
  // ---------------------------------------------------------------------------
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIMULASI UJIAN MATEMATIKA XI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export type ExamStatus =
  | 'belum_mulai'
  | 'sedang_mengerjakan'
  | 'selesai'
  | 'waktu_habis'
  | 'terputus';

export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';
export type ViolationPolicy = 'log_only' | 'warn' | 'auto_submit';

export interface AuthStatusResponse {
  adminClaimed: boolean;
  envAdminConfigured: boolean;
  adminUsername: string;
  initializedStudentsCount: number;
  totalStudentsCount: number;
  activeUser: {
    role: 'student' | 'admin';
    username: string;
    name: string;
  } | null;
  examPublicInfo: {
    title: string;
    durationMinutes: number;
    isExamActive: boolean;
    scheduledOpenAt: string;
    deadlineAt: string;
    serverNow: number;
  };
}

export interface StudentSessionInfo {
  username: string;
  name: string;
  className: string;
  status: ExamStatus;
  locked: boolean;
  startedAt: number | null;
  endsAt: number | null;
  submittedAt: number | null;
  serverNow: number;
  remainingMs: number;
  durationMinutes: number;
  deadlineAt: string;
  totalQuestions: number;
  violationCount: number;
  maxViolations: number;
  violationPolicy: ViolationPolicy;
  endedByViolation: boolean;
  scoreVisible: boolean;
  score: number | null;
  correctCount: number | null;
}

export interface ExamQuestionItem {
  id: number;
  displayNumber: number;
  topic: string;
  prompt: string;
  imageUrl?: string;
  imageAlt?: string;
  options: Array<{ key: OptionLetter; text: string }>;
  selectedDisplayKey: OptionLetter | null;
}

export interface AdminConfig {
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

export interface ViolationLogItem {
  id: string;
  type: string;
  detail: string;
  timestamp: number;
}

export interface AdminStudentSummary {
  no: number;
  username: string;
  name: string;
  className: string;
  hasPassword: boolean;
  status: ExamStatus;
  locked: boolean;
  resumeAuthorizedByAdmin: boolean;
  startedAt: number | null;
  endsAt: number | null;
  submittedAt: number | null;
  durationSeconds: number | null;
  remainingMs: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  violationCount: number;
  violations: ViolationLogItem[];
  endedByViolation: boolean;
  lastHeartbeatAt: number | null;
}

export interface AdminItemAnalysis {
  id: number;
  topic: string;
  prompt: string;
  imageUrl?: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
  explanation: string;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  correctPct: number;
  wrongPct: number;
  unansweredPct: number;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  role: 'admin' | 'student' | 'system';
  action: string;
  target: string;
  detail: string;
  timestamp: number;
}

export interface AdminOverviewResponse {
  serverNow: number;
  config: AdminConfig;
  summary: {
    totalStudents: number;
    belumMulai: number;
    sedangMengerjakan: number;
    selesai: number;
    waktuHabis: number;
    terputus: number;
    withViolations: number;
    initializedCredentials: number;
    avgScore: number;
    maxScore: number;
    minScore: number;
  };
  students: AdminStudentSummary[];
  itemAnalysis: AdminItemAnalysis[];
  easiestQuestion: { id: number; correctPct: number } | null;
  hardestQuestion: { id: number; correctPct: number } | null;
  auditLogs: AuditLogEntry[];
}

import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Cloud,
  CloudUpload,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../lib/api';
import {
  signInTeacherWithGoogle,
  signOutFirebase,
  subscribeFirebaseAuth,
  syncSnapshotToFirestore,
} from '../lib/firebase';
import type {
  AdminConfig,
  AdminOverviewResponse,
  AdminStudentSummary,
  ExamStatus,
  OptionLetter,
  ViolationPolicy,
} from '../types';
import { MathText } from './MathText';

interface TeacherDashboardProps {
  adminUsername: string;
  onLogout: () => Promise<void>;
}

type AdminTab =
  | 'summary'
  | 'students'
  | 'monitoring'
  | 'results'
  | 'analysis'
  | 'settings'
  | 'export';

function formatTimeWIB(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTimeWIB(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(sec: number | null): string {
  if (sec === null || sec === undefined) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}d`;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getStatusMeta(status: ExamStatus, violationCount: number): {
  label: string;
  className: string;
} {
  if (violationCount > 0 && (status === 'sedang_mengerjakan' || status === 'terputus')) {
    return {
      label:
        status === 'terputus'
          ? `Terputus · ${violationCount} Pelanggaran`
          : `Mengerjakan · ${violationCount} Pelanggaran`,
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  switch (status) {
    case 'belum_mulai':
      return { label: 'Belum Mulai', className: 'bg-slate-100 text-slate-700 border-slate-200' };
    case 'sedang_mengerjakan':
      return { label: 'Sedang Mengerjakan', className: 'bg-sky-50 text-sky-800 border-sky-200' };
    case 'selesai':
      return { label: 'Selesai', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'waktu_habis':
      return { label: 'Waktu Habis', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' };
    case 'terputus':
      return { label: 'Terputus', className: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  adminUsername,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('summary');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [monitorFilter, setMonitorFilter] = useState<string>('all');

  // Modals
  const [editingStudent, setEditingStudent] = useState<AdminStudentSummary | null>(null);
  const [editName, setEditName] = useState('');
  const [editClass, setEditClass] = useState('');
  const [editPassword, setEditPassword] = useState('');

  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<'import' | 'generate'>('import');
  const [bulkText, setBulkText] = useState('');
  const [generatedCreds, setGeneratedCreds] = useState<
    Array<{ no: number; username: string; name: string; password: string }>
  >([]);

  const [resetTarget, setResetTarget] = useState<AdminStudentSummary | null>(null);
  const [resetReason, setResetReason] = useState('');

  const [inspectTarget, setInspectTarget] = useState<{
    student: AdminStudentSummary;
    details: Array<{
      id: number;
      topic: string;
      studentAnswer: OptionLetter | null;
      correctOption: OptionLetter;
      isCorrect: boolean;
    }>;
  } | null>(null);

  // Settings draft
  const [configDraft, setConfigDraft] = useState<AdminConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Firebase Cloud Sync
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const fetchOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setOverview(data);
      setConfigDraft((prev) => prev ?? data.config);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data dashboard.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview(false);
    const interval = setInterval(() => {
      fetchOverview(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchOverview]);

  useEffect(() => {
    return subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
    });
  }, []);

  const filteredStudents = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.students.filter((s) => {
      const matchesSearch =
        !q ||
        s.username.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (monitorFilter === 'all') return true;
      if (monitorFilter === 'violations') return s.violationCount > 0;
      return s.status === monitorFilter;
    });
  }, [overview, searchQuery, monitorFilter]);

  const handleSaveStudentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      await apiRequest(`/api/admin/students/${editingStudent.username}`, {
        method: 'PATCH',
        body: {
          name: editName.trim(),
          className: editClass.trim(),
          newPassword: editPassword.trim() || undefined,
        },
      });
      setEditingStudent(null);
      setEditPassword('');
      await fetchOverview(true);
      showToast(`Data ${editingStudent.username} berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui data peserta.');
    }
  };

  const handleBulkCredentials = async () => {
    try {
      const res = await apiRequest<{
        updatedCount: number;
        generatedList: Array<{ no: number; username: string; name: string; password: string }>;
      }>('/api/admin/students/bulk-credentials', {
        method: 'POST',
        body:
          bulkMode === 'import'
            ? { mode: 'import', rawText: bulkText }
            : { mode: 'generate', onlyUninitialized: false },
      });

      await fetchOverview(true);
      if (bulkMode === 'generate') {
        setGeneratedCreds(res.generatedList);
        showToast(`Berhasil membuat ${res.updatedCount} password acak terenkripsi.`);
      } else {
        setBulkModalOpen(false);
        setBulkText('');
        showToast(`Berhasil mengimpor kredensial untuk ${res.updatedCount} akun siswa.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses kredensial massal.');
    }
  };

  const handleAuthorizeResume = async (username: string) => {
    try {
      await apiRequest(`/api/admin/students/${username}/authorize-resume`, {
        method: 'POST',
        body: { reason: 'Diizinkan oleh guru pengawas melalui dashboard monitoring' },
      });
      await fetchOverview(true);
      showToast(`Izin lanjut sesi diberikan untuk ${username}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memberikan izin lanjut sesi.');
    }
  };

  const handleResetExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/api/admin/students/${resetTarget.username}/reset-exam`, {
        method: 'POST',
        body: { reason: resetReason.trim() },
      });
      setResetTarget(null);
      setResetReason('');
      await fetchOverview(true);
      showToast(`Sesi ujian ${resetTarget.username} berhasil direset dan dicatat di log audit.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset sesi ujian.');
    }
  };

  const handleInspectAnswers = async (student: AdminStudentSummary) => {
    try {
      const res = await apiRequest<{
        details: Array<{
          id: number;
          topic: string;
          studentAnswer: OptionLetter | null;
          correctOption: OptionLetter;
          isCorrect: boolean;
        }>;
      }>(`/api/admin/students/${student.username}/answers`);
      setInspectTarget({ student, details: res.details });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat jawaban peserta.');
    }
  };

  const handleSaveConfig = async (e?: React.FormEvent, override?: Partial<AdminConfig>) => {
    if (e) e.preventDefault();
    if (!configDraft) return;
    setSavingConfig(true);
    try {
      const payload = { ...configDraft, ...(override || {}) };
      const res = await apiRequest<{ config: AdminConfig }>('/api/admin/config', {
        method: 'PATCH',
        body: payload,
      });
      setConfigDraft(res.config);
      await fetchOverview(true);
      showToast('Pengaturan ujian berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleGoogleSync = async () => {
    if (!overview) return;
    setSyncingCloud(true);
    try {
      let currentUser = firebaseUser;
      if (!currentUser) {
        currentUser = await signInTeacherWithGoogle();
      }
      const res = await syncSnapshotToFirestore(overview.config, overview.students);
      showToast(
        `Berhasil sinkronisasi ${res.syncedCount} peserta & konfigurasi ke Cloud Firestore (${currentUser.email}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal sinkronisasi ke Cloud Firestore.');
    } finally {
      setSyncingCloud(false);
    }
  };

  // Excel Exports (SheetJS)
  const exportExcelResults = () => {
    if (!overview) return;
    const wb = XLSX.utils.book_new();

    const hasilRows = overview.students.map((s) => ({
      No: s.no,
      Username: s.username,
      'Nama Peserta': s.name,
      Kelas: s.className,
      'Status Ujian': getStatusMeta(s.status, s.violationCount).label,
      Benar: s.correctCount,
      Salah: s.wrongCount,
      'Tidak Dijawab': s.unansweredCount,
      'Nilai Akhir': s.score,
      'Durasi Pengerjaan': formatDuration(s.durationSeconds),
      Pelanggaran: s.violationCount,
      'Waktu Mulai': formatDateTimeWIB(s.startedAt),
      'Waktu Selesai': formatDateTimeWIB(s.submittedAt),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hasilRows), 'Hasil Ujian');

    const analisisRows = overview.itemAnalysis.map((item) => ({
      'No Soal': item.id,
      Materi: item.topic,
      'Kunci Jawaban': item.correctOption,
      'Jawab Benar': item.correctCount,
      'Jawab Salah': item.wrongCount,
      'Tidak Jawab': item.unansweredCount,
      '% Benar': item.correctPct,
      '% Salah': item.wrongPct,
      '% Tidak Jawab': item.unansweredPct,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(analisisRows), 'Analisis Butir Soal');

    XLSX.writeFile(wb, 'Hasil_Simulasi_Matematika_XI.xlsx');
  };

  const exportExcelStudents = () => {
    if (!overview) return;
    const rows = overview.students.map((s) => ({
      No: s.no,
      Username: s.username,
      'Nama Siswa': s.name,
      Kelas: s.className,
      'Kredensial Aktif': s.hasPassword ? 'Sudah Diatur' : 'Belum Diatur',
      Status: s.status,
      'Waktu Mulai': formatDateTimeWIB(s.startedAt),
      'Waktu Selesai': formatDateTimeWIB(s.submittedAt),
      'Durasi (Detik)': s.durationSeconds ?? 0,
      Nilai: s.score,
      Pelanggaran: s.violationCount,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Data Peserta');
    XLSX.writeFile(wb, 'Rekap_Peserta_Matematika_XI.xlsx');
  };

  const exportExcelAnalysis = () => {
    if (!overview) return;
    const rows = overview.itemAnalysis.map((item) => ({
      'No Soal': item.id,
      Topik: item.topic,
      'Kunci Jawaban': item.correctOption,
      'Benar (Siswa)': item.correctCount,
      'Salah (Siswa)': item.wrongCount,
      'Kosong (Siswa)': item.unansweredCount,
      'Persentase Benar (%)': item.correctPct,
      'Persentase Salah (%)': item.wrongPct,
      'Persentase Kosong (%)': item.unansweredPct,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Analisis Soal');
    XLSX.writeFile(wb, 'Analisis_Butir_Soal_Matematika_XI.xlsx');
  };

  const downloadGeneratedCredentials = () => {
    if (generatedCreds.length === 0) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        generatedCreds.map((c) => ({
          No: c.no,
          Username: c.username,
          Nama: c.name,
          Password: c.password,
        }))
      ),
      'Kredensial Siswa XI'
    );
    XLSX.writeFile(wb, 'Kredensial_33_Siswa_Matematika_XI.xlsx');
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'summary', label: 'Ringkasan', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'Data Peserta', icon: <Users className="w-4 h-4" /> },
    { id: 'monitoring', label: 'Monitoring Ujian', icon: <Eye className="w-4 h-4" /> },
    { id: 'results', label: 'Hasil Ujian', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'analysis', label: 'Analisis Butir Soal', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: 'Pengaturan Ujian', icon: <Settings className="w-4 h-4" /> },
    { id: 'export', label: 'Ekspor Data', icon: <Download className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop + Mobile Drawer */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#0F294A] text-white flex flex-col border-r border-[#1A3B66] transition-transform lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight truncate">DASHBOARD GURU XI</div>
            <div className="text-xs text-sky-200 truncate">Admin: {adminUsername}</div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-sky-200 hover:bg-white/10"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Menu Dashboard Guru">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={handleGoogleSync}
            disabled={syncingCloud || !overview}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-sky-100 transition-colors"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>
              {syncingCloud
                ? 'Menyinkronkan...'
                : firebaseUser
                  ? 'Sinkronisasi Firestore'
                  : 'Hubungkan Firestore'}
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/20 hover:bg-white/10 text-xs font-medium text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Dashboard</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                SIMULASI UJIAN MATEMATIKA XI · 33 Peserta · 30 Soal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {overview && (
              <button
                type="button"
                onClick={() =>
                  handleSaveConfig(undefined, { isExamActive: !overview.config.isExamActive })
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  overview.config.isExamActive
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                }`}
              >
                {overview.config.isExamActive ? 'Ujian Aktif (Klik Tutup)' : 'Ujian Ditutup (Klik Buka)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchOverview(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Perbarui</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {toastMsg && (
            <div className="no-print p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{toastMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToastMsg('')}
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="no-print p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                className="text-red-700 hover:text-red-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading && !overview ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              Memuat data dashboard guru...
            </div>
          ) : overview ? (
            <>
              {/* TAB 1: RINGKASAN */}
              {activeTab === 'summary' && (
                <div className="space-y-6">
                  {overview.summary.initializedCredentials < 33 && (
                    <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <KeyRound className="w-5 h-5 text-sky-800 shrink-0 mt-0.5" />
                        <div className="text-sm text-sky-950">
                          <div className="font-bold">
                            Kredensial Siswa Aktif: {overview.summary.initializedCredentials} / 33
                            Akun
                          </div>
                          <p className="text-xs text-sky-800 mt-0.5">
                            Impor daftar password awal XI01–XI33 atau buat password acak agar seluruh
                            peserta dapat login ke ujian.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('students');
                          setBulkModalOpen(true);
                        }}
                        className="px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66] whitespace-nowrap shrink-0"
                      >
                        Atur Kredensial 33 Siswa
                      </button>
                    </div>
                  )}

                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Total Peserta</div>
                      <div className="text-2xl font-bold text-slate-900 tabular-nums">
                        {overview.summary.totalStudents}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        Kredensial siap: {overview.summary.initializedCredentials}/33
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Belum Mulai</div>
                      <div className="text-2xl font-bold text-slate-700 tabular-nums">
                        {overview.summary.belumMulai}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">Akun belum masuk soal</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Sedang Mengerjakan</div>
                      <div className="text-2xl font-bold text-sky-700 tabular-nums">
                        {overview.summary.sedangMengerjakan}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        Terputus: {overview.summary.terputus}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Sudah Selesai</div>
                      <div className="text-2xl font-bold text-emerald-700 tabular-nums">
                        {overview.summary.selesai + overview.summary.waktuHabis}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        Waktu habis: {overview.summary.waktuHabis}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Peserta Bermasalah / Pelanggaran</div>
                      <div className="text-2xl font-bold text-amber-700 tabular-nums">
                        {overview.summary.withViolations}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">Tercatat sistem pengawasan</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Rata-Rata Nilai</div>
                      <div className="text-2xl font-bold text-[#0F294A] tabular-nums font-mono">
                        {overview.summary.avgScore}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">Skala 0 – 100</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Nilai Tertinggi</div>
                      <div className="text-2xl font-bold text-emerald-700 tabular-nums font-mono">
                        {overview.summary.maxScore}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">Dari ujian selesai</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Nilai Terendah</div>
                      <div className="text-2xl font-bold text-rose-700 tabular-nums font-mono">
                        {overview.summary.minScore}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">Dari ujian selesai</div>
                    </div>
                  </div>

                  {/* Cloud Firestore Sync + Exam Schedule Info */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <Cloud className="w-4 h-4 text-sky-700" />
                        <span>Sinkronisasi Cloud Firestore</span>
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed mb-4">
                        Hubungkan akun Google guru untuk mencadangkan konfigurasi ujian dan rekap
                        hasil seluruh 33 peserta ke database Cloud Firestore yang dilindungi oleh
                        Firestore Security Rules.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleGoogleSync}
                          disabled={syncingCloud}
                          className="px-4 py-2 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          {syncingCloud
                            ? 'Menyinkronkan...'
                            : firebaseUser
                              ? 'Sinkronkan Sekarang ke Firestore'
                              : 'Login Google & Sinkronkan'}
                        </button>
                        {firebaseUser && (
                          <button
                            type="button"
                            onClick={() => signOutFirebase()}
                            className="px-3 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
                          >
                            Putuskan ({firebaseUser.email})
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        <span>Ringkasan Konfigurasi Aktif</span>
                      </h2>
                      <div className="space-y-2 text-xs text-slate-700">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Batas Akhir Akses</span>
                          <span className="font-semibold tabular-nums">
                            {new Date(overview.config.deadlineAt).toLocaleString('id-ID', {
                              timeZone: 'Asia/Jakarta',
                            })}{' '}
                            WIB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Durasi Ujian</span>
                          <span className="font-semibold tabular-nums">
                            {overview.config.durationMinutes} menit
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Kebijakan Pelanggaran</span>
                          <span className="font-semibold">
                            {overview.config.violationPolicy === 'log_only'
                              ? 'Hanya Mencatat'
                              : overview.config.violationPolicy === 'warn'
                                ? 'Beri Peringatan'
                                : `Auto-Submit (${overview.config.maxViolations}x)`}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Tampilkan Nilai ke Siswa</span>
                          <span className="font-semibold">
                            {overview.config.showScoreToStudent ? 'Ditampilkan' : 'Disembunyikan'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: DATA PESERTA */}
              {activeTab === 'students' && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari username, nama, atau kelas..."
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setGeneratedCreds([]);
                          setBulkModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Impor / Atur 33 Password</span>
                      </button>
                      <button
                        type="button"
                        onClick={exportExcelStudents}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Daftar Peserta</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-3">No</th>
                            <th className="py-3 px-3">Username</th>
                            <th className="py-3 px-3">Nama Siswa</th>
                            <th className="py-3 px-3">Kelas</th>
                            <th className="py-3 px-3">Status Ujian</th>
                            <th className="py-3 px-3">Mulai</th>
                            <th className="py-3 px-3">Selesai</th>
                            <th className="py-3 px-3">Durasi</th>
                            <th className="py-3 px-3 text-right">Nilai</th>
                            <th className="py-3 px-3 text-right">Pelanggaran</th>
                            <th className="py-3 px-3 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredStudents.map((s) => {
                            const statusMeta = getStatusMeta(s.status, s.violationCount);
                            return (
                              <tr key={s.username} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums">
                                  {s.no}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                                  {s.username}
                                  {!s.hasPassword && (
                                    <span className="ml-1.5 text-[10px] text-rose-600 font-sans">
                                      (belum aktif)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-900">{s.name}</td>
                                <td className="py-2.5 px-3 text-slate-600">{s.className}</td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`inline-block px-2 py-0.5 text-xs font-medium rounded border ${statusMeta.className}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-xs font-mono text-slate-600 tabular-nums">
                                  {formatTimeWIB(s.startedAt)}
                                </td>
                                <td className="py-2.5 px-3 text-xs font-mono text-slate-600 tabular-nums">
                                  {formatTimeWIB(s.submittedAt)}
                                </td>
                                <td className="py-2.5 px-3 text-xs font-mono text-slate-600 tabular-nums">
                                  {formatDuration(s.durationSeconds)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                                  {s.status === 'selesai' || s.status === 'waktu_habis'
                                    ? s.score
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  <span
                                    className={
                                      s.violationCount > 0
                                        ? 'text-amber-700 font-bold'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {s.violationCount}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingStudent(s);
                                        setEditName(s.name);
                                        setEditClass(s.className);
                                        setEditPassword('');
                                      }}
                                      title="Edit Nama / Kelas / Kredensial"
                                      className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    {s.status !== 'belum_mulai' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setResetTarget(s);
                                          setResetReason('');
                                        }}
                                        title="Reset Ujian (Audit Admin)"
                                        className="p-1.5 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: MONITORING UJIAN REAL-TIME */}
              {activeTab === 'monitoring' && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: 'Semua (33)' },
                        { id: 'sedang_mengerjakan', label: 'Mengerjakan' },
                        { id: 'belum_mulai', label: 'Belum Mulai' },
                        { id: 'selesai', label: 'Selesai' },
                        { id: 'waktu_habis', label: 'Waktu Habis' },
                        { id: 'terputus', label: 'Terputus' },
                        { id: 'violations', label: 'Ada Pelanggaran' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setMonitorFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            monitorFilter === f.id
                              ? 'bg-[#0F294A] text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs text-slate-500">
                      Pembaruan otomatis setiap 5 detik
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredStudents.map((s) => {
                      const meta = getStatusMeta(s.status, s.violationCount);
                      return (
                        <div
                          key={s.username}
                          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-[#0F294A]">
                                  {s.username}
                                </span>
                                <span className="text-xs text-slate-400">·</span>
                                <span className="text-xs text-slate-600">{s.className}</span>
                              </div>
                              <div className="text-sm font-bold text-slate-900 truncate mt-0.5">
                                {s.name}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 ${meta.className}`}
                            >
                              {meta.label}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 text-xs">
                            <div>
                              <div className="text-slate-400">Sisa Waktu</div>
                              <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                                {s.status === 'sedang_mengerjakan' || s.status === 'terputus'
                                  ? formatRemaining(s.remainingMs)
                                  : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Terjawab</div>
                              <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                                {s.answeredCount}/30
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Pelanggaran</div>
                              <div
                                className={`font-mono font-bold tabular-nums mt-0.5 ${
                                  s.violationCount > 0 ? 'text-amber-700' : 'text-slate-600'
                                }`}
                              >
                                {s.violationCount}x
                              </div>
                            </div>
                          </div>

                          {s.violations.length > 0 && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                              Terakhir: {s.violations[s.violations.length - 1].detail} (
                              {formatTimeWIB(s.violations[s.violations.length - 1].timestamp)})
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleInspectAnswers(s)}
                              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                            >
                              Pantau Jawaban
                            </button>
                            {(s.status === 'terputus' || s.status === 'sedang_mengerjakan') && (
                              <button
                                type="button"
                                onClick={() => handleAuthorizeResume(s.username)}
                                className="px-2.5 py-1.5 text-xs font-semibold bg-sky-50 border border-sky-200 text-sky-900 rounded-lg hover:bg-sky-100"
                              >
                                Izinkan Pindah Perangkat
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: HASIL UJIAN */}
              {activeTab === 'results' && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600">
                      Rumus Penilaian Resmi:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        Nilai = (Jumlah Benar / 30) × 100
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={exportExcelResults}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Unduh Hasil Excel</span>
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-4">Username</th>
                            <th className="py-3 px-4">Nama Peserta</th>
                            <th className="py-3 px-4">Kelas</th>
                            <th className="py-3 px-4 text-right">Benar</th>
                            <th className="py-3 px-4 text-right">Salah</th>
                            <th className="py-3 px-4 text-right">Kosong</th>
                            <th className="py-3 px-4 text-right">Nilai Akhir</th>
                            <th className="py-3 px-4">Waktu Pengerjaan</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Rincian</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {overview.students.map((s) => {
                            const meta = getStatusMeta(s.status, 0);
                            return (
                              <tr key={s.username} className="hover:bg-slate-50">
                                <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                                  {s.username}
                                </td>
                                <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                                <td className="py-2.5 px-4 text-slate-600">{s.className}</td>
                                <td className="py-2.5 px-4 text-right font-mono text-emerald-700 tabular-nums">
                                  {s.correctCount}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">
                                  {s.wrongCount}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">
                                  {s.unansweredCount}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                                  {s.score}
                                </td>
                                <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                                  {formatDuration(s.durationSeconds)}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span
                                    className={`inline-block px-2 py-0.5 text-xs font-medium rounded border ${meta.className}`}
                                  >
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleInspectAnswers(s)}
                                    className="text-xs font-semibold text-sky-700 hover:underline"
                                  >
                                    Lihat
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: ANALISIS BUTIR SOAL + KUNCI JAWABAN & PEMBAHASAN GURU */}
              {activeTab === 'analysis' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Soal Paling Mudah</div>
                      {overview.easiestQuestion ? (
                        <div className="flex items-baseline justify-between">
                          <span className="text-lg font-bold text-emerald-700">
                            Soal Nomor {overview.easiestQuestion.id}
                          </span>
                          <span className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                            {overview.easiestQuestion.correctPct}% benar
                          </span>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-500">
                          Menunggu peserta menyelesaikan ujian
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">Soal Paling Sulit</div>
                      {overview.hardestQuestion ? (
                        <div className="flex items-baseline justify-between">
                          <span className="text-lg font-bold text-rose-700">
                            Soal Nomor {overview.hardestQuestion.id}
                          </span>
                          <span className="font-mono text-sm font-bold text-rose-800 tabular-nums">
                            {overview.hardestQuestion.correctPct}% benar
                          </span>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-500">
                          Menunggu peserta menyelesaikan ujian
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {overview.itemAnalysis.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-2.5">
                            <span className="px-2.5 py-1 rounded bg-[#0F294A] text-white text-xs font-bold font-mono">
                              No. {item.id}
                            </span>
                            <span className="text-xs font-medium text-slate-600">{item.topic}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                            <span className="text-emerald-700 font-semibold">
                              Benar: {item.correctPct}% ({item.correctCount})
                            </span>
                            <span className="text-rose-700">
                              Salah: {item.wrongPct}% ({item.wrongCount})
                            </span>
                            <span className="text-slate-500">
                              Kosong: {item.unansweredPct}% ({item.unansweredCount})
                            </span>
                          </div>
                        </div>

                        <div className="text-sm text-slate-900">
                          <MathText text={item.prompt} />
                        </div>

                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                          <strong>Kunci Jawaban: {item.correctOption}</strong> — {item.explanation}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 6: PENGATURAN UJIAN & LOG AUDIT */}
              {activeTab === 'settings' && configDraft && (
                <div className="space-y-6">
                  <form
                    onSubmit={(e) => handleSaveConfig(e)}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                  >
                    <h2 className="text-base font-bold text-slate-900">
                      Pengaturan Pelaksanaan & Keamanan Ujian
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Durasi Ujian (Menit)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={300}
                          value={configDraft.durationMinutes}
                          onChange={(e) =>
                            setConfigDraft({
                              ...configDraft,
                              durationMinutes: Number(e.target.value) || 60,
                            })
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Batas Akhir Akses Ujian (ISO / WIB)
                        </label>
                        <input
                          type="text"
                          value={configDraft.deadlineAt}
                          onChange={(e) =>
                            setConfigDraft({ ...configDraft, deadlineAt: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Jadwal Pembukaan (Opsional, ISO)
                        </label>
                        <input
                          type="text"
                          placeholder="Kosongkan agar langsung dibuka saat aktif"
                          value={configDraft.scheduledOpenAt}
                          onChange={(e) =>
                            setConfigDraft({ ...configDraft, scheduledOpenAt: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Kebijakan Pelanggaran
                        </label>
                        <select
                          value={configDraft.violationPolicy}
                          onChange={(e) =>
                            setConfigDraft({
                              ...configDraft,
                              violationPolicy: e.target.value as ViolationPolicy,
                            })
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="log_only">Hanya Mencatat di Log Guru</option>
                          <option value="warn">Catat & Beri Peringatan ke Siswa (Default)</option>
                          <option value="auto_submit">
                            Akhiri Ujian Otomatis Jika Batas Tercapai
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Batas Maksimal Pelanggaran (Jika Auto-Submit)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={configDraft.maxViolations}
                          onChange={(e) =>
                            setConfigDraft({
                              ...configDraft,
                              maxViolations: Number(e.target.value) || 3,
                            })
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {[
                        {
                          key: 'isExamActive' as const,
                          label: 'Aktifkan Ujian (Siswa Dapat Login & Mengerjakan)',
                        },
                        {
                          key: 'shuffleQuestions' as const,
                          label: 'Acak Urutan Nomor Soal per Peserta',
                        },
                        {
                          key: 'shuffleOptions' as const,
                          label: 'Acak Urutan Pilihan Jawaban A–E',
                        },
                        {
                          key: 'showScoreToStudent' as const,
                          label: 'Tampilkan Nilai ke Siswa Setelah Selesai',
                        },
                      ].map((toggle) => (
                        <label
                          key={toggle.key}
                          className="flex items-center gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={configDraft[toggle.key]}
                            onChange={(e) =>
                              setConfigDraft({
                                ...configDraft,
                                [toggle.key]: e.target.checked,
                              })
                            }
                            className="w-4 h-4 text-[#0F294A] rounded"
                          />
                          <span className="text-xs sm:text-sm font-medium text-slate-800">
                            {toggle.label}
                          </span>
                        </label>
                      ))}
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={savingConfig}
                        className="px-5 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-sm font-semibold rounded-lg disabled:opacity-60"
                      >
                        {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan Ujian'}
                      </button>
                    </div>
                  </form>

                  {/* Audit Log Table */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[#0F294A]" />
                      <span>Catatan Audit Aktivitas & Pelanggaran ({overview.auditLogs.length})</span>
                    </h3>
                    <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                      {overview.auditLogs.length === 0 ? (
                        <div className="p-4 text-slate-500 text-center">Belum ada catatan audit.</div>
                      ) : (
                        overview.auditLogs.map((log) => (
                          <div key={log.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-bold text-[#0F294A] mr-2">
                                [{log.action}]
                              </span>
                              <span className="font-semibold text-slate-900 mr-1.5">
                                {log.actor}
                              </span>
                              <span className="text-slate-600">{log.detail}</span>
                            </div>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {formatDateTimeWIB(log.timestamp)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 7: EKSPOR DATA */}
              {activeTab === 'export' && (
                <div className="space-y-6">
                  <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 mb-1">
                          Unduh Hasil Ujian (Excel .xlsx)
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Berisi rekap nilai akhir seluruh 33 siswa, jumlah benar/salah/kosong,
                          durasi pengerjaan, dan lembar Analisis Butir Soal.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={exportExcelResults}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>Unduh Hasil Excel (.xlsx)</span>
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 mb-1">
                          Unduh Rekap Peserta (Excel .xlsx)
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Berisi daftar username XI01–XI33, nama siswa, kelas, waktu mulai dan
                          selesai, serta jumlah pelanggaran.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={exportExcelStudents}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                      >
                        <Download className="w-4 h-4" />
                        <span>Unduh Rekap Peserta</span>
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 mb-1">
                          Unduh Analisis Butir Soal (Excel .xlsx)
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Berisi persentase benar, salah, tidak dijawab, dan kunci jawaban untuk
                          ke-30 nomor soal Matematika Kelas XI.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={exportExcelAnalysis}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                      >
                        <BarChart3 className="w-4 h-4" />
                        <span>Unduh Analisis Soal</span>
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 mb-1">
                          Cetak Laporan PDF
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Membuka dialog cetak resmi browser untuk menyimpan laporan hasil ujian
                          dalam format dokumen PDF siap arsip sekolah.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Cetak Laporan PDF</span>
                      </button>
                    </div>
                  </div>

                  {/* Printable Report Section (visible in print and preview) */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6 admin-print-only">
                    <div className="border-b border-slate-300 pb-4 mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          LAPORAN HASIL SIMULASI UJIAN MATEMATIKA KELAS XI
                        </h2>
                        <p className="text-xs text-slate-600">
                          Rata-rata: {overview.summary.avgScore} · Tertinggi:{' '}
                          {overview.summary.maxScore} · Terendah: {overview.summary.minScore}
                        </p>
                      </div>
                      <div className="text-xs text-slate-500">
                        Dicetak: {formatDateTimeWIB(Date.now())} WIB
                      </div>
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-300 font-semibold">
                          <th className="py-2 px-2">No</th>
                          <th className="py-2 px-2">Username</th>
                          <th className="py-2 px-2">Nama Siswa</th>
                          <th className="py-2 px-2">Kelas</th>
                          <th className="py-2 px-2 text-right">Benar</th>
                          <th className="py-2 px-2 text-right">Salah</th>
                          <th className="py-2 px-2 text-right">Nilai</th>
                          <th className="py-2 px-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {overview.students.map((s) => (
                          <tr key={s.username}>
                            <td className="py-1.5 px-2 font-mono">{s.no}</td>
                            <td className="py-1.5 px-2 font-mono">{s.username}</td>
                            <td className="py-1.5 px-2">{s.name}</td>
                            <td className="py-1.5 px-2">{s.className}</td>
                            <td className="py-1.5 px-2 text-right font-mono">{s.correctCount}</td>
                            <td className="py-1.5 px-2 text-right font-mono">{s.wrongCount}</td>
                            <td className="py-1.5 px-2 text-right font-mono font-bold">
                              {s.score}
                            </td>
                            <td className="py-1.5 px-2">{getStatusMeta(s.status, 0).label}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Modal Edit Peserta */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveStudentEdit}
            className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Edit Data Peserta ({editingStudent.username})
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Siswa</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kelas</label>
              <input
                type="text"
                required
                value={editClass}
                onChange={(e) => setEditClass(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Atur Ulang Password (Opsional, hanya sebelum ujian dimulai)
              </label>
              <input
                type="text"
                disabled={editingStudent.status !== 'belum_mulai'}
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder={
                  editingStudent.status !== 'belum_mulai'
                    ? 'Tidak dapat diubah setelah mulai ujian'
                    : 'Kosongkan jika tidak ingin mengubah'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Impor / Buat Password 33 Siswa */}
      {bulkModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-xl w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Aktivasi Kredensial 33 Akun Siswa (XI01–XI33)
              </h3>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setBulkMode('import')}
                className={`py-2 text-xs font-semibold rounded-md ${
                  bulkMode === 'import' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
                }`}
              >
                Tempel Daftar Akun Guru
              </button>
              <button
                type="button"
                onClick={() => setBulkMode('generate')}
                className={`py-2 text-xs font-semibold rounded-md ${
                  bulkMode === 'generate' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
                }`}
              >
                Buat Password Acak Baru
              </button>
            </div>

            {bulkMode === 'import' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tempel daftar akun dari catatan Anda (mendukung format{' '}
                  <span className="font-mono">No Username Password</span> atau{' '}
                  <span className="font-mono">XI01 PASSWORD</span> per baris). Seluruh password
                  akan langsung di-hash secara aman di server.
                </p>
                <textarea
                  rows={8}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'1\tXI01\tKODE1234\n2\tXI02\tKODE5678\n...'}
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sistem akan menghasilkan password acak 8-karakter untuk seluruh akun yang belum
                  memulai ujian dan langsung menyimpannya sebagai hash terenkripsi di server.
                </p>
                {generatedCreds.length > 0 && (
                  <div className="border border-slate-200 rounded-lg p-3 max-h-60 overflow-y-auto">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-900">
                        Daftar Kredensial Baru ({generatedCreds.length} Akun)
                      </span>
                      <button
                        type="button"
                        onClick={downloadGeneratedCredentials}
                        className="text-xs font-semibold text-sky-700 hover:underline"
                      >
                        Unduh Excel Kredensial
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs font-mono">
                      {generatedCreds.map((c) => (
                        <div key={c.username} className="p-1.5 bg-slate-50 rounded border border-slate-200">
                          {c.username}: <strong>{c.password}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleBulkCredentials}
                className="px-4 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg hover:bg-[#163A66]"
              >
                {bulkMode === 'import' ? 'Simpan & Hash Semua Kredensial' : 'Buat Password Acak'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Reset Ujian dengan Alasan Audit */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleResetExam}
            className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-rose-800">
              Reset Sesi Ujian {resetTarget.username}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tindakan khusus administrator ini akan menghapus seluruh jawaban dan mengembalikan
              status peserta <strong>{resetTarget.name}</strong> ke Belum Mulai. Tindakan dicatat
              permanen dalam log audit.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alasan Reset (Wajib diisi)
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Contoh: Listrik padam / perangkat rusak saat awal sesi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-rose-700 text-white rounded-lg hover:bg-rose-800"
              >
                Konfirmasi Reset & Catat Audit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Inspeksi Jawaban Masuk (Read-Only) */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-2xl w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Pantauan Jawaban: {inspectTarget.student.name} ({inspectTarget.student.username})
                </h3>
                <p className="text-xs text-slate-500">
                  Mode baca-saja — guru dapat memantau jawaban masuk tanpa mengubah pilihan siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {inspectTarget.details.map((d) => (
                <div
                  key={d.id}
                  className={`p-2.5 rounded-lg border ${
                    d.studentAnswer === null
                      ? 'bg-slate-50 border-slate-200 text-slate-600'
                      : d.isCorrect
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="font-mono font-bold">
                    No. {d.id}: {d.studentAnswer ?? '—'} (Kunci: {d.correctOption})
                  </div>
                  <div className="text-[11px] truncate opacity-80">{d.topic}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

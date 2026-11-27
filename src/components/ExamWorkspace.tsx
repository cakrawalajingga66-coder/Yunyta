import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Maximize2,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { ExamQuestionItem, OptionLetter, StudentSessionInfo } from '../types';
import { MathText } from './MathText';

interface ExamWorkspaceProps {
  session: StudentSessionInfo;
  initialQuestions: ExamQuestionItem[];
  onExamCompleted: () => Promise<void>;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ExamWorkspace: React.FC<ExamWorkspaceProps> = ({
  session,
  initialQuestions,
  onExamCompleted,
}) => {
  const [questions, setQuestions] = useState<ExamQuestionItem[]>(initialQuestions);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [savingQuestionId, setSavingQuestionId] = useState<number | null>(null);
  const [saveNotice, setSaveNotice] = useState<string>('Tersimpan otomatis');
  const [networkError, setNetworkError] = useState(false);

  // Server-authoritative time synchronization
  const serverOffsetRef = useRef<number>(session.serverNow - Date.now());
  const endsAtRef = useRef<number>(session.endsAt || session.serverNow + session.remainingMs);
  const [remainingMs, setRemainingMs] = useState<number>(session.remainingMs);

  // Violation & modal states
  const [violationCount, setViolationCount] = useState<number>(session.violationCount);
  const [warningModal, setWarningModal] = useState<{ title: string; message: string } | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(Boolean(document.fullscreenElement));
  const [imageErrorMap, setImageErrorMap] = useState<Record<number, boolean>>({});

  const lastViolationAtRef = useRef<number>(0);
  const completedTriggeredRef = useRef<boolean>(false);

  const currentQuestion = questions[currentIdx];
  const answeredCount = useMemo(
    () => questions.filter((q) => q.selectedDisplayKey !== null).length,
    [questions]
  );

  const triggerCompletion = useCallback(async () => {
    if (completedTriggeredRef.current) return;
    completedTriggeredRef.current = true;
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen().catch(() => undefined);
    }
    await onExamCompleted();
  }, [onExamCompleted]);

  // Report violation to backend with 1.5s debounce so dual blur+visibility events don't double count
  const reportViolation = useCallback(
    async (
      type:
        | 'tab_switch'
        | 'window_blur'
        | 'fullscreen_exit'
        | 'copy_attempt'
        | 'shortcut_blocked'
        | 'context_menu',
      detail: string,
      displayWarning = true
    ) => {
      if (completedTriggeredRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      try {
        const res = await apiRequest<{
          recorded: boolean;
          violationCount: number;
          policy: string;
          maxViolations: number;
          autoSubmitted: boolean;
        }>('/api/exam/violation', {
          method: 'POST',
          body: { type, detail },
        });
        setViolationCount(res.violationCount);

        if (res.autoSubmitted) {
          await triggerCompletion();
          return;
        }

        if (displayWarning && res.policy !== 'log_only') {
          const extra =
            res.policy === 'auto_submit'
              ? ` Batas pelanggaran: ${res.violationCount}/${res.maxViolations}. Jika mencapai batas, ujian akan otomatis berakhir.`
              : ` Kejadian ke-${res.violationCount} telah dicatat pada log pengawasan guru.`;
          setWarningModal({
            title: 'Peringatan Pengawasan Ujian',
            message: `${detail}.${extra}`,
          });
        }
      } catch {
        // Ignore network errors while recording violation
      }
    },
    [triggerCompletion]
  );

  // Local tick synchronized to server offset + periodic server heartbeat (every 8s)
  useEffect(() => {
    const tickTimer = setInterval(() => {
      const estimatedServerNow = Date.now() + serverOffsetRef.current;
      const left = Math.max(0, endsAtRef.current - estimatedServerNow);
      setRemainingMs(left);
      if (left <= 0 && !completedTriggeredRef.current) {
        apiRequest<{ expired: boolean }>('/api/exam/heartbeat', { method: 'POST' })
          .then(() => triggerCompletion())
          .catch(() => triggerCompletion());
      }
    }, 1000);

    const heartbeatTimer = setInterval(async () => {
      if (completedTriggeredRef.current) return;
      try {
        const res = await apiRequest<{
          status: string;
          expired: boolean;
          serverNow: number;
          endsAt?: number;
          remainingMs: number;
          violationCount: number;
          endedByViolation: boolean;
        }>('/api/exam/heartbeat', { method: 'POST' });

        setNetworkError(false);
        serverOffsetRef.current = res.serverNow - Date.now();
        if (res.endsAt) endsAtRef.current = res.endsAt;
        setRemainingMs(res.remainingMs);
        setViolationCount(res.violationCount);

        if (res.expired || res.status === 'selesai' || res.status === 'waktu_habis') {
          await triggerCompletion();
        }
      } catch {
        setNetworkError(true);
      }
    }, 8000);

    return () => {
      clearInterval(tickTimer);
      clearInterval(heartbeatTimer);
    };
  }, [triggerCompletion]);

  // Anti-cheating listeners: visibility, blur, fullscreen exit, contextmenu, copy/cut/paste, shortcuts
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        reportViolation('tab_switch', 'Terdeteksi meninggalkan atau mengganti tab ujian');
      }
    };

    const onWindowBlur = () => {
      if (!document.hidden) {
        reportViolation('window_blur', 'Jendela ujian kehilangan fokus');
      }
    };

    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active && !completedTriggeredRef.current) {
        reportViolation('fullscreen_exit', 'Keluar dari mode layar penuh (fullscreen)');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      reportViolation('context_menu', 'Klik kanan dinonaktifkan selama ujian berlangsung', false);
    };

    const onCopyCutPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      reportViolation('copy_attempt', 'Aksi salin/potong/tempel tidak diperbolehkan selama ujian');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (
        (mod && ['c', 'x', 'v', 'p', 's', 'a', 'u'].includes(key)) ||
        (mod && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        e.key === 'F12' ||
        e.key === 'PrintScreen'
      ) {
        e.preventDefault();
        reportViolation(
          'shortcut_blocked',
          `Kombinasi tombol pintas (${e.key}) diblokir oleh sistem ujian`
        );
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyCutPaste);
    document.addEventListener('cut', onCopyCutPaste);
    document.addEventListener('paste', onCopyCutPaste);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyCutPaste);
      document.removeEventListener('cut', onCopyCutPaste);
      document.removeEventListener('paste', onCopyCutPaste);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [reportViolation]);

  const handleSelectOption = async (questionId: number, displayOption: OptionLetter) => {
    // Optimistically reflect selection
    setQuestions((prev) =>
      prev.map((q) => (q.id === questionId ? { ...q, selectedDisplayKey: displayOption } : q))
    );
    setSavingQuestionId(questionId);
    setSaveNotice('Menyimpan jawaban...');

    try {
      const res = await apiRequest<{
        ok: boolean;
        serverNow: number;
        remainingMs: number;
      }>('/api/exam/answer', {
        method: 'POST',
        body: { questionId, displayOption },
      });
      setNetworkError(false);
      serverOffsetRef.current = res.serverNow - Date.now();
      setRemainingMs(res.remainingMs);
      setSaveNotice('Tersimpan di server');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('habis') || msg.toLowerCase().includes('berakhir')) {
        await triggerCompletion();
      } else {
        setNetworkError(true);
        setSaveNotice('Menunggu koneksi server...');
      }
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleSubmitExam = async () => {
    setSubmitting(true);
    try {
      await apiRequest('/api/exam/submit', { method: 'POST' });
      await triggerCompletion();
    } catch {
      setSubmitting(false);
      setConfirmSubmitOpen(false);
    }
  };

  const handleEnterFullscreen = async () => {
    if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  const isLowTime = remainingMs <= 5 * 60_000;

  return (
    <div className="min-h-screen bg-white flex flex-col exam-protected-area exam-no-print">
      {/* Header Biru Tua CBT */}
      <header className="bg-[#0F294A] text-white border-b border-[#1A3B66] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
              SIMULASI UJIAN MATEMATIKA XI
            </h1>
            <div className="flex items-center gap-2 text-xs text-sky-200 truncate">
              <span className="truncate">{session.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{session.username}</span>
              <span aria-hidden="true">·</span>
              <span>Kelas {session.className}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isFullscreen && (
              <button
                type="button"
                onClick={handleEnterFullscreen}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-100 border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Layar Penuh</span>
              </button>
            )}

            {violationCount > 0 && (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs font-medium text-amber-200 tabular-nums"
                title="Catatan pengawasan"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Pelanggaran: {violationCount}</span>
              </div>
            )}

            {/* Timer Digital Server */}
            <div
              aria-live="polite"
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border font-mono text-sm sm:text-base font-bold tabular-nums ${
                isLowTime
                  ? 'bg-red-600 border-red-400 text-white'
                  : 'bg-[#163A66] border-sky-400/30 text-white'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatCountdown(remainingMs)}</span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>SELESAI UJIAN</span>
            </button>
          </div>
        </div>
      </header>

      {/* Network Warning Banner */}
      {networkError && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            Koneksi ke server sempat terputus. Sistem akan otomatis menyinkronkan ulang saat
            jaringan kembali stabil.
          </span>
        </div>
      )}

      {/* Main CBT Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Area Soal Utama (1 Soal per Halaman) */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold text-[#0F294A] tabular-nums">
                SOAL NO. {currentQuestion.displayNumber} DARI {questions.length}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                |
              </span>
              <span className="text-xs text-slate-600">{currentQuestion.topic}</span>
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              {savingQuestionId === currentQuestion.id ? (
                <span className="text-sky-700 font-medium">Menyimpan...</span>
              ) : (
                <span className="text-emerald-700 font-medium">{saveNotice}</span>
              )}
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Gambar/Diagram Soal dari PDF */}
            {currentQuestion.imageUrl && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex justify-center">
                {!imageErrorMap[currentQuestion.id] ? (
                  <img
                    src={currentQuestion.imageUrl}
                    alt={currentQuestion.imageAlt || `Gambar soal ${currentQuestion.displayNumber}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() =>
                      setImageErrorMap((prev) => ({ ...prev, [currentQuestion.id]: true }))
                    }
                    className="max-h-72 w-auto object-contain select-none"
                  />
                ) : (
                  <div className="py-8 px-6 text-center text-xs text-slate-500">
                    Diagram soal nomor {currentQuestion.displayNumber} sedang dimuat ulang.
                  </div>
                )}
              </div>
            )}

            {/* Teks Soal */}
            <div className="text-base sm:text-[17px] text-slate-900 leading-relaxed font-normal">
              <MathText text={currentQuestion.prompt} />
            </div>

            {/* Pilihan Jawaban A-E */}
            <div className="space-y-3 pt-2" role="radiogroup" aria-label="Pilihan Jawaban">
              {currentQuestion.options.map((opt) => {
                const isSelected = currentQuestion.selectedDisplayKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(currentQuestion.id, opt.key)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-4 min-h-[52px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] ${
                      isSelected
                        ? 'bg-sky-50 border-[#0F294A] ring-1 ring-[#0F294A]'
                        : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 border transition-colors ${
                        isSelected
                          ? 'bg-[#0F294A] text-white border-[#0F294A]'
                          : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.key}
                    </span>
                    <span className="text-sm sm:text-base text-slate-900 leading-relaxed pt-1 flex-1">
                      <MathText text={opt.text} />
                    </span>
                    {isSelected && (
                      <Check className="w-5 h-5 text-[#0F294A] shrink-0 mt-1.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Navigasi Soal */}
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>SEBELUMNYA</span>
            </button>

            <div className="hidden sm:block text-xs text-slate-500 tabular-nums">
              Terjawab: <strong className="text-slate-900">{answeredCount}</strong> /{' '}
              {questions.length}
            </div>

            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F294A] hover:bg-[#163A66] text-white transition-colors whitespace-nowrap"
              >
                <span>SELANJUTNYA</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors whitespace-nowrap"
              >
                <Flag className="w-4 h-4" />
                <span>SELESAI UJIAN</span>
              </button>
            )}
          </div>
        </section>

        {/* Panel Navigasi Nomor Soal 1-30 */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm lg:sticky lg:top-20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">Navigasi Nomor Soal</h2>
            <span className="text-xs font-mono font-semibold text-[#0F294A] tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIdx;
              const isAnswered = q.selectedDisplayKey !== null;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  aria-label={`Soal nomor ${q.displayNumber}${isAnswered ? ', sudah dijawab' : ', belum dijawab'}`}
                  className={`h-10 rounded-lg text-xs font-bold font-mono tabular-nums transition-colors flex items-center justify-center relative border ${
                    isCurrent
                      ? isAnswered
                        ? 'bg-[#0F294A] text-white border-[#0F294A] ring-2 ring-sky-400 ring-offset-1'
                        : 'bg-sky-50 text-[#0F294A] border-[#0F294A] ring-2 ring-sky-400 ring-offset-1'
                      : isAnswered
                        ? 'bg-[#0F294A] text-white border-[#0F294A] hover:bg-[#163A66]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span>{q.displayNumber}</span>
                  {isAnswered && (
                    <span
                      className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white text-[9px] flex items-center justify-center"
                      aria-hidden="true"
                    >
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Keterangan Indikator */}
          <div className="mt-5 pt-4 border-t border-slate-200 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded bg-[#0F294A] text-white text-[10px] font-bold flex items-center justify-center">
                ✓
              </span>
              <span>Sudah dijawab ({answeredCount})</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded bg-white border border-slate-300" />
              <span>Belum dijawab ({questions.length - answeredCount})</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded bg-sky-50 border border-[#0F294A] ring-2 ring-sky-400" />
              <span>Sedang dibuka (No. {currentQuestion.displayNumber})</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            className="w-full mt-5 py-2.5 px-4 rounded-lg border border-[#0F294A] text-[#0F294A] hover:bg-sky-50 text-xs font-bold transition-colors"
          >
            Kumpulkan & Akhiri Ujian
          </button>
        </aside>
      </main>

      {/* Modal Peringatan Pengawasan */}
      {warningModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{warningModal.title}</h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  {warningModal.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={async () => {
                    await handleEnterFullscreen();
                    setWarningModal(null);
                  }}
                  className="px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
                >
                  Kembali ke Layar Penuh
                </button>
              )}
              <button
                type="button"
                onClick={() => setWarningModal(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Selesai Ujian */}
      {confirmSubmitOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">Akhiri & Kumpulkan Ujian?</h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Setelah dikumpulkan, akun Anda langsung dikunci dan jawaban tidak dapat diubah lagi.
            </p>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm space-y-1.5 mb-5">
              <div className="flex justify-between">
                <span className="text-slate-600">Soal terjawab</span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  {answeredCount} soal
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Belum dijawab</span>
                <span className="font-bold text-amber-700 tabular-nums">
                  {questions.length - answeredCount} soal
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Kembali Mengerjakan
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitExam}
                className="px-5 py-2.5 text-sm font-semibold bg-[#0F294A] hover:bg-[#163A66] text-white rounded-lg disabled:opacity-60"
              >
                {submitting ? 'Mengirim...' : 'Ya, Kumpulkan Ujian'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

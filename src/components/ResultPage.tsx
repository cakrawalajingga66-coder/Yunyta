import { CheckCircle2, Clock, LogOut, ShieldCheck } from 'lucide-react';
import React from 'react';
import type { StudentSessionInfo } from '../types';

interface ResultPageProps {
  session: StudentSessionInfo;
  onLogout: () => Promise<void>;
}

export const ResultPage: React.FC<ResultPageProps> = ({ session, onLogout }) => {
  const finishedAtText = React.useMemo(() => {
    const ts = session.submittedAt || Date.now();
    return new Date(ts).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [session.submittedAt]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#0F294A] text-white border-b border-[#1A3B66]">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              SIMULASI UJIAN MATEMATIKA XI
            </h1>
            <p className="text-xs text-sky-200 truncate">Konfirmasi Pengumpulan Ujian</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-sky-100 hover:text-white border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Kembali ke Halaman Login</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex items-center gap-3.5 mb-5">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-emerald-700" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Ujian Telah Berhasil Dikumpulkan
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                {session.endedByViolation
                  ? 'Sesi ujian diakhiri otomatis karena batas pelanggaran tercapai.'
                  : session.status === 'waktu_habis'
                    ? 'Waktu pengerjaan habis dan seluruh jawaban terkirim otomatis.'
                    : 'Seluruh jawaban Anda telah tersimpan aman di database server.'}
              </p>
            </div>
          </div>

          <div className="border-t border-b border-slate-200 py-5 my-6 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Nama Peserta</span>
              <span className="font-semibold text-slate-900">{session.name}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Username / Kelas</span>
              <span className="font-mono font-semibold text-slate-900">
                {session.username} · {session.className}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-slate-400" />
                <span>Waktu Selesai</span>
              </span>
              <span className="font-medium text-slate-900 tabular-nums">{finishedAtText} WIB</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Status Penyimpanan</span>
              <span className="font-semibold text-emerald-700">Tersimpan Permanen di Server</span>
            </div>
          </div>

          {/* Nilai hanya ditampilkan apabila guru mengaktifkan pengaturan showScoreToStudent */}
          {session.scoreVisible && session.score !== null ? (
            <div className="mb-6 p-5 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-sky-800 mb-0.5">Nilai Akhir Ujian</div>
                <div className="text-xs text-sky-700">
                  Jawaban benar: {session.correctCount} dari {session.totalQuestions} soal
                </div>
              </div>
              <div className="text-3xl font-bold text-[#0F294A] tabular-nums font-mono">
                {session.score}
              </div>
            </div>
          ) : (
            <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-600 leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                Hasil nilai akhir dan rekap ujian dikelola oleh guru mata pelajaran Matematika
                Kelas XI. Akun Anda kini terkunci dan tidak dapat mengerjakan ulang.
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="w-full py-3 px-4 bg-[#0F294A] hover:bg-[#163A66] text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Selesai & Keluar dari Sesi
          </button>
        </div>
      </main>
    </div>
  );
};

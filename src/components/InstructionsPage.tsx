import { AlertTriangle, BookOpen, CheckSquare, Clock, LogOut, Maximize2, ShieldAlert } from 'lucide-react';
import React, { useState } from 'react';
import type { StudentSessionInfo } from '../types';

interface InstructionsPageProps {
  session: StudentSessionInfo;
  onStartExam: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const InstructionsPage: React.FC<InstructionsPageProps> = ({
  session,
  onStartExam,
  onLogout,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleStart = async () => {
    if (!agreed) return;
    setErrorMsg('');
    setStarting(true);

    try {
      // Minta mode layar penuh sebelum ujian dimulai (jika didukung browser/iframe)
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => undefined);
      }
      await onStartExam();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai ujian.');
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#0F294A] text-white border-b border-[#1A3B66]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              SIMULASI UJIAN MATEMATIKA XI
            </h1>
            <p className="text-xs text-sky-200 truncate">
              Petunjuk Pengerjaan & Verifikasi Data Peserta
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-sky-100 hover:text-white border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-10">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          {/* Identitas Peserta */}
          <div className="p-6 sm:p-8 border-b border-slate-200 bg-slate-50/70">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Identitas Peserta Ujian</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500 mb-1">Nama Peserta</div>
                <div className="text-sm font-bold text-slate-900 truncate">{session.name}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500 mb-1">Username / Kelas</div>
                <div className="text-sm font-bold text-slate-900 font-mono">
                  {session.username} · {session.className}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500 mb-1">Mata Pelajaran</div>
                <div className="text-sm font-bold text-slate-900">Matematika</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500 mb-1">Jumlah Soal & Durasi</div>
                <div className="text-sm font-bold text-[#0F294A] tabular-nums">
                  {session.totalQuestions} Pilihan Ganda · {session.durationMinutes} Menit
                </div>
              </div>
            </div>
          </div>

          {/* Tata Tertib & Petunjuk */}
          <div className="p-6 sm:p-8 space-y-6">
            <div>
              <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-700" />
                <span>Petunjuk Umum Pengerjaan</span>
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc pl-5">
                <li>
                  Ujian terdiri atas <strong>30 soal pilihan ganda</strong> dengan lima pilihan
                  jawaban (<strong>A, B, C, D, dan E</strong>).
                </li>
                <li>
                  Waktu pengerjaan adalah <strong>{session.durationMinutes} menit</strong> dan
                  dihitung mundur oleh server sejak tombol <strong>MULAI UJIAN</strong> ditekan.
                </li>
                <li>
                  Setiap pilihan jawaban akan <strong>tersimpan otomatis</strong> ke database server
                  dan dapat diubah selama waktu ujian masih tersisa.
                </li>
                <li>
                  Apabila waktu mencapai <strong>00:00</strong>, sistem akan mengunci seluruh jawaban
                  dan mengirimkan hasil ujian secara otomatis.
                </li>
                <li>
                  <strong>Satu akun hanya dapat mengerjakan ujian satu kali.</strong> Setelah sesi
                  dimulai, akun langsung dikunci dan tidak dapat digunakan untuk mengulang ujian.
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-sky-800 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-sky-950 leading-relaxed">
                  <p className="font-semibold mb-1">Ketentuan Pengawasan Ujian</p>
                  <p>
                    Sistem akan meminta mode layar penuh (fullscreen), menonaktifkan salin-tempel
                    serta klik kanan, dan mencatat setiap perpindahan tab atau kehilangan fokus
                    jendela ke log pengawasan guru.
                    {session.violationPolicy === 'auto_submit'
                      ? ` Apabila pelanggaran mencapai ${session.maxViolations} kali, ujian akan diakhiri otomatis.`
                      : ' Tetap berada pada tab ujian selama pengerjaan berlangsung.'}
                  </p>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Checkbox Persetujuan */}
            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100/70 transition-colors">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-[#0F294A] focus:ring-sky-600"
              />
              <span className="text-sm text-slate-800 leading-relaxed">
                Saya <strong>{session.name}</strong> ({session.username}) menyatakan telah membaca
                seluruh petunjuk ujian, memahami bahwa akun ini hanya berlaku untuk satu kali
                pengerjaan, dan siap mengerjakan ujian secara jujur.
              </span>
            </label>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Timer Server {session.durationMinutes} Menit
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Maximize2 className="w-3.5 h-3.5" />
                  Mode Layar Penuh
                </span>
              </div>

              <button
                type="button"
                disabled={!agreed || starting}
                onClick={handleStart}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckSquare className="w-4 h-4" />
                <span>{starting ? 'Mempersiapkan Soal...' : 'MULAI UJIAN'}</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

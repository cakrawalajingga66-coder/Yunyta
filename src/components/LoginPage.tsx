import { Clock, Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import React, { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AuthStatusResponse } from '../types';

interface LoginPageProps {
  authStatus: AuthStatusResponse;
  onLoginSuccess: (role: 'student' | 'admin') => void;
  onRefreshStatus: () => Promise<void>;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  authStatus,
  onLoginSuccess,
  onRefreshStatus,
}) => {
  const [mode, setMode] = useState<'student' | 'admin'>('student');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { examPublicInfo, adminClaimed, adminUsername } = authStatus;

  const deadlineText = React.useMemo(() => {
    try {
      return new Date(examPublicInfo.deadlineAt).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '29 November 2026 pukul 18.00 WIB';
    }
  }, [examPublicInfo.deadlineAt]);

  const handleModeChange = (nextMode: 'student' | 'admin') => {
    setMode(nextMode);
    setErrorMsg('');
    setPassword('');
    setConfirmPassword('');
    setUsername(nextMode === 'admin' ? adminUsername : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      if (mode === 'student') {
        const res = await apiRequest<{ token: string; role: 'student' }>(
          '/api/auth/student-login',
          {
            method: 'POST',
            body: { username: username.trim(), password },
          }
        );
        setAuthToken(res.token);
        onLoginSuccess('student');
      } else if (!adminClaimed) {
        if (password.trim().length < 6) {
          setErrorMsg('Password administrator minimal 6 karakter.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('Konfirmasi password tidak cocok.');
          setLoading(false);
          return;
        }
        const res = await apiRequest<{ token: string; role: 'admin' }>(
          '/api/auth/admin-claim',
          {
            method: 'POST',
            body: { username: username.trim() || adminUsername, password },
          }
        );
        setAuthToken(res.token);
        await onRefreshStatus();
        onLoginSuccess('admin');
      } else {
        const res = await apiRequest<{ token: string; role: 'admin' }>(
          '/api/auth/admin-login',
          {
            method: 'POST',
            body: { username: username.trim(), password },
          }
        );
        setAuthToken(res.token);
        onLoginSuccess('admin');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header Navy CBT */}
      <header className="bg-[#0F294A] text-white border-b border-[#1A3B66]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 36 36"
                className="w-6 h-6 text-sky-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="18" cy="18" r="12" />
                <path d="M18 6v24M6 18h24" strokeOpacity="0.4" />
                <path d="M12 24c2.5-8 4.5-12 6-12s3.5 4 6 12" />
                <circle cx="24" cy="12" r="2.2" fill="currentColor" />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                SIMULASI UJIAN MATEMATIKA KELAS XI
              </h1>
              <p className="text-xs text-sky-200 truncate">
                Penilaian Sumatif Akhir Semester Ganjil · Computer Based Test
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-4 text-xs text-sky-100 shrink-0 tabular-nums">
            <span>Durasi {examPublicInfo.durationMinutes} Menit</span>
            <span aria-hidden="true">·</span>
            <span>30 Soal Pilihan Ganda</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Panel: Exam Info & Integrity Rules */}
          <section className="lg:col-span-6 bg-[#0F294A] text-white rounded-2xl p-8 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-sky-300 mb-3">
                <span>Matematika Kelas XI</span>
                <span aria-hidden="true">·</span>
                <span>Relasi, Fungsi & Lingkaran</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight leading-snug mb-4">
                Sistem Ujian Terpadu dengan Validasi Server
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed mb-8">
                Seluruh jawaban peserta disimpan otomatis secara berkala ke server. Waktu
                pengerjaan berjalan di server dan ujian berakhir otomatis ketika batas waktu
                tercapai.
              </p>

              <div className="space-y-4 border-t border-white/15 pt-6">
                <div className="flex items-start gap-3.5">
                  <Clock className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Durasi Ujian {examPublicInfo.durationMinutes} Menit
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      Timer dihitung mundur secara akurat dari waktu server sejak tombol MULAI UJIAN
                      ditekan.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Lock className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Akun Hanya Dapat Digunakan Satu Kali
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      Setelah sesi dimulai, akun langsung dikunci. Login ulang atau membuka perangkat
                      lain tidak memberikan kesempatan kedua.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <ShieldCheck className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Pengawasan & Batas Waktu Akses
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      Akses ujian tersedia hingga <span className="font-medium text-white">{deadlineText} WIB</span>.
                      Perpindahan tab, klik kanan, dan penyalinan soal diawasi oleh sistem.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-white/15 flex items-center justify-between text-xs text-sky-200">
              <span>Status Portal: {examPublicInfo.isExamActive ? 'Dibuka' : 'Ditutup Sementara'}</span>
              <span className="tabular-nums">
                Akun Siap: {authStatus.initializedStudentsCount}/{authStatus.totalStudentsCount}
              </span>
            </div>
          </section>

          {/* Right Panel: Login Card */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-8 flex flex-col justify-center shadow-sm">
            {/* Segmented Mode Switcher */}
            <div
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6"
              role="tablist"
              aria-label="Pilihan Peran Login"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'student'}
                onClick={() => handleModeChange('student')}
                className={`py-2.5 px-3 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'student'
                    ? 'bg-white text-[#0F294A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk Peserta
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'admin'}
                onClick={() => handleModeChange('admin')}
                className={`py-2.5 px-3 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'admin'
                    ? 'bg-white text-[#0F294A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Portal Guru
              </button>
            </div>

            {mode === 'student' ? (
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Login Peserta Ujian</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Masukkan username (contoh: XI01) dan password yang diberikan oleh guru pengawas.
                </p>
              </div>
            ) : !adminClaimed ? (
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">
                  Aktivasi Akun Administrator Guru
                </h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Penggunaan perdana: tetapkan password untuk akun guru{' '}
                  <span className="font-mono font-semibold text-slate-900">{adminUsername}</span>.
                  Password ini akan langsung di-hash dan diamankan di server.
                </p>
              </div>
            ) : (
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Login Administrator Guru</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Masuk untuk mengelola 33 akun peserta, memantau ujian langsung, dan mengunduh nilai.
                </p>
              </div>
            )}

            {mode === 'student' && !examPublicInfo.isExamActive && (
              <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                Sesi ujian saat ini sedang ditutup oleh guru pengawas. Silakan tunggu hingga guru
                mengaktifkan ujian.
              </div>
            )}

            {mode === 'student' && authStatus.initializedStudentsCount === 0 && (
              <div className="mb-5 p-3.5 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 leading-relaxed">
                Kredensial siswa belum diaktifkan. Guru perlu masuk melalui tab{' '}
                <span className="font-semibold">Portal Guru</span> terlebih dahulu untuk mengimpor
                atau mengaktifkan password 33 akun peserta.
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={mode === 'student' ? 'Masukkan username (XI01–XI33)' : adminUsername}
                    readOnly={mode === 'admin' && !adminClaimed}
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  {mode === 'admin' && !adminClaimed ? 'Buat Password Administrator' : 'Password'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'admin' && !adminClaimed ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full pl-10 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'admin' && !adminClaimed && (
                <div>
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Ulangi Password Administrator
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Konfirmasi password minimal 6 karakter"
                      className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] whitespace-nowrap mt-2"
              >
                {loading
                  ? 'Memverifikasi...'
                  : mode === 'student'
                    ? 'MASUK UJIAN'
                    : !adminClaimed
                      ? 'AKTIFKAN & MASUK DASHBOARD'
                      : 'MASUK DASHBOARD GURU'}
              </button>
            </form>

            <p className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
              {mode === 'student'
                ? 'Pastikan koneksi internet stabil. Jika terjadi gangguan teknis atau terputus sebelum waktu habis, hubungi guru pengawas.'
                : 'Akun guru memiliki akses penuh ke monitoring langsung, rekap nilai, analisis butir soal, dan manajemen peserta.'}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};

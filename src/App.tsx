import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamWorkspace } from './components/ExamWorkspace';
import { InstructionsPage } from './components/InstructionsPage';
import { LoginPage } from './components/LoginPage';
import { ResultPage } from './components/ResultPage';
import { TeacherDashboard } from './components/TeacherDashboard';
import { apiRequest, setAuthToken } from './lib/api';
import { testFirestoreConnection } from './lib/firebase';
import type {
  AuthStatusResponse,
  ExamQuestionItem,
  StudentSessionInfo,
} from './types';

function AppShell() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [role, setRole] = useState<'student' | 'admin' | null>(null);
  const [studentSession, setStudentSession] = useState<StudentSessionInfo | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionItem[] | null>(null);
  const [booting, setBooting] = useState(true);

  const loadAuthStatus = useCallback(async () => {
    const status = await apiRequest<AuthStatusResponse>('/api/auth/status');
    setAuthStatus(status);
    return status;
  }, []);

  const loadStudentState = useCallback(async () => {
    const sess = await apiRequest<StudentSessionInfo>('/api/exam/session');
    setStudentSession(sess);

    if (sess.status === 'sedang_mengerjakan' || sess.status === 'terputus') {
      const qRes = await apiRequest<{
        questions: ExamQuestionItem[];
        serverNow: number;
        endsAt: number;
        remainingMs: number;
      }>('/api/exam/questions');
      setStudentSession((prev) =>
        prev
          ? {
              ...prev,
              serverNow: qRes.serverNow,
              endsAt: qRes.endsAt,
              remainingMs: qRes.remainingMs,
            }
          : prev
      );
      setQuestions(qRes.questions);
    } else {
      setQuestions(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        testFirestoreConnection();
        const status = await loadAuthStatus();
        if (!active) return;
        if (status.activeUser) {
          setRole(status.activeUser.role);
          if (status.activeUser.role === 'student') {
            await loadStudentState();
          }
        }
      } catch (err) {
        console.error('Boot error:', err);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadAuthStatus, loadStudentState]);

  const handleLoginSuccess = async (loggedRole: 'student' | 'admin') => {
    setRole(loggedRole);
    if (loggedRole === 'student') {
      await loadStudentState();
    }
  };

  const handleStartExam = async () => {
    const res = await apiRequest<{
      questions: ExamQuestionItem[];
      startedAt: number;
      endsAt: number;
      serverNow: number;
      remainingMs: number;
      violationCount: number;
      maxViolations: number;
      violationPolicy: 'log_only' | 'warn' | 'auto_submit';
    }>('/api/exam/start', { method: 'POST' });

    setQuestions(res.questions);
    setStudentSession((prev) =>
      prev
        ? {
            ...prev,
            status: 'sedang_mengerjakan',
            locked: true,
            startedAt: res.startedAt,
            endsAt: res.endsAt,
            serverNow: res.serverNow,
            remainingMs: res.remainingMs,
            violationCount: res.violationCount,
            maxViolations: res.maxViolations,
            violationPolicy: res.violationPolicy,
          }
        : prev
    );
  };

  const handleExamCompleted = useCallback(async () => {
    setQuestions(null);
    const sess = await apiRequest<StudentSessionInfo>('/api/exam/session');
    setStudentSession(sess);
  }, []);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore errors during logout cleanup
    }
    setAuthToken(null);
    setRole(null);
    setStudentSession(null);
    setQuestions(null);
    await loadAuthStatus();
  };

  if (booting || !authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F294A] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600 font-medium">
            Memuat Sistem Simulasi Ujian Matematika XI...
          </p>
        </div>
      </div>
    );
  }

  if (role === 'admin') {
    return (
      <TeacherDashboard
        adminUsername={authStatus.adminUsername}
        onLogout={handleLogout}
      />
    );
  }

  if (role === 'student' && studentSession) {
    if (studentSession.status === 'selesai' || studentSession.status === 'waktu_habis') {
      return <ResultPage session={studentSession} onLogout={handleLogout} />;
    }

    if (
      (studentSession.status === 'sedang_mengerjakan' || studentSession.status === 'terputus') &&
      questions
    ) {
      return (
        <ExamWorkspace
          session={studentSession}
          initialQuestions={questions}
          onExamCompleted={handleExamCompleted}
        />
      );
    }

    return (
      <InstructionsPage
        session={studentSession}
        onStartExam={handleStartExam}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <LoginPage
      authStatus={authStatus}
      onLoginSuccess={handleLoginSuccess}
      onRefreshStatus={async () => {
        await loadAuthStatus();
      }}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}

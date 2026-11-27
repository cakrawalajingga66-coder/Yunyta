import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Silakan periksa konfigurasi Firebase Anda (client is offline).');
      return false;
    }
    return true;
  }
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInTeacherWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  if (user.email === 'cakrawalajingga66@gmail.com' && user.emailVerified) {
    const adminPath = `admins/${user.uid}`;
    try {
      await setDoc(
        doc(db, 'admins', user.uid),
        {
          uid: user.uid,
          email: user.email,
          displayName: (user.displayName || 'Guru Matematika XI').slice(0, 120),
          role: 'admin',
          createdAt: serverTimestamp(),
        },
        { merge: false }
      ).catch(async () => {
        // Document may already exist; update allowed profile fields
        await setDoc(
          doc(db, 'admins', user.uid),
          {
            displayName: (user.displayName || 'Guru Matematika XI').slice(0, 120),
            email: user.email,
          },
          { merge: true }
        );
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, adminPath);
    }
  }
  return user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export interface SyncStudentPayload {
  username: string;
  name: string;
  className: string;
  status: string;
  startedAt: number | null;
  endsAt: number | null;
  submittedAt: number | null;
  durationSeconds: number | null;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  violationCount: number;
}

export interface SyncConfigPayload {
  title: string;
  durationMinutes: number;
  isExamActive: boolean;
  scheduledOpenAt: string;
  deadlineAt: string;
  maxViolations: number;
  violationPolicy: 'log_only' | 'warn' | 'auto_submit';
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showScoreToStudent: boolean;
}

export async function syncSnapshotToFirestore(
  config: SyncConfigPayload,
  students: SyncStudentPayload[]
): Promise<{ syncedCount: number }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan hubungkan akun Google terlebih dahulu untuk sinkronisasi Firestore.');
  }

  try {
    await setDoc(doc(db, 'exam_config', 'main'), {
      title: config.title.slice(0, 150),
      durationMinutes: config.durationMinutes,
      isExamActive: config.isExamActive,
      scheduledOpenAt: (config.scheduledOpenAt || '').slice(0, 64),
      deadlineAt: config.deadlineAt.slice(0, 64),
      maxViolations: config.maxViolations,
      violationPolicy: config.violationPolicy,
      shuffleQuestions: config.shuffleQuestions,
      shuffleOptions: config.shuffleOptions,
      showScoreToStudent: config.showScoreToStudent,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'exam_config/main');
  }

  try {
    const batch = writeBatch(db);
    for (const s of students) {
      const ref = doc(collection(db, 'exam_students'), s.username);
      const docData: Record<string, unknown> = {
        username: s.username,
        name: s.name.slice(0, 120),
        className: s.className.slice(0, 40),
        status: s.status,
        correctCount: s.correctCount,
        wrongCount: s.wrongCount,
        unansweredCount: s.unansweredCount,
        score: s.score,
        violationCount: s.violationCount,
        ownerUid: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (typeof s.startedAt === 'number') docData.startedAt = s.startedAt;
      if (typeof s.endsAt === 'number') docData.endsAt = s.endsAt;
      if (typeof s.submittedAt === 'number') docData.submittedAt = s.submittedAt;
      if (typeof s.durationSeconds === 'number') docData.durationSeconds = s.durationSeconds;
      batch.set(ref, docData);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'exam_students');
  }

  return { syncedCount: students.length };
}

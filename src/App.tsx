import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInWithPopup, signInWithRedirect, sendPasswordResetEmail, signOut
} from "firebase/auth";
import type { User } from "firebase/auth";
import { collection, doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import {
  Flame, Target, Trophy, Zap, Plus, Minus, LogOut, Mail, Lock,
  CheckCircle2, CalendarDays, BarChart3, Settings, ShieldCheck,
  BookOpen, Sparkles, Trash2, Star, Play, Pause, RotateCcw, Coffee,
  ChevronLeft, ChevronRight, TrendingUp, AlertTriangle, Award,
  Crown, Gift, Flag, Check, GraduationCap, Quote as QuoteIcon, RefreshCw,
  Bell, User as UserIcon
} from "lucide-react";
import { auth, db, firebaseConfigured, googleProvider } from "./firebase";
import { SUBJECTS } from "./types";
import type { Challenge, ChallengePresetDef, DailyLog, Mission, MissionDay, Profile, Subject } from "./types";
import {
  BADGES, CHALLENGE_PRESETS, SUBJECT_COLORS, addDays, buildWeekReport, calcStreak,
  challengeProgress, defaultProfile, earnedBadges, emptyLog, fromKey, gainRewards,
  getMissedDays, levelInfo, longDate, missionDayFor, missionProgress,
  QUOTES, examTimer, normalizeProfile, pad, quoteForDate, rangeLabel, recentAverage,
  recentWeekStarts, shortDate, startOfWeek, todayKey
} from "./logic";

type Tab = "today" | "history" | "reports" | "rewards" | "settings";
type TimerMode = "focus" | "break";
type TimerState = { mode: TimerMode; running: boolean; endAt: number | null; remaining: number };

const TAB_TITLES: Record<Tab, string> = {
  today: "Today's challenge",
  history: "Your progress",
  reports: "Weekly reports",
  rewards: "Rewards & badges",
  settings: "Challenge settings"
};
const NAV_ITEMS: { id: Tab; label: string; icon: typeof Target }[] = [
  { id: "today", label: "Today", icon: Target },
  { id: "history", label: "History", icon: BarChart3 },
  { id: "reports", label: "Reports", icon: TrendingUp },
  { id: "rewards", label: "Rewards", icon: Trophy },
  { id: "settings", label: "Settings", icon: Settings }
];
const SUBJECT_SHORT: Record<Subject, string> = { Physics: "Phy", Chemistry: "Che", Mathematics: "Mat" };
const FOCUS_XP = 20;
const FOCUS_COINS = 5;
const TARGET_XP = 100;
const TARGET_COINS = 50;

type NotifItem = { id: string; kind: "exam" | "mission" | "target" | "streak" | "missed" | "badge"; title: string; body: string; tab: Tab };
const NOTIF_ICONS: Record<NotifItem["kind"], typeof Bell> = {
  exam: GraduationCap, mission: Gift, target: CheckCircle2, streak: Flame, missed: AlertTriangle, badge: Award
};
const cleanName = (value: string) => value.trim().replace(/\s+/g, " ").slice(0, 30);
const EMAIL_RE = /^\S+@\S+\.\S+$/;

function authErrorCode(e: unknown): string {
  return typeof e === "object" && e !== null && "code" in e ? String((e as { code?: unknown }).code ?? "") : "";
}

function authMessage(e: unknown): string {
  switch (authErrorCode(e)) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "Email or password is not correct. Check them and try again.";
    case "auth/invalid-email":
    case "auth/missing-email":
      return "Type a valid email address.";
    case "auth/email-already-in-use":
      return "This email already has an account. Sign in instead.";
    case "auth/weak-password":
    case "auth/missing-password":
      return "Password must have at least 6 characters.";
    case "auth/too-many-requests":
      return "Too many tries. Wait a minute and try again.";
    case "auth/network-request-failed":
      return "No internet connection. Check your network and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in was closed. Try again.";
    case "auth/popup-blocked":
      return "The browser blocked the Google pop-up. Allow pop-ups or sign in with email.";
    case "auth/account-exists-with-different-credential":
      return "This email uses another sign-in method. Use that method or sign in with email.";
    case "auth/operation-not-allowed":
      return "This sign-in method is off. Turn it on in the Firebase Console.";
    case "auth/unauthorized-domain":
      return "This website address is not allowed. Add it in Firebase Authentication, Settings, Authorized domains.";
    default:
      return e instanceof Error && e.message ? e.message : "Something went wrong. Try again.";
  }
}

const formatClock = (seconds: number) => `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [log, setLog] = useState<DailyLog>(() => emptyLog(todayKey()));
  const [history, setHistory] = useState<DailyLog[]>([]);
  const [profile, setProfile] = useState<Profile>(() => defaultProfile());
  const [profileReady, setProfileReady] = useState(false);
  const [activeSubject, setActiveSubject] = useState<Subject>("Physics");
  const [amount, setAmount] = useState(5);
  const [tab, setTab] = useState<Tab>("today");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [selectedDay, setSelectedDay] = useState<string | null>(() => todayKey());
  const [historySubject, setHistorySubject] = useState<Subject>("Physics");
  const [now, setNow] = useState(() => Date.now());
  const [quoteOffset, setQuoteOffset] = useState(0);
  const [signupName, setSignupName] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [timer, setTimer] = useState<TimerState>(() => ({
    mode: "focus", running: false, endAt: null, remaining: defaultProfile().pomodoro.focus * 60
  }));

  /* ---------- Auth ---------- */
  useEffect(() => {
    if (!auth) { setAuthReady(true); return; }
    return onAuthStateChanged(auth, u => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        const fresh = defaultProfile();
        setLog(emptyLog(todayKey()));
        setHistory([]);
        setProfile(fresh);
        setProfileReady(false);
        setTab("today");
        setSelectedDay(todayKey());
        setToast("");
        setSaving(false);
        setNotifOpen(false);
        setAccountOpen(false);
        setNameDraft("");
        setSignupName("");
        setAuthError("");
        setAuthNotice("");
        setAuthBusy(false);
        setEmail("");
        setPassword("");
        setTimer({ mode: "focus", running: false, endAt: null, remaining: fresh.pomodoro.focus * 60 });
      }
    });
  }, []);

  /* ---------- Firestore subscriptions ---------- */
  useEffect(() => {
    if (!user || !db) return;
    const profileRef = doc(db, "users", user.uid);
    const unsubProfile = onSnapshot(profileRef, snap => {
      if (snap.exists()) setProfile(normalizeProfile(snap.data() as Partial<Profile>));
      else void setDoc(profileRef, { ...defaultProfile(), createdAt: serverTimestamp() }, { merge: true });
      setProfileReady(true);
    }, () => {
      setProfileReady(true);
      setToast("Could not load your profile. Check your connection and Firestore rules.");
    });
    const logsRef = collection(db, "users", user.uid, "days");
    const unsubLogs = onSnapshot(logsRef, snap => {
      const rows = snap.docs.map(d => {
        const raw = d.data() as Partial<DailyLog>;
        const row: DailyLog = {
          date: raw.date || d.id,
          total: Number(raw.total) || 0,
          subjects: { Physics: 0, Chemistry: 0, Mathematics: 0, ...(raw.subjects || {}) },
          completed: Boolean(raw.completed),
          pomodoros: Number(raw.pomodoros) || 0,
          updatedAt: raw.updatedAt
        };
        return row;
      }).sort((a, b) => b.date.localeCompare(a.date));
      setHistory(rows);
      const today = rows.find(r => r.date === todayKey());
      setLog(today || emptyLog(todayKey()));
    }, () => {
      setToast("Could not load your daily history. Check your connection and Firestore rules.");
    });
    return () => { unsubProfile(); unsubLogs(); };
  }, [user]);

  /* ---------- Derived values ---------- */
  const today = todayKey();
  const progress = Math.max(0, Math.min(100, Math.round((log.total / Math.max(1, profile.target)) * 100)));
  const remaining = Math.max(0, profile.target - log.total);
  const streak = useMemo(() => calcStreak(history), [history]);
  const level = useMemo(() => levelInfo(profile.xp), [profile.xp]);
  const todayMissions = missionDayFor(today, profile).missions;
  const avg = useMemo(() => recentAverage(history), [history]);
  const thisWeek = useMemo(() => buildWeekReport(history, startOfWeek(today)), [history, today]);
  const prevWeek = useMemo(() => buildWeekReport(history, addDays(startOfWeek(today), -7)), [history, today]);
  const missed = useMemo(() => getMissedDays(history, profile.joinedDate), [history, profile.joinedDate]);
  const reports = useMemo(() => recentWeekStarts(6).map(s => buildWeekReport(history, s)), [history]);
  const challengeInfo = useMemo(
    () => (profile.challenge ? challengeProgress(profile.challenge, history) : null),
    [profile.challenge, history]
  );
  const subjectHistory = useMemo(() => {
    const rows = history.filter(h => (h.subjects[historySubject] ?? 0) > 0).slice(0, 30);
    const max = rows.reduce((m, h) => Math.max(m, h.subjects[historySubject] ?? 0), 0) || 1;
    const total = history.reduce((n, h) => n + (h.subjects[historySubject] ?? 0), 0);
    return { rows, max, total };
  }, [history, historySubject]);
  const totalQuestions = useMemo(() => history.reduce((n, h) => n + h.total, 0), [history]);
  const quoteBase = Math.max(0, QUOTES.findIndex(q => q.text === quoteForDate(today).text));
  const todayQuote = QUOTES[(quoteBase + quoteOffset) % QUOTES.length];
  const exam = examTimer(profile.examDate, now);
  const displayName = (profile.displayName || user?.email?.split("@")[0] || "Student").trim();
  const initial = displayName.charAt(0).toUpperCase() || "U";
  const examLabel = profile.examName || "JEE Main";
  const notifications: NotifItem[] = [];
  if (exam.isToday) {
    notifications.push({ id: `exam-${today}`, kind: "exam", title: "Exam day is here", body: `${examLabel} is today. Stay calm and do your best.`, tab: "today" });
  } else if (!exam.passed) {
    notifications.push({
      id: `exam-${today}`, kind: "exam",
      title: exam.days <= 7 ? `Only ${exam.days} ${exam.days === 1 ? "day" : "days"} left` : "Exam countdown",
      body: `${exam.days} ${exam.days === 1 ? "day" : "days"} left for ${examLabel}. Keep your daily pace.`, tab: "today"
    });
  }
  const readyMissions = todayMissions.filter(m => !m.claimed && missionProgress(m, log) >= m.target).length;
  if (readyMissions > 0) {
    notifications.push({
      id: `missions-${today}`, kind: "mission",
      title: `${readyMissions} ${readyMissions === 1 ? "mission is" : "missions are"} ready to claim`,
      body: "Open Daily Missions and collect your bonus XP and coins.", tab: "today"
    });
  }
  if (log.completed) {
    notifications.push({ id: `target-${today}`, kind: "target", title: "Daily target complete", body: `You solved ${log.total} questions today. Claim your reward: ${profile.reward}`, tab: "today" });
  }
  if (streak >= 2) {
    notifications.push({ id: `streak-${streak}`, kind: "streak", title: `${streak}-day streak`, body: "Log questions today to keep your streak alive.", tab: "today" });
  }
  if (missed.length > 0) {
    notifications.push({
      id: `missed-${missed.length}-${missed[missed.length - 1]}`, kind: "missed",
      title: `${missed.length} missed ${missed.length === 1 ? "day" : "days"}`,
      body: "One small session gets you back on track. Try 5 questions today.", tab: "history"
    });
  }
  profile.badges.forEach(id => {
    const badge = BADGES.find(b => b.id === id);
    if (badge) notifications.push({ id: `badge-${id}`, kind: "badge", title: `Badge unlocked: ${badge.name}`, body: badge.description, tab: "rewards" });
  });
  const unread = notifications.filter(n => !profile.notifRead.includes(n.id));

  /* ---------- Live clock for the exam countdown ---------- */
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  /* ---------- Close popovers on outside click or Escape ---------- */
  useEffect(() => {
    if (!notifOpen && !accountOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (notifOpen && notifRef.current && !notifRef.current.contains(t)) setNotifOpen(false);
      if (accountOpen && accountRef.current && !accountRef.current.contains(t)) setAccountOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setNotifOpen(false); setAccountOpen(false); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [notifOpen, accountOpen]);

  /* ---------- Toast auto-dismiss ---------- */
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 5500);
    return () => window.clearTimeout(id);
  }, [toast]);

  /* ---------- Safer profile patch (deep-merges maps; owner rules allow any fields) ---------- */
  async function patchProfile(patch: Record<string, unknown>) {
    if (!user || !db) return;
    try {
      await setDoc(doc(db, "users", user.uid), patch, { merge: true });
    } catch {
      setToast("Could not save. Check your connection and Firebase rules.");
    }
  }

  async function persistLog(next: DailyLog, nextProfile?: Profile) {
    if (!user || !db) return;
    setSaving(true);
    try {
      await setDoc(doc(db, "users", user.uid, "days", next.date), { ...next, updatedAt: serverTimestamp() });
      if (nextProfile) await setDoc(doc(db, "users", user.uid), nextProfile, { merge: true });
    } catch {
      setToast("Could not save. Check your connection and Firebase rules.");
    } finally {
      setSaving(false);
    }
  }

  /* ---------- Daily missions: create once per day and store on the profile ---------- */
  useEffect(() => {
    if (!user || !db || !profileReady) return;
    const key = todayKey();
    const day = missionDayFor(key, profile);
    if (profile.missions[key] === day) return;
    setProfile(p => ({ ...p, missions: { ...p.missions, [key]: day } }));
    void patchProfile({ missions: { [key]: day } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profileReady, profile.missions]);

  /* ---------- Badges: unlock and save on the profile ---------- */
  useEffect(() => {
    if (!user || !db || !profileReady) return;
    const earned = earnedBadges(history, streak);
    const fresh = earned.filter(id => !profile.badges.includes(id));
    if (fresh.length === 0) return;
    const badges = [...profile.badges, ...fresh];
    setProfile(p => ({ ...p, badges }));
    void patchProfile({ badges });
    const names = fresh.map(id => BADGES.find(b => b.id === id)?.name).filter(Boolean).join(", ");
    setToast(`Badge unlocked: ${names}!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profileReady, history, streak, profile.badges]);

  /* ---------- Question counting ---------- */
  async function changeCount(delta: number) {
    if (!user) return;
    const current = log.subjects[activeSubject];
    if (delta < 0 && current === 0) return;
    const value = Math.max(0, current + delta);
    const subjects = { ...log.subjects, [activeSubject]: value };
    const total = SUBJECTS.reduce((sum, s) => sum + subjects[s], 0);
    // Completed is sticky for the day, so XP and coins are awarded only once.
    const completed = log.completed || total >= profile.target;
    const next: DailyLog = { ...log, subjects, total, completed };
    let nextProfile: Profile | undefined;
    let message = delta > 0 ? "Progress saved." : "Progress updated.";
    if (completed && !log.completed) {
      const gain = gainRewards(profile, TARGET_XP, TARGET_COINS);
      nextProfile = gain.next;
      message = `Target completed! +${TARGET_XP} XP and +${TARGET_COINS} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""} Claim your reward.`;
    }
    setLog(next);
    if (nextProfile) setProfile(nextProfile);
    setToast(message);
    await persistLog(next, nextProfile);
  }

  async function claimMission(mission: Mission) {
    if (!user || !db) return;
    const key = todayKey();
    const day = missionDayFor(key, profile);
    if (mission.claimed) return;
    if (missionProgress(mission, log) < mission.target) return;
    const updatedDay: MissionDay = {
      ...day,
      missions: day.missions.map(m => (m.id === mission.id ? { ...m, claimed: true } : m))
    };
    const gain = gainRewards(profile, mission.xp, mission.coins);
    const nextProfile: Profile = { ...gain.next, missions: { ...profile.missions, [key]: updatedDay } };
    setProfile(nextProfile);
    setToast(`Mission claimed! +${mission.xp} XP and +${mission.coins} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""}`);
    try {
      await setDoc(doc(db, "users", user.uid), {
        xp: nextProfile.xp, coins: nextProfile.coins, missions: { [key]: updatedDay }
      }, { merge: true });
    } catch {
      setToast("Could not save. Check your connection and Firebase rules.");
    }
  }

  /* ---------- Tabs, notifications and account ---------- */
  function goTab(next: Tab) {
    setTab(next);
    setNotifOpen(false);
    setAccountOpen(false);
    window.scrollTo({ top: 0 });
  }

  async function markNotificationsRead(ids: string[]) {
    if (ids.length === 0) return;
    const merged = Array.from(new Set([...profile.notifRead, ...ids])).slice(-100);
    setProfile(p => ({ ...p, notifRead: merged }));
    await patchProfile({ notifRead: merged });
  }

  function openNotification(n: NotifItem) {
    void markNotificationsRead([n.id]);
    goTab(n.tab);
  }

  function toggleAccount() {
    setNotifOpen(false);
    setAccountOpen(open => {
      if (!open) setNameDraft(profile.displayName);
      return !open;
    });
  }

  async function saveName() {
    if (!user || !db) return;
    const clean = cleanName(nameDraft);
    setProfile(p => ({ ...p, displayName: clean }));
    setToast(clean ? `Name saved. Hello, ${clean}!` : "Name cleared. Your email name is used now.");
    await patchProfile({ displayName: clean });
    setAccountOpen(false);
  }

  /* ---------- Pomodoro timer (timestamp based, survives tab switches) ---------- */
  const completeRef = useRef<(mode: TimerMode) => void>(() => {});
  completeRef.current = (mode: TimerMode) => {
    if (!user) return;
    if (mode === "focus") {
      const nextLog: DailyLog = { ...log, pomodoros: (log.pomodoros ?? 0) + 1 };
      const gain = gainRewards(profile, FOCUS_XP, FOCUS_COINS);
      const nextProfile = gain.next;
      setLog(nextLog);
      setProfile(nextProfile);
      setTimer({ mode: "break", running: false, endAt: null, remaining: profile.pomodoro.break * 60 });
      setToast(`Focus session complete! +${FOCUS_XP} XP and +${FOCUS_COINS} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""} Take a ${profile.pomodoro.break}-minute break.`);
      void persistLog(nextLog, nextProfile);
    } else {
      setTimer({ mode: "focus", running: false, endAt: null, remaining: profile.pomodoro.focus * 60 });
      setToast("Break is over. Start your next focus session when you are ready.");
    }
  };

  useEffect(() => {
    if (!timer.running || !timer.endAt) return;
    const endAt = timer.endAt;
    const mode = timer.mode;
    let done = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      if (left <= 0) {
        if (done) return;
        done = true;
        setTimer(t => ({ ...t, running: false, endAt: null, remaining: 0 }));
        completeRef.current(mode);
      } else {
        setTimer(t => (t.remaining === left ? t : { ...t, remaining: left }));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [timer.running, timer.endAt, timer.mode]);

  function toggleTimer() {
    setTimer(t => {
      if (t.running) {
        return {
          ...t, running: false, endAt: null,
          remaining: t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remaining
        };
      }
      return { ...t, running: true, endAt: Date.now() + Math.max(1, t.remaining) * 1000 };
    });
  }

  function resetTimer() {
    setTimer(t => ({
      mode: t.mode, running: false, endAt: null,
      remaining: (t.mode === "focus" ? profile.pomodoro.focus : profile.pomodoro.break) * 60
    }));
  }

  function switchTimerMode(mode: TimerMode) {
    setTimer({
      mode, running: false, endAt: null,
      remaining: (mode === "focus" ? profile.pomodoro.focus : profile.pomodoro.break) * 60
    });
  }

  /* ---------- Challenges and settings ---------- */
  async function startChallenge(preset: ChallengePresetDef) {
    if (!user || !db) return;
    const challenge: Challenge = { id: preset.id, title: preset.title, days: preset.days, startDate: todayKey() };
    setProfile(p => ({ ...p, challenge }));
    setToast(`${preset.title} started. Day 1 begins today.`);
    await patchProfile({ challenge });
  }

  async function cancelChallenge() {
    if (!user || !db) return;
    setProfile(p => ({ ...p, challenge: null }));
    setToast("Challenge cancelled.");
    await patchProfile({ challenge: null });
  }

  async function saveProfile() {
    if (!user || !db) return;
    const next: Profile = {
      ...profile,
      displayName: cleanName(profile.displayName),
      examName: profile.examName.trim().slice(0, 40) || defaultProfile().examName,
      examDate: /^\d{4}-\d{2}-\d{2}$/.test(profile.examDate) ? profile.examDate : defaultProfile().examDate,
      target: Math.max(1, Math.min(1000, Math.round(profile.target) || 1)),
      pomodoro: {
        focus: Math.max(1, Math.min(180, Math.round(profile.pomodoro.focus) || 25)),
        break: Math.max(1, Math.min(60, Math.round(profile.pomodoro.break) || 5))
      }
    };
    setProfile(next);
    try {
      await setDoc(doc(db, "users", user.uid), {
        target: next.target, reward: next.reward, consequence: next.consequence, pomodoro: next.pomodoro,
        examName: next.examName, examDate: next.examDate, displayName: next.displayName
      }, { merge: true });
      setToast("Challenge settings saved.");
    } catch {
      setToast("Could not save. Check your connection and Firebase rules.");
    }
    if (!timer.running) {
      setTimer({ mode: "focus", running: false, endAt: null, remaining: next.pomodoro.focus * 60 });
    }
  }

  /* ---------- Auth actions ---------- */
  async function authenticate() {
    if (!auth || authBusy) return;
    setAuthError("");
    setAuthNotice("");
    const cleanEmail = email.trim();
    if (!EMAIL_RE.test(cleanEmail)) { setAuthError("Type a valid email address."); return; }
    if (password.length < 6) { setAuthError("Password must have at least 6 characters."); return; }
    setAuthBusy(true);
    try {
      if (isSignup) {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const clean = cleanName(signupName);
        if (clean && db) await setDoc(doc(db, "users", cred.user.uid), { displayName: clean }, { merge: true });
      } else await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (e: unknown) {
      setAuthError(authMessage(e));
    } finally {
      setAuthBusy(false);
    }
  }

  async function googleLogin() {
    if (!auth || authBusy) return;
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e: unknown) {
      const code = authErrorCode(e);
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        try { await signInWithRedirect(auth, googleProvider); return; }
        catch (e2: unknown) { setAuthError(authMessage(e2)); }
      } else {
        setAuthError(authMessage(e));
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function resetPassword() {
    if (!auth || authBusy) return;
    setAuthError("");
    setAuthNotice("");
    const cleanEmail = email.trim();
    if (!EMAIL_RE.test(cleanEmail)) { setAuthError("Type your email address first. Then tap Forgot password."); return; }
    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthNotice(`Password reset email sent to ${cleanEmail}. Check your inbox and spam folder.`);
    } catch (e: unknown) {
      setAuthError(authMessage(e));
    } finally {
      setAuthBusy(false);
    }
  }

  function switchAuthMode() {
    setAuthError("");
    setAuthNotice("");
    setIsSignup(!isSignup);
  }

  /* ---------- Screens ---------- */
  if (!authReady) return <main className="center"><div className="loader" />Loading your challenge…</main>;

  if (!firebaseConfigured) return <main className="setup-screen">
    <div className="setup-card">
      <div className="brand-mark"><Target /></div>
      <p className="eyebrow">YOUR DAILY SYSTEM</p>
      <h1>100 Questions<span>.</span></h1>
      <p className="muted">Your app is ready. Connect Firebase to enable secure accounts and cross-device cloud sync.</p>
      <div className="setup-steps">
        <b>Quick setup</b>
        <ol>
          <li>Create a Firebase project at <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a>.</li>
          <li>Register a Web App and copy its Firebase config.</li>
          <li>Enable Authentication → Email/Password (and Google if wanted).</li>
          <li>Create a Firestore database in production mode.</li>
          <li>Copy <code>.env.example</code> to <code>.env</code> and fill in your config.</li>
          <li>Publish the Firestore rules from <code>firestore.rules</code>.</li>
        </ol>
      </div>
      <p className="tiny">Then run <code>npm run dev</code>. The study tracker, Pomodoro timer, missions, badges, and reports unlock after you sign in.</p>
    </div>
  </main>;

  if (!user) return <main className="auth-screen">
    <div className="auth-card">
      <div className="brand-mark"><Target /></div>
      <p className="eyebrow">YOUR DAILY SYSTEM</p>
      <h1>100 Questions<span>.</span></h1>
      <p className="muted">Small daily wins. Serious long-term progress.</p>
      {isSignup && <>
        <label>Your name</label>
        <div className="field"><UserIcon size={17} /><input value={signupName} maxLength={30} autoComplete="name" onChange={e => setSignupName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void authenticate(); }} placeholder="How should we call you?" /></div>
      </>}
      <label>Email address</label>
      <div className="field"><Mail size={17} /><input value={email} autoComplete="email" onChange={e => setEmail(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void authenticate(); }} placeholder="you@example.com" type="email" /></div>
      <label>Password</label>
      <div className="field"><Lock size={17} /><input value={password} autoComplete={isSignup ? "new-password" : "current-password"} onChange={e => setPassword(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void authenticate(); }} placeholder="At least 6 characters" type="password" /></div>
      {!isSignup && <div className="forgot-row"><button type="button" className="link-btn" disabled={authBusy} onClick={() => void resetPassword()}>Forgot password?</button></div>}
      {authError && <p className="error" role="alert">{authError}</p>}
      {authNotice && <p className="auth-notice" role="status">{authNotice}</p>}
      <button className="primary full" disabled={authBusy} onClick={() => void authenticate()}>{authBusy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}</button>
      <button className="google full" disabled={authBusy} onClick={() => void googleLogin()}>Continue with Google</button>
      <p className="switch-auth">{isSignup ? "Already registered?" : "New here?"} <button onClick={switchAuthMode}>{isSignup ? "Sign in" : "Create an account"}</button></p>
    </div>
  </main>;

  if (!profileReady) return <main className="center"><div className="loader" />Loading your profile…</main>;

  /* ---------- Timer display helpers ---------- */
  const timerTotal = (timer.mode === "focus" ? profile.pomodoro.focus : profile.pomodoro.break) * 60;
  const timerPct = Math.max(0, Math.min(100, ((timerTotal - timer.remaining) / Math.max(1, timerTotal)) * 100));
  const timerPaused = !timer.running && timer.remaining < timerTotal && timer.remaining > 0;
  const mainReport = reports[0];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Target size={20} /></div><div><b>100 QUESTIONS</b><small>DAILY CHALLENGE</small></div></div>
      <nav>
        {NAV_ITEMS.map(item => {
          const Icon = item.icon;
          return <button key={item.id} className={tab === item.id ? "nav active" : "nav"} onClick={() => goTab(item.id)}><Icon size={18} /> {item.label}</button>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="user-chip"><div className="avatar">{initial}</div><div className="user-meta"><b>{displayName}</b><small>{user.email}</small></div></div>
        <button className="logout" onClick={() => auth && void signOut(auth)}><LogOut size={16} /> Sign out</button>
      </div>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="topbar-title"><p className="eyebrow">{longDate(today)}</p><h2>{tab === "today" ? `Welcome, ${displayName}` : TAB_TITLES[tab]}</h2></div>
        <div className="top-actions">
          <span className="level-badge"><Star size={13} /> Level {level.level}</span>
          <span className="sync"><span /> Synced</span>
          <div className="pop-wrap" ref={notifRef}>
            <button className="icon-badge-btn" aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ""}`} aria-expanded={notifOpen} onClick={() => { setAccountOpen(false); setNotifOpen(open => !open); }}>
              <Bell size={18} />
              {unread.length > 0 && <span className="notif-count">{unread.length > 9 ? "9+" : unread.length}</span>}
            </button>
            {notifOpen && <div className="popover notif-pop" role="dialog" aria-label="Notifications">
              <div className="notif-head">
                <b>Notifications</b>
                {unread.length > 0
                  ? <button className="link-btn" onClick={() => void markNotificationsRead(notifications.map(n => n.id))}>Mark all read</button>
                  : <span className="tiny">All caught up</span>}
              </div>
              {notifications.length === 0
                ? <p className="tiny notif-empty">No notifications yet. Start solving to see updates here.</p>
                : <div className="notif-list">{notifications.map(n => {
                  const Icon = NOTIF_ICONS[n.kind];
                  const isUnread = unread.some(u => u.id === n.id);
                  return <button key={n.id} className={isUnread ? "notif-item unread" : "notif-item"} onClick={() => openNotification(n)}>
                    <span className="notif-icon"><Icon size={16} /></span>
                    <span className="notif-text"><b>{n.title}</b><small>{n.body}</small></span>
                    {isUnread && <i className="notif-dot" />}
                  </button>;
                })}</div>}
            </div>}
          </div>
          <div className="pop-wrap" ref={accountRef}>
            <button className="avatar-btn" aria-label="Account menu" aria-expanded={accountOpen} onClick={toggleAccount}>{initial}</button>
            {accountOpen && <div className="popover account-pop" role="dialog" aria-label="Account">
              <div className="account-head"><div className="avatar big">{initial}</div><div className="account-id"><b>{displayName}</b><small>{user.email}</small></div></div>
              <label className="pop-label" htmlFor="account-name">Your name</label>
              <div className="name-row">
                <div className="field"><UserIcon size={16} /><input id="account-name" value={nameDraft} maxLength={30} placeholder="Enter your name" onChange={e => setNameDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void saveName(); }} /></div>
                <button className="primary small" onClick={() => void saveName()}>Save</button>
              </div>
              <p className="tiny">This name shows in the greeting and on your profile. Leave it empty to use your email name.</p>
              <div className="account-actions">
                <button className="ghost-btn" onClick={() => goTab("settings")}><Settings size={14} /> Settings</button>
                <button className="ghost-btn danger" onClick={() => auth && void signOut(auth)}><LogOut size={14} /> Sign out</button>
              </div>
            </div>}
          </div>
        </div>
      </header>

      {/* ================= TODAY / DASHBOARD ================= */}
      {tab === "today" && <>
        <section className="spotlight-grid">
          <div className="panel quote-panel">
            <div className="quote-top"><span className="eyebrow">TODAY&apos;S MOTIVATION</span><span className="quote-mark"><QuoteIcon size={20} /></span></div>
            <p className="quote-text">&ldquo;{todayQuote.text}&rdquo;</p>
            <div className="quote-foot">
              <span className="quote-author">— {todayQuote.author}</span>
              <button className="ghost-btn small-btn" onClick={() => setQuoteOffset(o => o + 1)}><RefreshCw size={13} /> New quote</button>
            </div>
          </div>
          <div className={`panel exam-panel${exam.passed ? " over" : ""}`}>
            <div className="exam-head">
              <div><p className="eyebrow">EXAM COUNTDOWN</p><h3>{profile.examName || "JEE Main"}</h3></div>
              <div className="exam-icon"><GraduationCap size={20} /></div>
            </div>
            <div className="exam-clock" aria-live="polite">
              <div className="exam-unit"><b>{exam.passed ? "—" : exam.days}</b><small>{exam.passed ? "Passed" : exam.days === 1 ? "Day left" : "Days left"}</small></div>
              <div className="exam-unit"><b>{pad(exam.hours)}</b><small>Hours</small></div>
              <div className="exam-unit"><b>{pad(exam.minutes)}</b><small>Minutes</small></div>
              <div className="exam-unit"><b>{pad(exam.seconds)}</b><small>Seconds</small></div>
            </div>
            <p className="exam-date">
              {exam.isToday
                ? "Today is exam day. Stay calm. Do your best."
                : exam.passed
                  ? "The exam date has passed. Update it in Settings."
                  : `Exam day: ${longDate(profile.examDate)}. Update it in Settings.`}
            </p>
          </div>
        </section>

        <section className="hero-grid">
          <div className="panel progress-panel">
            <div className="panel-heading"><div><p className="eyebrow">DAILY TARGET</p><h3>Make today count.</h3></div><div className="target-icon"><Target /></div></div>
            <div className="progress-body">
              <ProgressRing value={progress} size={172} stroke={14}>
                <b className="ring-pct">{progress}%</b>
                <small>{log.total} / {profile.target}</small>
              </ProgressRing>
              <div className="progress-info">
                <div className="progress-number"><strong>{log.total}</strong><span>/ {profile.target} questions</span></div>
                <p className="muted small achieved">{remaining === 0 ? <><CheckCircle2 size={13} /> Target achieved. Claim your reward.</> : `${remaining} questions to go today.`}</p>
                <div className="level-row">
                  <div className="level-badge"><Star size={14} /><b>Level {level.level}</b></div>
                  <span className="level-title">{level.title}</span>
                </div>
                <div className="progress-track level-track"><div style={{ width: `${level.progress}%` }} /></div>
                <div className="progress-foot"><span>{profile.xp} XP total</span><span>{level.toNext} XP to level {level.level + 1}</span></div>
                <div className="mini-stats">
                  <div><Zap /><b>{profile.xp}</b><small>Total XP</small></div>
                  <div><Trophy /><b>{profile.coins}</b><small>Coins</small></div>
                  <div><Flame /><b>{streak}</b><small>Day streak</small></div>
                </div>
              </div>
            </div>
          </div>

          <div className="panel mission-panel missions-panel">
            <div className="section-heading"><div><p className="eyebrow">DAILY MISSIONS</p><h3>Small wins for today</h3></div><Gift size={18} /></div>
            <div className="mission-list">
              {todayMissions.map(m => {
                const value = Math.min(missionProgress(m, log), m.target);
                const done = value >= m.target;
                return <div className={`mission-item${m.claimed ? " claimed" : done ? " done" : ""}`} key={m.id}>
                  <div className="mission-info">
                    <b>{m.title}</b>
                    <small>{value}/{m.target} · +{m.xp} XP · +{m.coins} coins</small>
                    <div className="mini-track"><div style={{ width: `${m.target ? (value / m.target) * 100 : 0}%` }} /></div>
                  </div>
                  {m.claimed
                    ? <span className="pill green"><Check size={11} /> Claimed</span>
                    : <button className="claim-btn" disabled={!done} onClick={() => void claimMission(m)}>{done ? "Claim" : "Locked"}</button>}
                </div>;
              })}
            </div>
            <p className="tiny">Four rotating missions each day. Claim them for bonus XP and coins. They stay the same all day.</p>
          </div>
        </section>

        <section className="panel tracker-panel">
          <div className="section-heading"><div><p className="eyebrow">QUESTION TRACKER</p><h3>Log your practice</h3></div><span className="live-tag">● LIVE TOTAL</span></div>
          <div className="subject-tabs">{SUBJECTS.map(s => <button key={s} className={activeSubject === s ? "subject active" : "subject"} onClick={() => setActiveSubject(s)}>{s}<b>{log.subjects[s]}</b></button>)}</div>
          <div className="counter-area">
            <div><span className="counter-label">Adding to</span><h2>{activeSubject}</h2><p className="muted">Record questions you have actually attempted and checked.</p></div>
            <div className="counter-controls">
              <button className="counter-btn" onClick={() => void changeCount(-amount)} disabled={log.subjects[activeSubject] === 0}><Minus /></button>
              <div className="amount">{amount}</div>
              <button className="counter-btn add" onClick={() => void changeCount(amount)}><Plus /></button>
            </div>
          </div>
          <div className="quick-add"><span>Quick add</span>{[1, 5, 10, 20].map(n => <button key={n} className={amount === n ? "quick active" : "quick"} onClick={() => setAmount(n)}>+{n}</button>)}<span className="saving">{saving ? "Saving…" : "Auto-saves to cloud"}</span></div>
        </section>

        <section className="study-grid">
          <div className="panel pomo-panel">
            <div className="section-heading"><div><p className="eyebrow">STUDY TIMER</p><h3>Pomodoro</h3></div><div className={`mode-chip ${timer.mode}`}><Coffee size={13} />{timer.mode === "focus" ? "Focus" : "Break"}</div></div>
            <div className="pomo-body">
              <div className="pomo-ring">
                <ProgressRing value={timerPct} size={150} stroke={11}>
                  <b className="pomo-time">{formatClock(timer.remaining)}</b>
                  <small>{timer.running ? "Running" : timerPaused ? "Paused" : timer.mode === "focus" ? "Focus" : "Break"}</small>
                </ProgressRing>
              </div>
              <div className="pomo-side">
                <div className="mode-switch">
                  <button className={timer.mode === "focus" ? "active" : ""} onClick={() => switchTimerMode("focus")}>Focus {profile.pomodoro.focus}m</button>
                  <button className={timer.mode === "break" ? "active" : ""} onClick={() => switchTimerMode("break")}>Break {profile.pomodoro.break}m</button>
                </div>
                <div className="pomo-actions">
                  <button className="primary" onClick={toggleTimer}>{timer.running ? <><Pause size={15} /> Pause</> : <><Play size={15} /> {timerPaused ? "Resume" : "Start"}</>}</button>
                  <button className="ghost-btn" onClick={resetTimer}><RotateCcw size={15} /> Reset</button>
                </div>
                <p className="tiny">Focus sessions finished today: <b>{log.pomodoros ?? 0}</b>. Each finished focus session gives +{FOCUS_XP} XP, +{FOCUS_COINS} coins, and counts toward Pomodoro missions.</p>
              </div>
            </div>
          </div>

          <div className="panel subject-panel">
            <div className="section-heading"><div><p className="eyebrow">SUBJECT PROGRESS</p><h3>Where today's work went</h3></div><BookOpen size={18} /></div>
            {SUBJECTS.map(s => {
              const count = log.subjects[s];
              const share = log.total ? Math.round((count / log.total) * 100) : 0;
              return <div className="subject-row" key={s}>
                <div className="subject-row-head"><span><i className="dot" style={{ background: SUBJECT_COLORS[s] }} />{s}</span><b>{count} <small>· {share}%</small></b></div>
                <div className="break-track"><div style={{ width: `${share}%`, background: SUBJECT_COLORS[s] }} /></div>
              </div>;
            })}
            <div className="subject-foot"><span>Total today</span><b>{log.total} / {profile.target} questions</b></div>
          </div>
        </section>

        <section className="stats-grid">
          <div className="panel stats-panel">
            <div className="section-heading"><div><p className="eyebrow">DAILY & WEEKLY STATS</p><h3>Pace check</h3></div><TrendingUp size={18} /></div>
            <div className="stat-grid">
              <div className="stat-box">
                <small>Today</small>
                <b>{log.total}</b>
                <span className={`trend ${avg !== null && log.total < avg ? "down" : "up"}`}>
                  {avg === null ? "No recent data yet" : log.total >= avg ? `▲ ${Math.round(log.total - avg)} vs recent average` : `▼ ${Math.round(avg - log.total)} vs recent average`}
                </span>
                <p className="tiny">Recent average: {avg === null ? "—" : avg.toFixed(1)} questions per logged day (last 7 days).</p>
              </div>
              <div className="stat-box">
                <small>This week</small>
                <b>{thisWeek.total}</b>
                <span className={`trend ${thisWeek.trend !== null && thisWeek.trend < 0 ? "down" : "up"}`}>
                  {thisWeek.trend === null ? (thisWeek.total > 0 ? "New this week" : "No data yet") : `${thisWeek.trend >= 0 ? "▲" : "▼"} ${Math.abs(thisWeek.trend)}% vs last week`}
                </span>
                <p className="tiny">Last week: {prevWeek.total} questions. Days hit this week: {thisWeek.daysHit}.</p>
              </div>
            </div>
          </div>

          <div className="panel heat-panel">
            <div className="section-heading"><div><p className="eyebrow">CONSISTENCY MAP</p><h3>Calendar heatmap</h3></div><CalendarDays size={18} /></div>
            <Heatmap history={history} target={profile.target} today={today} selected={selectedDay} onSelect={setSelectedDay} />
          </div>
        </section>

        <section className="bottom-grid">
          <div className="panel reward-panel">
            <div className="section-heading"><div><p className="eyebrow">YOUR INCENTIVE</p><h3>Reward & accountability</h3></div><Sparkles /></div>
            <div className="reward-row"><div className="reward-symbol"><Trophy /></div><div><b>When you hit your target</b><p>{profile.reward}</p></div><span className="pill green">+{TARGET_XP} XP</span></div>
            <div className="reward-row"><div className="reward-symbol warn"><ShieldCheck /></div><div><b>If you miss your target</b><p>{profile.consequence}</p></div><span className="pill amber">Accountability</span></div>
            {profile.challenge && challengeInfo
              ? <div className="reward-row"><div className="reward-symbol"><Flag /></div><div><b>{profile.challenge.title}</b><p>Day {challengeInfo.dayNumber} of {profile.challenge.days} · {challengeInfo.hit} {challengeInfo.hit === 1 ? "day" : "days"} hit{challengeInfo.complete ? " · Complete!" : ""}</p></div><span className="pill green">{challengeInfo.percent}%</span></div>
              : <div className="reward-row"><div className="reward-symbol"><Flag /></div><div><b>No active challenge</b><p>Pick a 3, 7, 14, or 30-day challenge and track it here.</p></div><button className="pill-link" onClick={() => setTab("rewards")}>Choose</button></div>}
            <p className="tiny">Consequences are reminders and habit boundaries—not food restriction, sleep loss, pain, or excessive exercise.</p>
          </div>
          <div className="panel breakdown">
            <p className="eyebrow">TODAY'S BREAKDOWN</p><h3>By subject</h3>
            {SUBJECTS.map(s => <div className="break-row" key={s}><div><span>{s}</span><b>{log.subjects[s]}</b></div><div className="break-track"><div style={{ width: `${log.total ? (log.subjects[s] / log.total) * 100 : 0}%`, background: SUBJECT_COLORS[s] }} /></div></div>)}
          </div>
        </section>
      </>}

      {/* ================= HISTORY ================= */}
      {tab === "history" && <div className="stack">
        <section className="panel history-panel">
          <div className="section-heading"><div><p className="eyebrow">YOUR CONSISTENCY</p><h3>Recent days</h3></div><CalendarDays size={18} /></div>
          <div className="history-summary four">
            <div><b>{history.length}</b><small>Days tracked</small></div>
            <div><b>{totalQuestions}</b><small>Total questions</small></div>
            <div><b>{history.filter(h => h.completed).length}</b><small>Targets reached</small></div>
            <div><b>{missed.length}</b><small>Missed days</small></div>
          </div>
          {history.length === 0 ? <p className="muted">Your daily history will appear here after your first entry.</p> : <div className="history-list">
            {history.slice(0, 60).map(h => <div className="history-item" key={h.date}>
              <div className="history-date"><b>{fromKey(h.date).toLocaleDateString(undefined, { weekday: "short" })}</b><small>{h.date}</small></div>
              <div className="history-bar"><div style={{ width: `${Math.min(100, (h.total / Math.max(1, profile.target)) * 100)}%` }} /></div>
              <b>{h.total}/{profile.target}</b>
              <span className={h.completed ? "status done" : "status"}>{h.completed ? "Completed" : "Missed"}</span>
            </div>)}
          </div>}
        </section>

        <section className="panel missed-panel">
          <div className="section-heading"><div><p className="eyebrow">MISSED DAYS</p><h3>Get back on track</h3></div><AlertTriangle size={18} /></div>
          {missed.length === 0
            ? <p className="muted small">No missed days since you started. Keep going.</p>
            : <>
              <div className="missed-callout">
                <b>{missed.length} missed {missed.length === 1 ? "day" : "days"}</b>
                <p>One small session gets you back. Pick one subject and solve 5 questions today. That is enough to restart the habit. A missed day is data, not a failure.</p>
              </div>
              <div className="date-chips">{missed.slice(-14).reverse().map(d => <span className="date-chip" key={d}>{shortDate(d)}</span>)}</div>
              {missed.length > 14 && <p className="tiny">Showing the 14 most recent missed days.</p>}
            </>}
        </section>

        <section className="panel subject-history-panel">
          <div className="section-heading"><div><p className="eyebrow">SUBJECT HISTORY</p><h3>Day by day by subject</h3></div><BarChart3 size={18} /></div>
          <div className="subject-pick">{SUBJECTS.map(s => <button key={s} className={historySubject === s ? "subject active" : "subject"} onClick={() => setHistorySubject(s)}>{s}<b>{history.reduce((n, h) => n + (h.subjects[s] ?? 0), 0)}</b></button>)}</div>
          <p className="tiny total-line"><b>{historySubject}:</b> {subjectHistory.total} questions in total · {totalQuestions > 0 ? Math.round((subjectHistory.total / totalQuestions) * 100) : 0}% of all questions.</p>
          {subjectHistory.rows.length === 0
            ? <p className="muted small">No {historySubject} questions logged yet.</p>
            : <div className="subject-history-list">{subjectHistory.rows.map(h => {
              const count = h.subjects[historySubject] ?? 0;
              return <div className="subject-history-item" key={h.date}>
                <div><b>{fromKey(h.date).toLocaleDateString(undefined, { weekday: "short" })}</b><small>{h.date}</small></div>
                <div className="subject-history-bar"><div style={{ width: `${(count / subjectHistory.max) * 100}%`, background: SUBJECT_COLORS[historySubject] }} /></div>
                <b>{count}</b>
              </div>;
            })}</div>}
        </section>
      </div>}

      {/* ================= WEEKLY REPORTS ================= */}
      {tab === "reports" && <div className="stack">
        <section className="panel report-panel">
          <div className="section-heading"><div><p className="eyebrow">WEEKLY REPORT</p><h3>This week</h3></div><TrendingUp size={18} /></div>
          <p className="tiny week-range">{rangeLabel(mainReport.start, mainReport.end)}</p>
          <div className="history-summary four">
            <div><b>{mainReport.total}</b><small>Total questions</small></div>
            <div><b>{mainReport.daysHit}/7</b><small>Days target hit</small></div>
            <div><b>{mainReport.bestDay ? mainReport.bestDay.total : 0}</b><small>Best day{mainReport.bestDay ? ` · ${shortDate(mainReport.bestDay.date)}` : ""}</small></div>
            <div><b>{mainReport.trend === null ? "—" : `${mainReport.trend >= 0 ? "+" : ""}${mainReport.trend}%`}</b><small>Trend vs last week</small></div>
          </div>
          <h4 className="mini-title">By subject</h4>
          {SUBJECTS.map(s => {
            const value = mainReport.subjects[s];
            const pct = mainReport.total ? Math.round((value / mainReport.total) * 100) : 0;
            return <div className="break-row" key={s}>
              <div><span>{s}</span><b>{value} · {pct}%</b></div>
              <div className="break-track"><div style={{ width: `${pct}%`, background: SUBJECT_COLORS[s] }} /></div>
            </div>;
          })}
          <p className="tiny report-note">Last week: {mainReport.prevTotal} questions. {mainReport.trend === null ? "Log questions this week to see a trend." : mainReport.trend >= 0 ? `You are ${mainReport.trend}% ahead of last week.` : `You are ${Math.abs(mainReport.trend)}% behind last week. One good day closes the gap.`}</p>
        </section>

        <section className="panel report-panel">
          <div className="section-heading"><div><p className="eyebrow">PAST WEEKS</p><h3>Recent weekly summaries</h3></div><CalendarDays size={18} /></div>
          <div className="week-list">
            {reports.slice(1).map(r => <div className="week-item" key={r.start}>
              <div>
                <b>{rangeLabel(r.start, r.end)}</b>
                <small>{r.daysHit} of 7 days hit · Best day: {r.bestDay ? `${r.bestDay.total} (${shortDate(r.bestDay.date)})` : "—"}</small>
                <small>{SUBJECTS.map(s => `${SUBJECT_SHORT[s]} ${r.subjects[s]}`).join(" · ")}</small>
              </div>
              <b className="week-total">{r.total}</b>
              <span className={`trend ${r.trend !== null && r.trend < 0 ? "down" : "up"}`}>{r.trend === null ? (r.total > 0 ? "New" : "—") : `${r.trend >= 0 ? "▲" : "▼"} ${Math.abs(r.trend)}%`}</span>
            </div>)}
          </div>
          <p className="tiny report-note">Weeks run Monday to Sunday. The trend compares each week with the week before it. Reports are in the app only; nothing is emailed.</p>
        </section>
      </div>}

      {/* ================= REWARDS ================= */}
      {tab === "rewards" && <div className="stack">
        <section className="panel level-panel">
          <div className="level-hero">
            <div className="level-orb"><Crown size={26} /></div>
            <div><p className="eyebrow">YOUR LEVEL</p><h3>Level {level.level} · {level.title}</h3><p className="muted small">{profile.xp} XP total · {level.toNext} XP to level {level.level + 1}</p></div>
            <div className="level-coins"><Trophy size={16} /><b>{profile.coins}</b><small>coins</small></div>
          </div>
          <div className="progress-track level-track"><div style={{ width: `${level.progress}%` }} /></div>
          <div className="progress-foot"><span>{level.current} XP</span><span>{level.next} XP</span></div>
          <p className="tiny level-note">XP comes from hitting your daily target (+{TARGET_XP} XP, +{TARGET_COINS} coins), finished Pomodoro focus sessions (+{FOCUS_XP} XP, +{FOCUS_COINS} coins), and claimed missions. Each level needs more XP than the one before.</p>
        </section>

        <section className="panel badges-panel">
          <div className="section-heading"><div><p className="eyebrow">ACHIEVEMENTS</p><h3>Badges</h3></div><Award size={18} /></div>
          <div className="badge-grid">
            {BADGES.map(b => {
              const unlocked = profile.badges.includes(b.id);
              return <div className={`badge${unlocked ? " unlocked" : ""}`} key={b.id}>
                <div className="badge-icon">{unlocked ? <Award size={20} /> : <Lock size={17} />}</div>
                <div>
                  <b>{b.name}</b>
                  <small>{b.description}</small>
                  <span className={`pill ${unlocked ? "green" : "muted-pill"}`}>{unlocked ? "Unlocked" : "Locked"}</span>
                </div>
              </div>;
            })}
          </div>
          <p className="tiny level-note">Unlocked badges are saved on your profile and sync across devices.</p>
        </section>

        <section className="panel challenge-panel">
          <div className="section-heading"><div><p className="eyebrow">ACCOUNTABILITY CHALLENGES</p><h3>Pick a challenge</h3></div><Flag size={18} /></div>
          {profile.challenge && challengeInfo
            ? <div className="active-challenge">
              <div className="active-head">
                <div><b>{profile.challenge.title}</b><small>Started {shortDate(profile.challenge.startDate)} · ends {shortDate(challengeInfo.end)}</small></div>
                <span className={`pill ${challengeInfo.complete ? "green" : "amber"}`}>{challengeInfo.complete ? "Complete" : `Day ${challengeInfo.dayNumber} of ${profile.challenge.days}`}</span>
              </div>
              <div className="progress-track"><div style={{ width: `${challengeInfo.percent}%` }} /></div>
              <div className="progress-foot"><span>{challengeInfo.hit} of {profile.challenge.days} {profile.challenge.days === 1 ? "day" : "days"} hit</span><span>{challengeInfo.complete ? "You finished the challenge 🎉" : `${challengeInfo.remaining} more days to hit`}</span></div>
              <button className="ghost-btn" onClick={() => void cancelChallenge()}><Trash2 size={14} /> Cancel challenge</button>
            </div>
            : <p className="muted small challenge-empty">No active challenge. Choose a preset below. A challenge counts the days you hit your daily target.</p>}
          <div className="challenge-grid">
            {CHALLENGE_PRESETS.map(p => {
              const active = profile.challenge?.id === p.id;
              return <div className={`challenge-card${active ? " active" : ""}`} key={p.id}>
                <b>{p.title}</b>
                <small>{p.description} {p.days} days, starting today.</small>
                <button className={active ? "ghost-btn" : "primary small"} disabled={active} onClick={() => void startChallenge(p)}>{active ? "Active" : profile.challenge ? "Switch to this" : "Start challenge"}</button>
              </div>;
            })}
          </div>
          <p className="tiny level-note">Your reward and consequence stay editable in Challenge settings. Challenges track progress only; they do not enforce punishments.</p>
        </section>
      </div>}

      {/* ================= SETTINGS ================= */}
      {tab === "settings" && <section className="panel settings-panel">
        <p className="eyebrow">MAKE IT YOURS</p><h3>Challenge settings</h3>
        <label>Your name</label>
        <input className="setting-input" type="text" maxLength={30} value={profile.displayName} placeholder="Name for the greeting" onChange={e => setProfile({ ...profile, displayName: e.target.value })} />
        <p className="tiny">This name shows in the top greeting and in the account menu. Leave it empty to use your email name.</p>
        <label>Daily question target</label>
        <input className="setting-input" type="number" min="1" max="1000" value={profile.target} onChange={e => setProfile({ ...profile, target: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })} />
        <div className="setting-row">
          <div>
            <label>Focus length (minutes)</label>
            <input className="setting-input" type="number" min="1" max="180" value={profile.pomodoro.focus} onChange={e => setProfile({ ...profile, pomodoro: { ...profile.pomodoro, focus: Math.max(1, Math.min(180, Number(e.target.value) || 1)) } })} />
          </div>
          <div>
            <label>Break length (minutes)</label>
            <input className="setting-input" type="number" min="1" max="60" value={profile.pomodoro.break} onChange={e => setProfile({ ...profile, pomodoro: { ...profile.pomodoro, break: Math.max(1, Math.min(60, Number(e.target.value) || 1)) } })} />
          </div>
        </div>
        <div className="setting-row">
          <div>
            <label>Exam name</label>
            <input className="setting-input" type="text" maxLength={40} value={profile.examName} placeholder="JEE Main 2027" onChange={e => setProfile({ ...profile, examName: e.target.value })} />
          </div>
          <div>
            <label>Exam date</label>
            <input className="setting-input" type="date" value={profile.examDate} onChange={e => setProfile({ ...profile, examDate: e.target.value || defaultProfile().examDate })} />
          </div>
        </div>
        <p className="tiny">The exam countdown on the Today tab uses this name and date. Check the official exam date and update it here.</p>
        <label>Reward for completing the target</label>
        <textarea value={profile.reward} onChange={e => setProfile({ ...profile, reward: e.target.value })} />
        <label>Consequence if you miss the target</label>
        <textarea value={profile.consequence} onChange={e => setProfile({ ...profile, consequence: e.target.value })} />
        <p className="tiny">Choose consequences that are safe and constructive. The app tracks your commitment; it does not enforce punishments automatically. Saving resets an idle Pomodoro timer to the new lengths.</p>
        <div className="settings-actions">
          <button className="primary" onClick={() => void saveProfile()}>Save settings</button>
          <button className="ghost-btn" onClick={() => auth && void signOut(auth)}><LogOut size={14} /> Sign out</button>
        </div>
        <p className="tiny settings-account">Signed in as <b>{user.email}</b> · synced with Firestore.</p>
      </section>}

      <footer>Built for consistency. Your data belongs to your account.</footer>
    </main>
    <nav className="mobile-nav" aria-label="Main navigation">
      {NAV_ITEMS.map(item => {
        const Icon = item.icon;
        const active = tab === item.id;
        return <button key={item.id} className={active ? "mnav active" : "mnav"} aria-current={active ? "page" : undefined} onClick={() => goTab(item.id)}>
          <span className="mnav-icon"><Icon size={20} />{active && <i className="mnav-dot" />}</span>
          <span className="mnav-label">{item.label}</span>
        </button>;
      })}
    </nav>
    {toast && <button className="toast" role="status" aria-live="polite" onClick={() => setToast("")}>{toast} <span>×</span></button>}
  </div>;
}

/* ================= Small components ================= */

function ProgressRing({ value, size = 168, stroke = 14, children }: {
  value: number; size?: number; stroke?: number; children: ReactNode;
}) {
  const gradientId = `ring-${useId().replace(/:/g, "")}`;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, value));
  return <div className="ring-wrap" style={{ width: size, height: size }}>
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring">
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8c72ff" />
          <stop offset="100%" stopColor="#55d6b1" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={radius} stroke="#27324a" strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2} cy={size / 2} r={radius} stroke={`url(#${gradientId})`} strokeWidth={stroke}
        fill="none" strokeLinecap="round" strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - pct / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-bar"
      />
    </svg>
    <div className="ring-center">{children}</div>
  </div>;
}

function Heatmap({ history, target, today, selected, onSelect }: {
  history: DailyLog[]; target: number; today: string; selected: string | null; onSelect: (key: string) => void;
}) {
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const byDate = useMemo(() => new Map(history.map(h => [h.date, h])), [history]);
  const first = new Date(y, m - 1, 1, 12);
  const daysInMonth = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${y}-${pad(m)}-${pad(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);

  const currentMonth = today.slice(0, 7);
  const prevMonth = () => setMonth(m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`);
  const nextMonth = () => setMonth(m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`);
  const selectedLog = selected ? byDate.get(selected) : undefined;

  const heatClass = (key: string) => {
    if (key > today) return "heat future";
    const l = byDate.get(key);
    if (!l || l.total <= 0) return "heat";
    if (l.completed || l.total >= target) return "heat l4";
    const ratio = l.total / Math.max(1, target);
    if (ratio < 0.34) return "heat l1";
    if (ratio < 0.67) return "heat l2";
    return "heat l3";
  };

  return <div className="heatmap-wrap">
    <div className="heat-head">
      <button className="icon-btn" onClick={prevMonth} aria-label="Previous month"><ChevronLeft size={16} /></button>
      <b>{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b>
      <button className="icon-btn" onClick={nextMonth} aria-label="Next month" disabled={month >= currentMonth}><ChevronRight size={16} /></button>
    </div>
    <div className="heat-grid">
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span className="heat-dow" key={i}>{d}</span>)}
      {cells.map((key, i) => key === null
        ? <span key={`empty-${i}`} />
        : <button
          key={key}
          className={`${heatClass(key)}${selected === key ? " sel" : ""}${key === today ? " today" : ""}`}
          onClick={() => onSelect(key)} disabled={key > today} title={key} aria-label={key}
        >{Number(key.slice(8, 10))}</button>)}
    </div>
    <div className="heat-legend"><span>Less</span><i className="heat l1" /><i className="heat l2" /><i className="heat l3" /><i className="heat l4" /><span>Target hit</span></div>
    {selected && <div className="heat-detail">
      <div className="heat-detail-head"><b>{longDate(selected)}</b><span>{selectedLog && selectedLog.total > 0 ? `${selectedLog.total} questions${selectedLog.pomodoros ? ` · ${selectedLog.pomodoros} focus` : ""}` : "No questions logged"}</span></div>
      {selectedLog && selectedLog.total > 0
        ? SUBJECTS.map(s => {
          const count = selectedLog.subjects?.[s] ?? 0;
          return <div className="break-row" key={s}>
            <div><span>{s}</span><b>{count}</b></div>
            <div className="break-track"><div style={{ width: `${(count / selectedLog.total) * 100}%`, background: SUBJECT_COLORS[s] }} /></div>
          </div>;
        })
        : <p className="tiny">Tap any past day in the calendar to see its subject breakdown here.</p>}
    </div>}
  </div>;
}

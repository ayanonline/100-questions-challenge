import { SUBJECTS } from "./types";
import type {
  BadgeDef, BadgeId, Challenge, ChallengePresetDef, DailyLog, Mission, MissionDay, Profile, Subject, WeekReport
} from "./types";

/* ---------- Dates (all local, ISO keys "YYYY-MM-DD") ---------- */
export const pad = (n: number) => String(n).padStart(2, "0");
export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => toKey(new Date());
export const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (key: string, n: number) => {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
};
export const dayDiff = (a: string, b: string) => {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
};
export const startOfWeek = (key: string) => {
  const day = fromKey(key).getDay(); // 0 = Sunday
  return addDays(key, -((day + 6) % 7)); // Monday = first day
};
export const shortDate = (key: string) => fromKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const longDate = (key: string) => fromKey(key).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
export const rangeLabel = (start: string, end: string) => `${shortDate(start)} – ${shortDate(end)}`;

/* ---------- Defaults ---------- */
export const SUBJECT_COLORS: Record<Subject, string> = {
  Physics: "#8c72ff",
  Chemistry: "#55d6b1",
  Mathematics: "#f0bd70"
};

export const emptyLog = (date: string): DailyLog => ({
  date,
  total: 0,
  subjects: { Physics: 0, Chemistry: 0, Mathematics: 0 },
  completed: false,
  pomodoros: 0
});

export const defaultProfile = (): Profile => ({
  target: 100,
  reward: "30 minutes of guilt-free gaming or entertainment",
  consequence: "No entertainment apps until tomorrow's first 10 questions",
  xp: 0,
  coins: 0,
  badges: [],
  missions: {},
  challenge: null,
  pomodoro: { focus: 25, break: 5 },
  joinedDate: todayKey(),
  examName: "JEE Main 2027",
  examDate: "2027-01-24",
  displayName: "",
  notifRead: []
});

export function normalizeProfile(raw: Partial<Profile> | undefined | null): Profile {
  const base = defaultProfile();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    target: Math.max(1, Number(raw.target) || base.target),
    xp: Math.max(0, Number(raw.xp) || 0),
    coins: Math.max(0, Number(raw.coins) || 0),
    badges: Array.isArray(raw.badges) ? raw.badges.filter((b): b is string => typeof b === "string") : [],
    missions: raw.missions && typeof raw.missions === "object" ? raw.missions : {},
    challenge: raw.challenge ?? null,
    pomodoro: {
      focus: Math.max(1, Number(raw.pomodoro?.focus) || base.pomodoro.focus),
      break: Math.max(1, Number(raw.pomodoro?.break) || base.pomodoro.break)
    },
    joinedDate: raw.joinedDate || base.joinedDate,
    examName: typeof raw.examName === "string" && raw.examName.trim() ? raw.examName.trim().slice(0, 40) : base.examName,
    examDate: typeof raw.examDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.examDate) ? raw.examDate : base.examDate,
    displayName: typeof raw.displayName === "string" ? raw.displayName.trim().replace(/\s+/g, " ").slice(0, 30) : base.displayName,
    notifRead: Array.isArray(raw.notifRead) ? raw.notifRead.filter((n): n is string => typeof n === "string").slice(-100) : []
  };
}

/* ---------- Streak ---------- */
export function calcStreak(history: DailyLog[], today: string = todayKey()): number {
  const done = new Set(history.filter(h => h.completed).map(h => h.date));
  let n = 0;
  let cur = today;
  if (!done.has(today)) cur = addDays(today, -1);
  while (done.has(cur)) {
    n++;
    cur = addDays(cur, -1);
  }
  return n;
}

/* ---------- Levels ---------- */
const LEVEL_TITLES = ["Beginner", "Starter", "Builder", "Consistent", "Focused", "Achiever", "Scholar", "Master", "Legend"];

/** Total XP needed to reach a level (level 1 = 0 XP, level 2 = 100 XP, level 3 = 300 XP, ...). */
export function xpForLevel(level: number): number {
  const n = Math.max(1, level) - 1;
  return 100 * n * (n + 1) / 2;
}

export function levelInfo(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const current = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return {
    level,
    title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    current,
    next,
    toNext: next - xp,
    progress: Math.max(0, Math.min(100, Math.round(((xp - current) / (next - current)) * 100)))
  };
}

/** Add XP/coins and report whether the level went up. */
export function gainRewards(base: Profile, xp: number, coins: number) {
  const before = levelInfo(base.xp);
  const next: Profile = { ...base, xp: base.xp + xp, coins: base.coins + coins };
  const after = levelInfo(next.xp);
  return { next, leveledUp: after.level > before.level, level: after.level };
}

/* ---------- Daily missions (deterministic per date, stored on the profile) ---------- */
export const MISSIONS_PER_DAY = 4;

const MISSION_POOL: Omit<Mission, "id" | "claimed">[] = [
  { title: "Solve 5 Physics questions", type: "subject", subject: "Physics", target: 5, xp: 20, coins: 10 },
  { title: "Solve 10 Chemistry questions", type: "subject", subject: "Chemistry", target: 10, xp: 30, coins: 15 },
  { title: "Solve 10 Mathematics questions", type: "subject", subject: "Mathematics", target: 10, xp: 30, coins: 15 },
  { title: "Solve 10 Physics questions", type: "subject", subject: "Physics", target: 10, xp: 30, coins: 15 },
  { title: "Solve 25 questions in total", type: "total", target: 25, xp: 30, coins: 15 },
  { title: "Solve 40 questions in total", type: "total", target: 40, xp: 50, coins: 25 },
  { title: "Finish 1 Pomodoro focus session", type: "pomodoro", target: 1, xp: 40, coins: 20 },
  { title: "Finish 2 Pomodoro focus sessions", type: "pomodoro", target: 2, xp: 60, coins: 30 },
  { title: "Solve 15 Mathematics questions", type: "subject", subject: "Mathematics", target: 15, xp: 40, coins: 20 },
  { title: "Solve 15 Physics questions", type: "subject", subject: "Physics", target: 15, xp: 40, coins: 20 },
  { title: "Solve 15 Chemistry questions", type: "subject", subject: "Chemistry", target: 15, xp: 40, coins: 20 },
  { title: "Solve 60 questions in total", type: "total", target: 60, xp: 70, coins: 35 },
  { title: "Solve 5 Chemistry questions", type: "subject", subject: "Chemistry", target: 5, xp: 20, coins: 10 },
  { title: "Solve 5 Mathematics questions", type: "subject", subject: "Mathematics", target: 5, xp: 20, coins: 10 },
  { title: "Solve 20 Physics questions", type: "subject", subject: "Physics", target: 20, xp: 50, coins: 25 },
  { title: "Solve 20 Chemistry questions", type: "subject", subject: "Chemistry", target: 20, xp: 50, coins: 25 },
  { title: "Solve 20 Mathematics questions", type: "subject", subject: "Mathematics", target: 20, xp: 50, coins: 25 },
  { title: "Solve 50 questions in total", type: "total", target: 50, xp: 60, coins: 30 },
  { title: "Solve 80 questions in total", type: "total", target: 80, xp: 90, coins: 45 },
  { title: "Solve 100 questions in total", type: "total", target: 100, xp: 110, coins: 55 },
  { title: "Finish 3 Pomodoro focus sessions", type: "pomodoro", target: 3, xp: 80, coins: 40 },
  { title: "Finish 4 Pomodoro focus sessions", type: "pomodoro", target: 4, xp: 100, coins: 50 },
  { title: "Solve 25 Physics questions", type: "subject", subject: "Physics", target: 25, xp: 60, coins: 30 },
  { title: "Solve 25 Chemistry questions", type: "subject", subject: "Chemistry", target: 25, xp: 60, coins: 30 },
  { title: "Solve 25 Mathematics questions", type: "subject", subject: "Mathematics", target: 25, xp: 60, coins: 30 },
  { title: "Solve 30 Physics questions", type: "subject", subject: "Physics", target: 30, xp: 75, coins: 35 },
  { title: "Solve 30 Chemistry questions", type: "subject", subject: "Chemistry", target: 30, xp: 75, coins: 35 },
  { title: "Solve 30 Mathematics questions", type: "subject", subject: "Mathematics", target: 30, xp: 75, coins: 35 },
  { title: "Finish 5 Pomodoro focus sessions", type: "pomodoro", target: 5, xp: 120, coins: 60 }
];

export function missionsForDate(date: string): Mission[] {
  const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
  const start = (((dayNum * 5) % MISSION_POOL.length) + MISSION_POOL.length) % MISSION_POOL.length;
  return Array.from({ length: MISSIONS_PER_DAY }, (_, offset) => {
    const index = (start + offset) % MISSION_POOL.length;
    return { ...MISSION_POOL[index], id: `${date}-${index}`, claimed: false };
  });
}

export function missionProgress(mission: Mission, log: DailyLog): number {
  if (mission.type === "subject") return mission.subject ? log.subjects[mission.subject] ?? 0 : 0;
  if (mission.type === "pomodoro") return log.pomodoros ?? 0;
  return log.total;
}

export function missionDayFor(date: string, profile: Profile): MissionDay {
  const stored = profile.missions[date];
  const fresh = missionsForDate(date);
  if (!stored || !Array.isArray(stored.missions) || stored.missions.length === 0) return { date, missions: fresh };
  const prefix = `${date}-`;
  let changed = stored.missions.length !== MISSIONS_PER_DAY;
  // Stored missions with a removed subject (for example "Other") take the current mission from the same list slot.
  const kept = stored.missions.map(m => {
    if (m && (m.type !== "subject" || (m.subject && SUBJECTS.includes(m.subject)))) return m;
    changed = true;
    const idx = m && typeof m.id === "string" && m.id.startsWith(prefix) ? Number(m.id.slice(prefix.length)) : NaN;
    if (Number.isInteger(idx) && MISSION_POOL[idx]) {
      return { ...MISSION_POOL[idx], id: `${date}-${idx}`, claimed: false };
    }
    return null;
  }).filter((m): m is Mission => m !== null);
  if (!changed) return stored;
  const used = new Set(kept.map(m => m.id));
  const fill = fresh.filter(m => !used.has(m.id));
  return { date, missions: [...kept, ...fill].slice(0, MISSIONS_PER_DAY) };
}

/* ---------- Badges ---------- */
export const BADGES: BadgeDef[] = [
  { id: "first-target", name: "First Target Hit", description: "Reach your daily target for the first time." },
  { id: "streak-3", name: "3-Day Streak", description: "Hit your daily target 3 days in a row." },
  { id: "streak-7", name: "7-Day Streak", description: "Hit your daily target 7 days in a row." },
  { id: "streak-30", name: "30-Day Streak", description: "Hit your daily target 30 days in a row." },
  { id: "total-1000", name: "1000 Questions", description: "Solve 1000 questions in total." },
  { id: "perfect-week", name: "Perfect Week", description: "Hit your target every day of a Monday–Sunday week." }
];

function hasPerfectWeek(history: DailyLog[], today: string): boolean {
  const done = new Set(history.filter(h => h.completed).map(h => h.date));
  const thisWeekStart = startOfWeek(today);
  const weeks = new Set<string>();
  done.forEach(d => weeks.add(startOfWeek(d)));
  for (const w of weeks) {
    if (w > thisWeekStart) continue;
    let all = true;
    for (let i = 0; i < 7; i++) {
      if (!done.has(addDays(w, i))) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return false;
}

export function earnedBadges(history: DailyLog[], streak: number, today: string = todayKey()): BadgeId[] {
  const earned: BadgeId[] = [];
  if (history.some(h => h.completed)) earned.push("first-target");
  if (streak >= 3) earned.push("streak-3");
  if (streak >= 7) earned.push("streak-7");
  if (streak >= 30) earned.push("streak-30");
  if (history.reduce((sum, h) => sum + h.total, 0) >= 1000) earned.push("total-1000");
  if (hasPerfectWeek(history, today)) earned.push("perfect-week");
  return earned;
}

/* ---------- Challenge presets ---------- */
export const CHALLENGE_PRESETS: ChallengePresetDef[] = [
  { id: "sprint-3", title: "3-Day Sprint", days: 3, description: "Three focused days to build momentum." },
  { id: "week-7", title: "7-Day Challenge", days: 7, description: "One full week of hitting your daily target." },
  { id: "kickstart-14", title: "14-Day Kickstart", days: 14, description: "Two weeks to lock in the habit." },
  { id: "mastery-30", title: "30-Day Mastery", days: 30, description: "A month of daily consistency." }
];

export function challengeProgress(challenge: Challenge, history: DailyLog[], today: string = todayKey()) {
  const done = new Set(history.filter(h => h.completed).map(h => h.date));
  let hit = 0;
  for (let i = 0; i < challenge.days; i++) {
    if (done.has(addDays(challenge.startDate, i))) hit++;
  }
  const rawElapsed = dayDiff(challenge.startDate, today) + 1;
  const elapsed = Math.max(0, Math.min(challenge.days, rawElapsed));
  const windowOver = rawElapsed > challenge.days;
  const complete = hit >= challenge.days;
  return {
    end: addDays(challenge.startDate, challenge.days - 1),
    hit,
    elapsed,
    remaining: Math.max(0, challenge.days - hit),
    percent: Math.round((hit / Math.max(1, challenge.days)) * 100),
    complete,
    failed: windowOver && !complete,
    dayNumber: Math.max(1, elapsed)
  };
}

/* ---------- Missed days ---------- */
export function getMissedDays(history: DailyLog[], joinedDate: string, today: string = todayKey()): string[] {
  const done = new Set(history.filter(h => h.completed).map(h => h.date));
  let cur = joinedDate || today;
  if (cur >= today) return [];
  const out: string[] = [];
  let guard = 0;
  while (cur < today && guard < 3660) {
    if (!done.has(cur)) out.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

/* ---------- Stats and weekly reports ---------- */
export function recentAverage(history: DailyLog[], today: string = todayKey(), days = 7): number | null {
  const byDate = new Map(history.map(h => [h.date, h]));
  let sum = 0;
  let count = 0;
  for (let i = 1; i <= days; i++) {
    const log = byDate.get(addDays(today, -i));
    if (log) {
      sum += log.total;
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

export function buildWeekReport(history: DailyLog[], start: string): WeekReport {
  const byDate = new Map(history.map(h => [h.date, h]));
  const subjects: Record<Subject, number> = { Physics: 0, Chemistry: 0, Mathematics: 0 };
  let total = 0;
  let daysHit = 0;
  let daysLogged = 0;
  let bestDay: DailyLog | null = null;
  for (let i = 0; i < 7; i++) {
    const log = byDate.get(addDays(start, i));
    if (!log) continue;
    daysLogged++;
    total += log.total;
    if (log.completed) daysHit++;
    for (const s of SUBJECTS) subjects[s] += log.subjects?.[s] ?? 0;
    if (!bestDay || log.total > bestDay.total) bestDay = log;
  }
  let prevTotal = 0;
  const prevStart = addDays(start, -7);
  for (let i = 0; i < 7; i++) prevTotal += byDate.get(addDays(prevStart, i))?.total ?? 0;
  const trend = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  return { start, end: addDays(start, 6), total, subjects, daysHit, daysLogged, bestDay, prevTotal, trend };
}

export function recentWeekStarts(count: number, today: string = todayKey()): string[] {
  const current = startOfWeek(today);
  return Array.from({ length: count }, (_, i) => addDays(current, -7 * i));
}

/* ---------- Motivational quotes ---------- */
export type Quote = { text: string; author: string };

export const QUOTES: Quote[] = [
  { text: "It always seems impossible until it is done.", author: "Nelson Mandela" },
  { text: "The future belongs to those who prepare for it today.", author: "Malcolm X" },
  { text: "Genius is one percent inspiration and ninety-nine percent perspiration.", author: "Thomas Edison" },
  { text: "Nothing in life is to be feared, it is only to be understood.", author: "Marie Curie" },
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "Well done is better than well said.", author: "Benjamin Franklin" },
  { text: "You do not rise to the level of your goals. You fall to the level of your systems.", author: "James Clear" },
  { text: "Do not watch the clock. Do what it does. Keep going.", author: "Sam Levenson" },
  { text: "Small daily improvements are the key to staggering long-term results.", author: "Robin Sharma" },
  { text: "I never dreamed about success. I worked for it.", author: "Estee Lauder" },
  { text: "Quality is not an act. It is a habit.", author: "Aristotle" },
  { text: "The only way to learn mathematics is to do mathematics.", author: "Paul Halmos" },
  { text: "Somewhere, something incredible is waiting to be known.", author: "Carl Sagan" },
  { text: "There are no shortcuts to any place worth going.", author: "Beverly Sills" },
  { text: "Energy and persistence conquer all things.", author: "Benjamin Franklin" },
  { text: "A year from now you may wish you had started today.", author: "Karen Lamb" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },
  { text: "The expert in anything was once a beginner.", author: "Helen Hayes" }
];

export function quoteForDate(date: string): Quote {
  const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
  return QUOTES[((dayNum % QUOTES.length) + QUOTES.length) % QUOTES.length];
}

/* ---------- Exam countdown ---------- */
export function examTimer(examDate: string, now: number = Date.now()) {
  const empty = { days: 0, hours: 0, minutes: 0, seconds: 0, passed: false, isToday: false };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return empty;
  const today = toKey(new Date(now));
  if (examDate === today) return { ...empty, isToday: true };
  const start = new Date(`${examDate}T00:00:00`).getTime();
  if (Number.isNaN(start)) return empty;
  const diff = start - now;
  const abs = Math.abs(diff);
  return {
    days: Math.floor(abs / 86400000),
    hours: Math.floor(abs / 3600000) % 24,
    minutes: Math.floor(abs / 60000) % 60,
    seconds: Math.floor(abs / 1000) % 60,
    passed: diff < 0,
    isToday: false
  };
}

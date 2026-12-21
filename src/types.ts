export type Subject = "Physics" | "Chemistry" | "Mathematics";
export const SUBJECTS: Subject[] = ["Physics", "Chemistry", "Mathematics"];

export type DailyLog = {
  date: string;
  total: number;
  subjects: Record<Subject, number>;
  completed: boolean;
  pomodoros: number;
  updatedAt?: unknown;
};

export type MissionType = "subject" | "total" | "pomodoro";

export type Mission = {
  id: string;
  title: string;
  type: MissionType;
  subject?: Subject;
  target: number;
  xp: number;
  coins: number;
  claimed: boolean;
};

export type MissionDay = {
  date: string;
  missions: Mission[];
};

export type Challenge = {
  id: string;
  title: string;
  days: number;
  startDate: string;
};

export type PomodoroSettings = {
  focus: number;
  break: number;
};

export type Profile = {
  target: number;
  reward: string;
  consequence: string;
  xp: number;
  coins: number;
  badges: string[];
  missions: Record<string, MissionDay>;
  challenge: Challenge | null;
  pomodoro: PomodoroSettings;
  joinedDate: string;
  examName: string;
  examDate: string;
  displayName: string;
  notifRead: string[];
};

export type BadgeId = "first-target" | "streak-3" | "streak-7" | "streak-30" | "total-1000" | "perfect-week";

export type BadgeDef = { id: BadgeId; name: string; description: string };

export type ChallengePresetDef = { id: string; title: string; days: number; description: string };

export type WeekReport = {
  start: string;
  end: string;
  total: number;
  subjects: Record<Subject, number>;
  daysHit: number;
  daysLogged: number;
  bestDay: DailyLog | null;
  prevTotal: number;
  trend: number | null;
};

import { useEffect, useMemo, useState } from "react";
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInWithPopup, signOut, User
} from "firebase/auth";
import {
  collection, doc, onSnapshot, setDoc, getDoc, serverTimestamp
} from "firebase/firestore";
import {
  Flame, Target, Trophy, Zap, Plus, Minus, LogOut, Mail, Lock,
  CheckCircle2, Circle, CalendarDays, BarChart3, Settings, ShieldCheck,
  BookOpen, Sparkles, Trash2
} from "lucide-react";
import { auth, db, firebaseConfigured, googleProvider } from "./firebase";

type Subject = "Physics" | "Chemistry" | "Mathematics" | "Other";
type DailyLog = {
  date: string; total: number; subjects: Record<Subject, number>;
  completed: boolean; updatedAt?: unknown;
};
type Profile = { target: number; reward: string; consequence: string; xp: number; coins: number };

const SUBJECTS: Subject[] = ["Physics", "Chemistry", "Mathematics", "Other"];
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const emptyLog = (date: string): DailyLog => ({
  date, total: 0, subjects: { Physics: 0, Chemistry: 0, Mathematics: 0, Other: 0 }, completed: false
});
const defaultProfile: Profile = {
  target: 100, reward: "30 minutes of guilt-free gaming or entertainment",
  consequence: "No entertainment apps until tomorrow's first 10 questions", xp: 0, coins: 0
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [authError, setAuthError] = useState("");
  const [log, setLog] = useState<DailyLog>(emptyLog(todayKey()));
  const [history, setHistory] = useState<DailyLog[]>([]);
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [activeSubject, setActiveSubject] = useState<Subject>("Physics");
  const [amount, setAmount] = useState(5);
  const [tab, setTab] = useState<"today"|"history"|"settings">("today");
  const [rewardClaimed, setRewardClaimed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!auth) { setAuthReady(true); return; }
    return onAuthStateChanged(auth, u => { setUser(u); setAuthReady(true); });
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    const profileRef = doc(db, "users", user.uid);
    const unsubProfile = onSnapshot(profileRef, snap => {
      if (snap.exists()) setProfile({ ...defaultProfile, ...snap.data() } as Profile);
      else void setDoc(profileRef, { ...defaultProfile, createdAt: serverTimestamp() });
    });
    const logsRef = collection(db, "users", user.uid, "days");
    const unsubLogs = onSnapshot(logsRef, snap => {
      const rows = snap.docs.map(d => d.data() as DailyLog).sort((a,b) => b.date.localeCompare(a.date));
      setHistory(rows);
      const today = rows.find(r => r.date === todayKey());
      setLog(today || emptyLog(todayKey()));
    });
    return () => { unsubProfile(); unsubLogs(); };
  }, [user]);

  const progress = Math.min(100, Math.round((log.total / Math.max(1, profile.target)) * 100));
  const remaining = Math.max(0, profile.target - log.total);
  const streak = useMemo(() => {
    const done = new Set(history.filter(h => h.completed).map(h => h.date));
    let n = 0; const d = new Date();
    if (!done.has(todayKey())) d.setDate(d.getDate()-1);
    while (done.has(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`)) {
      n++; d.setDate(d.getDate()-1);
    }
    return n;
  }, [history]);

  async function persist(next: DailyLog, nextProfile?: Profile) {
    if (!user || !db) return;
    setSaving(true);
    try {
      await setDoc(doc(db, "users", user.uid, "days", next.date), { ...next, updatedAt: serverTimestamp() });
      if (nextProfile) await setDoc(doc(db, "users", user.uid), nextProfile, { merge: true });
    } catch (e) { setToast("Could not save. Check your connection and Firebase rules."); }
    finally { setSaving(false); }
  }

  async function changeCount(delta: number) {
    const value = Math.max(0, log.subjects[activeSubject] + delta);
    const subjects = { ...log.subjects, [activeSubject]: value };
    const total = SUBJECTS.reduce((sum, s) => sum + subjects[s], 0);
    const completed = total >= profile.target;
    const next = { ...log, subjects, total, completed };
    let nextProfile: Profile | undefined;
    if (completed && !log.completed) {
      nextProfile = { ...profile, xp: profile.xp + 100, coins: profile.coins + 50 };
      setToast("Target completed! +100 XP and +50 coins. Claim your reward.");
    } else if (delta > 0) setToast("Progress saved.");
    setLog(next);
    if (nextProfile) setProfile(nextProfile);
    await persist(next, nextProfile);
  }

  async function saveProfile() {
    if (!user || !db) return;
    await setDoc(doc(db, "users", user.uid), profile, { merge: true });
    setToast("Challenge settings saved.");
  }

  async function authenticate() {
    if (!auth) return;
    setAuthError("");
    try {
      if (isSignup) await createUserWithEmailAndPassword(auth, email, password);
      else await signInWithEmailAndPassword(auth, email, password);
    } catch (e: any) { setAuthError(e.message || "Authentication failed."); }
  }

  async function googleLogin() {
    if (!auth) return;
    try { await signInWithPopup(auth, googleProvider); }
    catch (e: any) { setAuthError(e.message || "Google sign-in failed."); }
  }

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
      <p className="tiny">Then run <code>npm install</code> and <code>npm run dev</code>.</p>
    </div>
  </main>;

  if (!user) return <main className="auth-screen">
    <div className="auth-card">
      <div className="brand-mark"><Target /></div>
      <p className="eyebrow">YOUR DAILY SYSTEM</p>
      <h1>100 Questions<span>.</span></h1>
      <p className="muted">Small daily wins. Serious long-term progress.</p>
      <label>Email address</label>
      <div className="field"><Mail size={17}/><input value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" type="email"/></div>
      <label>Password</label>
      <div className="field"><Lock size={17}/><input value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters" type="password"/></div>
      {authError && <p className="error">{authError}</p>}
      <button className="primary full" onClick={authenticate}>{isSignup ? "Create account" : "Sign in"}</button>
      <button className="google full" onClick={googleLogin}>Continue with Google</button>
      <p className="switch-auth">{isSignup ? "Already registered?" : "New here?"} <button onClick={()=>setIsSignup(!isSignup)}>{isSignup ? "Sign in" : "Create an account"}</button></p>
    </div>
  </main>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Target size={20}/></div><div><b>100 QUESTIONS</b><small>DAILY CHALLENGE</small></div></div>
      <nav>
        <button className={tab==="today"?"nav active":"nav"} onClick={()=>setTab("today")}><Target size={18}/> Today</button>
        <button className={tab==="history"?"nav active":"nav"} onClick={()=>setTab("history")}><BarChart3 size={18}/> Progress history</button>
        <button className={tab==="settings"?"nav active":"nav"} onClick={()=>setTab("settings")}><Settings size={18}/> Challenge settings</button>
      </nav>
      <div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{user.email?.[0]?.toUpperCase() || "U"}</div><div className="user-meta"><b>{user.email}</b><small>Cloud sync enabled</small></div></div><button className="logout" onClick={()=>auth && signOut(auth)}><LogOut size={16}/> Sign out</button></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><p className="eyebrow">{new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"})}</p><h2>{tab==="today"?"Today's challenge":tab==="history"?"Your progress":"Challenge settings"}</h2></div><div className="top-actions"><span className="sync"><span/> Synced</span><div className="avatar">{user.email?.[0]?.toUpperCase()}</div></div></header>

      {tab==="today" && <>
        <section className="hero-grid">
          <div className="panel progress-panel">
            <div className="panel-heading"><div><p className="eyebrow">DAILY TARGET</p><h3>Make today count.</h3></div><div className="target-icon"><Target/></div></div>
            <div className="progress-number"><strong>{log.total}</strong><span> / {profile.target} questions</span></div>
            <div className="progress-track"><div style={{width:`${progress}%`}}/></div>
            <div className="progress-foot"><span>{progress}% completed</span><span>{remaining===0?"Target achieved 🎉":`${remaining} to go`}</span></div>
            <div className="mini-stats"><div><Zap/><b>{profile.xp}</b><small>Total XP</small></div><div><Trophy/><b>{profile.coins}</b><small>Coins earned</small></div><div><Flame/><b>{streak}</b><small>Day streak</small></div></div>
          </div>
          <div className="panel mission-panel"><div className="mission-orb"><Trophy size={26}/></div><p className="eyebrow">TODAY'S MISSION</p><h3>{log.completed?"You did it.": "100 questions. One day."}</h3><p className="muted">{log.completed?"You reached your daily target. Take your planned reward.": "Consistency beats occasional bursts. Keep moving, one question at a time."}</p><div className="mission-status"><CheckCircle2 size={16}/>{log.completed?"Completed":"In progress"}</div></div>
        </section>

        <section className="panel tracker-panel">
          <div className="section-heading"><div><p className="eyebrow">QUESTION TRACKER</p><h3>Log your practice</h3></div><span className="live-tag">● LIVE TOTAL</span></div>
          <div className="subject-tabs">{SUBJECTS.map(s=><button key={s} className={activeSubject===s?"subject active":"subject"} onClick={()=>setActiveSubject(s)}>{s}<b>{log.subjects[s]}</b></button>)}</div>
          <div className="counter-area"><div><span className="counter-label">Adding to</span><h2>{activeSubject}</h2><p className="muted">Record questions you have actually attempted and checked.</p></div><div className="counter-controls"><button className="counter-btn" onClick={()=>changeCount(-amount)} disabled={log.subjects[activeSubject]===0}><Minus/></button><div className="amount">{amount}</div><button className="counter-btn add" onClick={()=>changeCount(amount)}><Plus/></button></div></div>
          <div className="quick-add"><span>Quick add</span>{[1,5,10,20].map(n=><button key={n} className={amount===n?"quick active":"quick"} onClick={()=>setAmount(n)}>+{n}</button>)}<span className="saving">{saving?"Saving…":"Auto-saves to cloud"}</span></div>
        </section>

        <section className="bottom-grid">
          <div className="panel reward-panel"><div className="section-heading"><div><p className="eyebrow">YOUR INCENTIVE</p><h3>Reward & accountability</h3></div><Sparkles/></div><div className="reward-row"><div className="reward-symbol"><Trophy/></div><div><b>When you hit your target</b><p>{profile.reward}</p></div><span className="pill green">+100 XP</span></div><div className="reward-row"><div className="reward-symbol warn"><ShieldCheck/></div><div><b>If you miss your target</b><p>{profile.consequence}</p></div><span className="pill amber">Accountability</span></div><p className="tiny">Consequences are reminders and habit boundaries—not food restriction, sleep loss, pain, or excessive exercise.</p></div>
          <div className="panel breakdown"><p className="eyebrow">TODAY'S BREAKDOWN</p><h3>By subject</h3>{SUBJECTS.map(s=><div className="break-row" key={s}><div><span>{s}</span><b>{log.subjects[s]}</b></div><div className="break-track"><div style={{width:`${log.total?log.subjects[s]/log.total*100:0}%`}}/></div></div>)}</div>
        </section>
      </>}

      {tab==="history" && <section className="panel history-panel"><div className="section-heading"><div><p className="eyebrow">YOUR CONSISTENCY</p><h3>Recent days</h3></div><CalendarDays/></div><div className="history-summary"><div><b>{history.length}</b><small>Days tracked</small></div><div><b>{history.reduce((n,h)=>n+h.total,0)}</b><small>Total questions</small></div><div><b>{history.filter(h=>h.completed).length}</b><small>Targets reached</small></div></div>{history.length===0?<p className="muted">Your daily history will appear here after your first entry.</p>:<div className="history-list">{history.slice(0,60).map(h=><div className="history-item" key={h.date}><div className="history-date"><b>{new Date(h.date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short"})}</b><small>{h.date}</small></div><div className="history-bar"><div style={{width:`${Math.min(100,h.total/profile.target*100)}%`}}/></div><b>{h.total}/{profile.target}</b><span className={h.completed?"status done":"status"}>{h.completed?"Completed":"Missed"}</span></div>)}</div>}</section>}

      {tab==="settings" && <section className="panel settings-panel"><p className="eyebrow">MAKE IT YOURS</p><h3>Challenge settings</h3><label>Daily question target</label><input className="setting-input" type="number" min="1" max="1000" value={profile.target} onChange={e=>setProfile({...profile,target:Math.max(1,Number(e.target.value)||1)})}/><label>Reward for completing the target</label><textarea value={profile.reward} onChange={e=>setProfile({...profile,reward:e.target.value})}/><label>Consequence if you miss the target</label><textarea value={profile.consequence} onChange={e=>setProfile({...profile,consequence:e.target.value})}/><p className="tiny">Choose consequences that are safe and constructive. The app tracks your commitment; it does not enforce punishments automatically.</p><button className="primary" onClick={saveProfile}>Save settings</button></section>}
      <footer>Built for consistency. Your data belongs to your account.</footer>
    </main>
    {toast && <button className="toast" onClick={()=>setToast("")}>{toast} <span>×</span></button>}
  </div>;
}
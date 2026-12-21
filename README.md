# 100 Questions Challenge

A dark, responsive, installable PWA for tracking a daily question-solving target, subject totals, streaks, XP, coins, levels, badges, daily missions, Pomodoro sessions, rewards, and accountability. Firebase Authentication and Cloud Firestore provide account-based, cross-device sync.

## Requirements
- Node.js 20 or newer
- A Firebase project (the app shows a setup screen until Firebase keys are present)

## 1. Create Firebase project
1. Open https://console.firebase.google.com/ and create a project.
2. Add a Web App and copy its Firebase configuration.
3. In **Authentication → Sign-in method**, enable **Email/Password**. Enable **Google** too if you want Google sign-in.
4. In **Firestore Database**, create a database.
5. Open Firestore **Rules**, paste the contents of `firestore.rules`, and publish.

The rules make each user's profile, missions, badges, challenge, and daily logs private to that signed-in account.

## 2. Configure locally
```bash
npm install
cp .env.example .env
```
Fill `.env` with the Firebase web app values. These are client configuration values, not server secrets. Never put private service-account keys or admin credentials in a frontend app.

Without keys, `npm run dev` still starts and shows the setup screen with the Firebase steps.

## 3. Run
```bash
npm run dev
```
Open the local URL printed by Vite. Create an account and test adding questions.

## 4. Build and deploy
```bash
npm run build
```
Deploy the generated `dist` folder to Render Static Site, Firebase Hosting, or another static host. For Render, use:
- Build command: `npm install && npm run build`
- Publish directory: `dist`

Add the same `VITE_FIREBASE_*` variables in your hosting provider's environment settings, then redeploy. Add your deployed domain to Firebase Authentication → Settings → Authorized domains.

## 5. Install on devices
Open the deployed HTTPS URL:
- Android: Chrome → menu → **Install app** / **Add to Home screen**
- Windows: Edge or Chrome → install icon in the address bar/menu
- macOS: Chrome → **Install 100 Questions Challenge** (or use Safari's Add to Dock where available)

Sign in with the same account on each device. Firestore syncs changes across devices.

## 6. Production checklist
- `.env` has all six `VITE_FIREBASE_*` values. Vite reads them at build time, so run `npm run build` again after any change.
- Publish `firestore.rules` in Firestore Rules.
- In Firebase Authentication → Sign-in method, enable Email/Password. Enable Google only if you use it.
- In Firebase Authentication → Settings → Authorized domains, add your deployed domain (for example, your Render URL).
- Set the same `VITE_FIREBASE_*` values in your hosting provider, then deploy the `dist` folder.
- The build splits JavaScript into separate files for React, Firebase, icons, and app code. The PWA precaches 12 files for offline use.
- Smoke test after deploy: create an account, add questions, claim a mission, reload the page and check that your data is still there.
- If you make test accounts, remove them in Firebase Authentication. Deleting a user in Authentication does not delete their Firestore data; remove `users/{uid}` too.

## Features

### Account, notifications, and navigation
- **Name greeting and account menu**: the top bar says "Welcome, <your name>". Tap the round avatar button to open the account menu. There you can add or edit your name, open Settings, or sign out. On sign-up you can enter your name too. If the name is empty, the app uses the first part of your email.
- **In-app notifications**: the bell button shows a red count of unread updates: exam countdown, missions ready to claim, daily target complete, streaks, missed days, and unlocked badges. Tap an update to open its tab; tap "Mark all read" to clear the count. Read states sync on your profile.
- **Auth safety**: plain-language messages for common sign-in errors, a "Forgot password?" link that sends a reset email, a check for email and password length before sending, and a loading screen while your profile loads.
- **Floating phone navigation bar**: on phones the bottom bar is a floating rounded bar with a glass blur, like modern social apps. The active tab has a soft highlight and a small dot.

### Today (dashboard)
- **Modern glass UI with a wallpaper background**: deep-space gradient wallpaper, soft glowing color blobs, a fine grid, and frosted-glass panels. No image file is needed, so it works offline.
- **Motivational quote card**: one quote per day from a list of 18 quotes, with a "New quote" button to see another one.
- **Exam countdown**: shows the days, hours, minutes, and seconds left until your exam. The default is JEE Main 2027 on 24 Jan 2027. You can change the exam name and date in Settings. Check the official exam date and update it there.
- **Progress ring** for the daily question target, with remaining count, level, XP bar, total XP, coins, and day streak.
- **Question tracker** for Physics, Chemistry, and Mathematics. Quick-add 1, 5, 10, or 20; subtract to undo. Each save goes to Firestore.
- **Daily missions**: 4 rotating missions per day, picked from a pool of 29 missions: subject missions from 5 to 30 questions in Physics, Chemistry, and Mathematics; total missions from 20 to 100 questions; and Pomodoro missions from 1 to 5 focus sessions. Progress comes from today's log; finished missions are claimed for bonus XP and coins. The full list is `MISSION_POOL` in `src/logic.ts`; change `MISSIONS_PER_DAY` there to show more or fewer missions per day.
- **Pomodoro timer**: focus and break modes, start / pause / resume / reset, and mode switch. It counts down from a saved end timestamp, so it stays correct across tab switches and background throttling. A finished focus session adds +20 XP and +5 coins, logs one focus session on today's log, and counts toward Pomodoro missions. A finished break only switches back to focus. Focus and break lengths are editable in settings.
- **Subject progress**: count, share of today's total, and a mini bar per subject.
- **Daily and weekly stats**: today vs. your recent average (last 7 logged days), and this week vs. last week.
- **Calendar heatmap**: month grid, colored by the day's total relative to your target. Use the arrows to change month. Tap a past day to see its subject breakdown. Future days are disabled.
- **Reward and accountability**: your editable reward and safe consequence, plus the active challenge progress.
- **Today's breakdown**: subject totals for today.

### History
- Recent days list with total, bar, and completed/missed status.
- Summary cards: days tracked, total questions, targets reached, missed days.
- **Missed-day tracking**: count of missed days since you joined, the dates, and a short recovery prompt ("one small session gets you back").
- **Subject history**: pick a subject and see a day-by-day list with bars for the last 30 days that have questions in that subject, plus its total and share of all questions.

### Reports
- **Weekly report** for the current week (Monday to Sunday): total questions, per-subject split, days the target was hit, best day, and trend vs. last week.
- **Past weeks**: the last 5 completed weeks with the same summary and trend.
- Reports are viewable in the app only. Nothing is emailed.

### Rewards
- **XP, coins, and levels**: each level needs more XP than the one before (`level 2 = 100 XP`, `level 3 = 300 XP`, `level 4 = 600 XP`, ...). The top bar and dashboard show the level. A toast announces every level-up.
- **Badges**: First Target Hit, 3-Day Streak, 7-Day Streak, 30-Day Streak, 1000 Questions, and Perfect Week (target hit every day of a Monday–Sunday week). Unlocked badges are saved on the profile and sync across devices.
- **Challenges**: selectable presets (3-Day Sprint, 7-Day Challenge, 14-Day Kickstart, 30-Day Mastery). A challenge counts the days you hit your target inside its window and shows day number, days hit, percent, and remaining days. You can switch or cancel a challenge.

### Settings
- Editable name, daily target, exam name, exam date, reward, consequence, focus length, and break length.
- Sign-out button (also in the top-bar account menu, and in the sidebar on PC).

### Cross-device layout and PWA
- **Phone**: floating bottom navigation bar with Today, History, Reports, Rewards, and Settings; single-column panels.
- **Tablet**: narrower sidebar and stacked panels.
- **PC**: fixed left sidebar plus the multi-column dashboard.
- **PWA**: `vite-plugin-pwa` manifest with the SVG icons in `public/`, auto-update service worker, and installable on desktop and mobile.
- **Firebase sync**: every new feature is stored in Firestore and updates live through `onSnapshot`.

## Data shape in Firestore

```text
users/{uid}
  target: number                  daily question target
  reward: string                  reward text
  consequence: string             consequence text
  xp: number                      total XP
  coins: number                   total coins
  badges: string[]                unlocked badge ids
  joinedDate: "YYYY-MM-DD"        first day used for missed-day tracking
  examName: string                exam shown in the countdown (default "JEE Main 2027")
  examDate: "YYYY-MM-DD"          exam date for the countdown (default "2027-01-24")
  displayName: string             name in the greeting and account menu ("" = use email name)
  notifRead: string[]             ids of notifications the user already read (last 100)
  pomodoro: { focus: number, break: number }   lengths in minutes
  challenge: null | { id, title, days, startDate: "YYYY-MM-DD" }
  missions: {
    "YYYY-MM-DD": {
      date: "YYYY-MM-DD",
      missions: [
        { id, title, type: "subject" | "total" | "pomodoro", subject?, target, xp, coins, claimed }
      ]
    }
  }
  createdAt: timestamp

users/{uid}/days/{date}           date = "YYYY-MM-DD" (local day)
  date: "YYYY-MM-DD"
  total: number
  subjects: { Physics: number, Chemistry: number, Mathematics: number }
  completed: boolean              true once the target is reached that day
  pomodoros: number               finished focus sessions that day
  updatedAt: timestamp
```

Notes on the data:
- Today's missions are created once and stored under `missions[date]`, so a refresh does not re-roll them. Progress is always computed from the day's log, so it is never stored twice.
- `completed` is sticky for the day: hitting the target once awards +100 XP and +50 coins one time. Subtracting questions afterwards does not remove XP or re-award it.
- Badges, missions, challenge, and Pomodoro data are fields on the profile document, so the existing owner-only rules in `firestore.rules` cover them. No rule change is needed for existing projects, but republish the rules if you changed them before.

## Important notes
- The app tracks your stated reward/consequence; it does not automatically enforce punishments. Notifications are in the app only (the bell button); nothing is pushed to your phone or email.
- The app records one count per subject per day; it is not a question-by-question answer journal.
- Pomodoro timing uses `Date.now()` and a saved end time rather than counting interval ticks, so throttled background tabs stay accurate. A reload during a running timer resets the timer UI, but a session only counts after it finishes.
- The calendar heatmap and reports only read logs for the signed-in account. Another device's changes appear through Firestore sync.
- Firebase web config is intended to be present in client apps. Security comes from Authentication and Firestore Rules, not hiding the web API key.

## Project files
```text
index.html                 Vite entry page (PWA manifest is injected at build time)
vite.config.ts             React plugin + vite-plugin-pwa config
tsconfig.json              TypeScript config for src
src/main.tsx               React entry
src/App.tsx                App shell, all tabs, timer, dashboard components
src/logic.ts               Date, streak, level, mission, badge, challenge, and report logic
src/types.ts               Shared TypeScript types and subject constants
src/firebase.ts            Firebase init; falls back to the setup screen without env keys
src/style.css              All styling, including tablet and phone layouts
public/icon-192.svg        PWA icon
public/icon-512.svg        PWA icon (also used as maskable)
firestore.rules            Owner-only rules for users/{uid} and users/{uid}/days/{date}
.env.example               Required VITE_FIREBASE_* variable names
```

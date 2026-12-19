# 100 Questions Challenge

A dark, responsive, installable PWA for tracking a daily question-solving target, subject totals, streaks, XP, coins, rewards, and accountability. Firebase Authentication and Cloud Firestore provide account-based cross-device sync.

## Requirements
- Node.js 20 or newer
- A Firebase project

## 1. Create Firebase project
1. Open https://console.firebase.google.com/ and create a project.
2. Add a Web App and copy its Firebase configuration.
3. In **Authentication → Sign-in method**, enable **Email/Password**. Enable **Google** too if you want Google sign-in.
4. In **Firestore Database**, create a database.
5. Open Firestore **Rules**, paste the contents of `firestore.rules`, and publish.

The rules make each user's profile and daily logs private to that signed-in account.

## 2. Configure locally
```bash
npm install
cp .env.example .env
```
Fill `.env` with the Firebase web app values. These are client configuration values, not server secrets. Never put private service-account keys or admin credentials in a frontend app.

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

## Current behaviour
- Log question counts by Physics, Chemistry, Mathematics, and Other.
- Quick-add 1, 5, 10, or 20 questions; undo by subtracting.
- Daily target progress, completion, subject breakdown, XP, coins, and streak.
- History of daily totals.
- Editable target, reward, and safe consequence.
- Installable PWA and Firebase account sync.

## Important notes
- The app tracks your stated reward/consequence; it does not automatically enforce punishments or send notifications.
- XP and coins are awarded once when the daily target is first reached. Avoid manually editing Firestore logs.
- The app currently records one count per subject per day; it is not a question-by-question answer journal.
- Firebase web config is intended to be present in client apps. Security comes from Authentication and Firestore Rules, not hiding the web API key.

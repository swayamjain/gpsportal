# Free Production Hosting & Multi-Device Sync Guide

This portal runs at **₹0/month** with no credit card required.

## Recommended Combo: GitHub Pages (Frontend) + Firebase Spark Plan (Sync & Login)
Using **GitHub Pages** for free static hosting + **Firebase Spark Plan** for Auth & Firestore gives you:
- Free HTTPS URL (`https://<your-username>.github.io/<repo-name>/`)
- Automatic rebuild & deploy on every `git push` via `.github/workflows/deploy-gh-pages.yml`
- Multi-device sync (counter PC + phone) with login protection (`firestore.rules`)
- **Zero cost, no credit card needed**

---

### Step 1: Set Up Free Firebase Spark Plan (2 Minutes)
1. Go to `console.firebase.google.com` and create a project (keep the **Spark / Free** plan).
2. Open **Authentication → Sign-in method → Email/Password**, enable it, and add your counter operator email + password under **Users**.
3. Open **Authentication → Settings → Authorized domains** and add `<your-username>.github.io` (needed so Firebase Auth works from GitHub Pages).
4. Open **Firestore Database → Create database** (Production mode, select `asia-south1` / Mumbai for fastest speed in India).
5. Publish the rules from `firestore.rules` in **Firestore → Rules**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /workspaces/{workspaceId}/{document=**} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```
6. Open **Project Settings → Your apps → Web (`</>`)**, register the app, and copy:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `appId`

> **Note:** Uploaded letterhead images are compressed client-side (`max 1240px JPEG`) so they save inside free Firestore documents without needing a paid Firebase Storage (Blaze) plan.

---

### Step 2: Deploy Free on GitHub Pages
1. Create a GitHub repository (private or public; GitHub Pages on public repos is always free) and push this folder:
   ```bash
   git init
   git add .
   git commit -m "Initial GPS dispatch portal"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. In your GitHub repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. *(Skip if you only want browser-local storage)* In your GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_WORKSPACE_ID` (e.g. `kawardha-counter`)
4. Trigger or push to `main` — GitHub Actions runs `.github/workflows/deploy-gh-pages.yml` and publishes your live site automatically.

---

## Alternative Free Hosts (Also Pre-Configured)
- **Firebase Hosting only** (10 GB free, no GitHub needed): copy `.env.example` to `.env`, run `npm run build`, then `npx firebase-tools deploy`.
- **Cloudflare Pages** (unlimited bandwidth): `npx wrangler pages deploy dist --project-name markfed-gps-portal` (`public/_headers` & `public/_redirects` included).
- **Vercel Hobby**: `npx vercel --prod` (`vercel.json` included).

## Offline / Local Backup
Without Firebase secrets configured, everything runs in browser `localStorage` at zero cost. Use **Mills & Settings → Export Backup** to save a portable `.json` copy anytime.

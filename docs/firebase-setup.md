# Firebase Setup & Spark-Tier Operations Guide

## Provisioned Resources

| Setting | Value |
| --- | --- |
| Firebase Project ID | `emerald-sphere-cg33w` |
| Cloud Firestore Database ID | `ai-studio-amuecsfloveshari-f9b897be-3d74-4dc5-be6c-0b65baa37e28` |
| Requested Region | `africa-south1` (Johannesburg, South Africa) |
| Plan Target | Firebase Spark (Free Tier) — no Cloud Functions, no paid SMS auth |
| Display Timezone | `Africa/Addis_Ababa` |
| Web SDK Config File | `firebase-applet-config.json` (contains public client identifiers only; security is enforced by `firestore.rules`) |

## Authentication Providers

1. **Google Sign-In (Enabled):** Works immediately via `signInWithPopup`. Ensure the deployed production domain is added under **Firebase Console → Authentication → Settings → Authorized domains**.
2. **Email & Password (Optional):** Supported in the UI (`Use email & password` + `Forgot password?`). To activate it, enable **Email/Password** in **Firebase Console → Authentication → Sign-in method** and ensure newly created email accounts verify their email address before accessing data.

## Security Rules & Indexes

- Authoritative rules live in `firestore.rules` (audited with `@firebase/eslint-plugin-security-rules` and deployed via Firebase rules deployment).
- Composite indexes live in `firestore.indexes.json`. To push indexes from a machine logged into Firebase CLI:
  ```bash
  firebase deploy --only firestore:indexes --project emerald-sphere-cg33w
  ```
- **Important:** Before entering real student names or private phone numbers, department leaders should review `firestore.rules` and run the local Firestore Emulator security acceptance suite (`firestore.rules.test.ts`) on a workstation with Java 17+ and Firebase CLI installed.

## Deploying Frontend to Firebase Hosting

`firebase.json` is configured to serve `dist/` with SPA rewrites and security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).

```bash
npm ci
npm run build
firebase login
firebase deploy --only hosting --project emerald-sphere-cg33w
```

For automated deployments from GitHub Actions (`.github/workflows/firebase-hosting.yml`), configure the repository secret `FIREBASE_SERVICE_ACCOUNT_EMERALD_SPHERE` and set repository variable `ENABLE_FIREBASE_DEPLOY=true`.

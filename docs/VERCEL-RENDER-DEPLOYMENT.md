# Vercel + Render pilot deployment

This guide deploys the static Vite frontend to Vercel and the Node API plus PostgreSQL to Render. It is configured for a **temporary synthetic-data pilot only**.

## Before deploying

- Do not enter real member records. Removing phone numbers is not anonymization: names, family assignments, and participation records can still identify people.
- Render's free web service sleeps after 15 minutes without traffic and takes about a minute to wake. Its free PostgreSQL has 1 GB storage, no backups, and expires 30 days after creation. Treat the database as disposable and export any synthetic test data you want to keep before it expires. [Render free-tier limits](https://render.com/docs/free)
- Render has regions in the US, Frankfurt, and Singapore, but none in Ethiopia. This setup is not approved for real Ethiopian member data. Article 22 of Ethiopia's Personal Data Protection Proclamation requires locally collected personal data to be stored on a server or data center in Ethiopia, and imposes additional limits on cross-border transfers of sensitive data. Get qualified Ethiopian legal guidance before any real-data use. [Render regions](https://render.com/docs/regions), [Proclamation No. 1321/2024](https://pdp.eca.et/files/pdfs/pdp-proclamation/pdp_personal_data_protection_proclamation_No_1321_2024.pdf)
- Vercel's free Hobby plan is restricted to personal or non-commercial use. Confirm the project's eligibility under Vercel's current terms before using it for the team's service. [Vercel Hobby terms](https://vercel.com/legal/terms)

## Deploy the frontend to Vercel

1. Sign in to Vercel and import `BesletApp/amuecsf-love-sharing-department` from GitHub. At the GitHub authorization prompt, grant access only to this repository if that option is available.
2. Select the `master` production branch.
3. Use the repository root, Vite framework, build command `npm run build`, and output directory `dist`. These are also set in `vercel.json`.
4. Add `VITE_APP_MODE=shared` as a Vercel production environment variable, then deploy. Copy the resulting production origin, such as `https://your-project.vercel.app`, without a trailing slash.

The frontend uses same-origin `/api/...` requests. `vercel.json` forwards those requests to the Render service so the browser keeps using the Vercel origin and the app's secure session cookie remains same-origin. If the Render service URL changes, update the rewrite destination in `vercel.json` and redeploy Vercel.

## Deploy the API and database to Render

1. In Render, create a new Blueprint from the same GitHub repository and select the `master` branch. The root `render.yaml` defines one free Node web service and one free PostgreSQL database in Frankfurt. Keep both in the same region so the database can stay on Render's private network.
2. During Blueprint setup, set the prompted `PUBLIC_ORIGIN` value to the Vercel production origin copied above. Render creates a random `ADMIN_BOOTSTRAP_TOKEN` and injects the private database connection string; neither secret is stored in Git.
3. Confirm the Render web service name is `amuecsf-love-sharing-api-besletapp`. The matching Vercel rewrite expects `https://amuecsf-love-sharing-api-besletapp.onrender.com`. If Render assigns or requires a different name, update `vercel.json` to match and redeploy Vercel.
4. Wait for Render's `/api/health` health check to pass, then visit the Vercel production URL. Confirm the sign-in page loads and the app reports that first-leader setup is available.
5. Use **First leader** with the generated `ADMIN_BOOTSTRAP_TOKEN` from Render's private environment settings. Do not paste that token into chat, GitHub, or this document.
6. After the first leader account is created, remove `ADMIN_BOOTSTRAP_TOKEN` from the Render service settings and save/redeploy. The app refuses bootstrap after an active leader exists.
7. Create clearly fictional member accounts and check both leader and member access through the Vercel URL.

## Ongoing limits

- Vercel serves static assets globally. The API and database run in Frankfurt, so API response time includes a round trip from Vercel to Render.
- The Render free API can be slow on the first visit after inactivity. It may restart, and its local filesystem is temporary; keep persistent records only in PostgreSQL.
- The free Render database has no backup or restore service and is deleted after its 30-day expiry/grace period if not upgraded. This is not a suitable database for ongoing member records.
- Keep paid plans disabled for this pilot unless the department explicitly approves a budget. This deployment guide only configures free plans.

For an ongoing service, migrate to an Ethiopia-hosted backend and database with an approved backup and restore plan before loading any real member information.

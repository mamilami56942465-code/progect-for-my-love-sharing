# Hosting options for a Love Sharing pilot

**Checked:** 29 November 2026
**Purpose:** Compare free or credit-backed ways to run the existing Node.js + PostgreSQL app online. Terms change; reconfirm limits before creating resources.

## What this application needs

- A long-running Node.js service (the current code is one server, not a Vercel-style collection of serverless functions).
- PostgreSQL for shared records; local files are not a database.
- HTTPS and private environment variables.
- For real member information collected in Ethiopia, confirm that the app, database, logs and backups meet the Ethiopia-local storage requirement in Article 22 of Proclamation No. 1321/2024. Obtain local legal advice before production use.

## Best current paths

### AletCloud — Ethiopia-hosted alternative; free synthetic-data staging

- Lists one free Solo app and one free Solo database per account, without expiry. The app has 250m CPU, 256 MiB memory, one replica and no persistent disk. PostgreSQL Solo has 1 GiB storage, 10 connections and **no backups**.
- AletCloud says its managed databases run in an Addis Ababa data centre; its app-hosting page says app builds, certificates and routing run in Addis Ababa.
- Paid database Pro is listed at 150 ETB/month, includes backups (7 days by default; choose up to 30 days). App Pro is 360 ETB/month. A free app plus Pro database may be a lower-cost paid pilot if its limits and support are acceptable; Pro app plus Pro database is listed at 510 ETB/month before VAT.
- Best for: immediate online testing with fictional data; possibly a controlled member pilot only after legal, security, backup-restore and provider checks.
- Limits: free DB has no backups; free app is small and single replica. Confirm database/app region, log retention, support, contract and restoration procedure directly.

Sources: [AletCloud pricing](https://aletcloud.com/pricing), [managed PostgreSQL in Ethiopia](https://aletcloud.com/managed-postgresql-ethiopia), [app hosting](https://aletcloud.com/products/app-hosting), [managed database documentation](https://aletcloud.com/docs/managed-databases).

### 2. EthioDeploy — strongest extra free trial to investigate

- Its current Free plan advertises one Node.js app, 256 MB memory, app sleep after 30 minutes idle, and a 512 MB managed PostgreSQL database that does not expire, with daily snapshots. No card is required.
- Pro is listed at 1,399 ETB/month for always-on service and a 5 GB database.
- Best for: a zero-cost functional demo and member feedback using fake names, fake email addresses and synthetic records.
- Important verification: the service is founded in Ethiopia and accepts local payment, but the pages reviewed do not establish that the app/database are physically hosted in Ethiopia. Do not put real member information there until the provider confirms the actual locations of compute, database, logs and backups in writing and local counsel approves. The service states it has no guaranteed uptime SLA.

Sources: [free backend plan](https://ethiodeploy.com/free-backend-hosting), [hosting in Ethiopia and prices](https://ethiodeploy.com/ethiopia-hosting), [terms](https://ethiodeploy.com/terms), [privacy policy](https://ethiodeploy.com/privacy).

### 3. Northflank Sandbox — generous always-on technical trial, region must be checked

- Advertises two services, two jobs, one database, and up to $20/month of resources; workloads do not sleep. A valid payment method is required. It bills resource use by the second after included resources.
- Best for: a short, realistic technical trial if the app and database remain within the included allowance.
- Limits: no Ethiopia region was found in the reviewed material; don’t use it for real Ethiopian member data unless the hosting location is confirmed and approved. Verify storage/backups and overage protections before deployment.

Source: [Northflank pricing and Sandbox details](https://northflank.com/pricing).

## Other demo and credit options

| Provider | Free offer found | Main limitation for this app |
|---|---|---|
| **Railway** | 30-day trial with $5 credit, then $1/month free credit; up to 3 services, one-click Postgres, sleep after 5–10 minutes idle. | The credit may not cover an always-running app and database; foreign region, no Ethiopia location found. Good only for a brief synthetic-data demo. |
| **Render** | Free Docker/web service; 750 monthly service hours. | Web app sleeps after 15 idle minutes; free Postgres expires after 30 days and has no backups. Good for a disposable demo, not a durable team service. |
| **Koyeb** | One free web service and one free PostgreSQL service. | Free database compute is limited to 5 active hours/month; the available regions listed are Frankfurt, Washington, Singapore and others, not Ethiopia. Poor fit for ongoing member access. |
| **Google Cloud Run** | Monthly request/CPU/RAM free allowances can run a small container. | Database is separate and generally adds cost; available regions include Johannesburg and Doha, but not Ethiopia. Better for a disposable technical demo than personal-data use. |
| **AWS Free plan** | New customers may receive up to $200 in credits over up to six months; account/free-plan expiry applies. | Trial, not ongoing free hosting; region choices include Cape Town, not Ethiopia. Usage must be carefully budgeted, and the app/database need more setup. |
| **Oracle Cloud Always Free** | Always-free VM compute can run Docker and PostgreSQL together. | You operate the server, updates, firewall, backups and restore. Region is the account home region, not Ethiopia; capacity may be unavailable. |
| **Vercel + Supabase** | Free frontend/functions and Supabase Postgres (500 MB). | Requires adapting the current single Node server for serverless deployment. Supabase Free can pause after seven days of low activity and excludes automatic backups. Vercel Functions default to Washington, D.C.; neither offers an Ethiopia location in the reviewed region lists. |
| **Cloudflare Workers + D1** | Free Workers and D1 allowances. | Requires replacing the Node/Postgres backend with a different runtime and database. Data is edge-distributed; no Ethiopia-only deployment was verified. This is a rewrite, not a quick host for this repository. |

Sources: [Railway pricing](https://railway.com/pricing), [Render free services](https://render.com/docs/free), [Koyeb pricing FAQ](https://www.koyeb.com/docs/faqs/pricing), [Koyeb database limits/regions](https://www.koyeb.com/docs/databases), [Google Cloud Run pricing](https://cloud.google.com/run/pricing), [AWS Free Tier](https://aws.amazon.com/free/), [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [Supabase pricing](https://supabase.com/pricing), [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region), [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

## Not a host by itself

- **GitHub** stores the private source and history; it does not run this app. The repository is [BesletApp/amuecsf-love-sharing-department](https://github.com/BesletApp/amuecsf-love-sharing-department).
- **Docker** packages the application and database for local or hosted execution. **Docker Hub** stores container images; it does not run them. A host such as AletCloud, Render, or Northflank must run the image and provide PostgreSQL.
- **Deploy.et** has a free plan for one small app, but current pricing says its free plan is for static sites; managed PostgreSQL is listed as coming next. The site also says its servers are in European data centres, so it is not an Ethiopia-local backend option. Paid app hosting is available from 399 ETB/month; PostgreSQL currently requires a separate VPS/provider.

Sources: [Deploy.et pricing](https://www.deploy.et/pricing), [platform details](https://www.deploy.et/platform).

## Recommended rollout

1. Use local Docker Compose for initial hands-on checks. It costs nothing and exposes nothing publicly.
2. The current plan is a Vercel static frontend plus a Render web service and PostgreSQL database, using **synthetic data only**. Render free PostgreSQL expires after 30 days and has no backups; Render has no Ethiopia region.
3. No phone numbers does not mean no personal data. Use wholly fictional names, contact details, family links and participation records for this pilot.
4. If the team sees value, use an Ethiopia-hosted app and database for any real-member pilot unless qualified Ethiopian counsel approves another arrangement. Establish a backed-up service, test restores, complete a security review, and appoint account owners before any real data is loaded.

The selected Render and Vercel configuration is documented in [the deployment guide](./VERCEL-RENDER-DEPLOYMENT.md). The Proclamation says locally collected personal data must be stored on a server or data centre in Ethiopia; this document is a hosting comparison, not legal advice.

**Bottom line:** Vercel + Render can give the team a working online demo, but the free Render database is temporary and has no backups. A durable, backed-up, legally reviewed member service is unlikely to remain completely free.

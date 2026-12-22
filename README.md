# Jogur Interior — Hosted Team App

One app link for laptop + mobile + team. Projects, quotations, design files,
BOM, payments and rates sync automatically for everyone who logs in.
Owner: Niranjan Jogur, Bengaluru · +91 96066 57028

**Tech:** Vite + React (frontend on Vercel) · Supabase Auth + Postgres + Storage (cloud database & files).

---

## One-time setup (about 20 minutes)

### Step 1 — Create Supabase project (free)
1. Go to **supabase.com** → Sign up (GitHub or email).
2. **New project** → name: `jogur-interior` → set a strong database password (save it safely) → region: **Mumbai (ap-south-1)** if available → Create.
3. Wait 1–2 minutes for the project to become ready.

### Step 2 — Create database tables
1. Left menu → **SQL Editor** → **New query**.
2. Open the file **`supabase/schema.sql`** from this folder, copy everything, paste, click **Run**.
3. You should see “Success”. This creates all tables, security rules, the
   `client-files` storage bucket and starter rates.

### Step 3 — Create your Admin login
1. Left menu → **Authentication → Users → Add user → Create new user**.
2. Enter your email + a password. Tick **Auto Confirm User**. Create.
3. The **first user who logs in becomes Admin automatically**.
   If that does not happen, run this in SQL Editor (change the email):
   ```sql
   update public.profiles set is_admin = true, role = 'Admin'
   where email = 'your-email@example.com';
   ```

### Step 4 — Get your two keys
1. **Project Settings → API**.
2. Copy **Project URL** and **anon public** key.
3. The anon key is safe to put in the frontend — security is enforced by
   database rules (RLS). Never share the **service_role** key.

### Step 5 — Deploy on Vercel (free)
1. Go to **vercel.com** → Sign up → **Add New → Project**.
2. Import this code (upload this folder to a GitHub repo first, or use
   `npx vercel` from this folder on a computer with Node.js).
3. Framework preset: **Vite**. Build command: `npm run build`. Output: `dist`.
4. **Environment Variables** — add both:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
5. Click **Deploy**. You get a link like `jogur-interior.vercel.app`.
6. Open the link on laptop and mobile, login as Admin. Add to Home Screen
   on mobile so it opens like an app.

### Step 6 — Add team members
1. Supabase → **Authentication → Users → Add user** (email + password,
   Auto Confirm). There is **no public signup** — only you add users.
2. In the app → **Team** tab → the user appears → **Edit permissions** →
   tick tabs/actions (View quotation, Edit quotation, Create client link,
   Upload, Payments, Rates…) → Save.
3. Give the team member the app link + their email + password.
   They can login from their own mobile/laptop anywhere and see only
   what you allowed — including uploaded design/BOM documents.

### Step 7 — Your rates
Open **My Rate Library**, change starter rates to your actual rates,
tap **Save rates**. New quotations use them; saved quotations update
only when you tap **Update rates** inside that quotation.

### Optional — Custom domain
Vercel → Project → Settings → Domains → add e.g. `app.jogurinterior.com`
and follow the DNS steps. Domain cost is separate (about ₹800–1,200/year).

---

## Costs (honest note)
- **Supabase Free:** 500 MB database, 1 GB file storage, 50,000 monthly
  active users. Enough to start. Large 3D/DWG files fill storage fast —
  the **Pro plan (~US$25/month)** gives 8 GB database + 100 GB storage
  when the team grows. Free projects pause after ~1 week of no use
  (one click to restore) — another reason to move to Pro for daily business.
- **Vercel Hobby (free):** fine for this app. Pro (~US$20/month) only if
  you need team features on Vercel itself.
- No other running cost. You own the accounts and the data.

## Backup
- Supabase Dashboard → **Database → Backups** (daily backups on Pro;
  free tier: export manually from Table Editor / SQL `pg_dump`).
- Keep important design files also on your laptop/Google Drive.
- Export a backup before big changes.

## How permissions work
- **Admin:** everything.
- Team users see only ticked tabs. Actions are separate:
  View quotation ≠ Edit quotation ≠ Create client link.
  A view-only user cannot edit and cannot create a client link.
- Rules are enforced in the app **and** in the database (RLS policies
  in `schema.sql`), so a restricted login cannot fetch payments/rates
  data it was not given.
- Client links (`/q/...`) are read-only quotation snapshots. Anyone
  holding a client link can open that quotation — send only to that client.

## Local development
```bash
cp .env.example .env   # fill Supabase URL + anon key
npm install
npm run dev
npm run build
```

## Folder structure
- `src/App.jsx` — screens (Dashboard, Projects, Quotation, Design/BOM folders, Payments, Rates, Team)
- `src/lib/` — Supabase client, starter rates/presets, PDF generation, helpers
- `supabase/schema.sql` — full database + security + storage setup
- `vercel.json` — SPA routing so client links `/q/...` work

# Setting up Scale Storm

This guide gets your dashboard live on the internet, with a private login. It works on both your laptop and your phone.
It takes about **30 minutes** and costs **£0** on the free plans. You don't need to write any code.

You'll create three free accounts:

| Service | What it does | Cost |
|---|---|---|
| **GitHub** | Stores the code (you already have this) | Free |
| **Supabase** | Your database and login | Free (Pro is $25/mo if you ever want daily backups) |
| **Vercel** | Hosts the website | Free |

> **Want to look around first?** Until Supabase is connected, the app runs in *demo mode*. It has sample data, saved only in your browser. The steps below switch it to your real, private database.

---

## Step 1: Put the code on your main branch

The new dashboard is on the branch `claude/pensive-hypatia-nu3ndh`. Merge it into `main` on GitHub:

1. Open your repository on github.com.
2. Click **Pull requests → New pull request**.
3. Set base: `main` and compare: `claude/pensive-hypatia-nu3ndh`.
4. Click **Create pull request**, then **Merge pull request**.

---

## Step 2: Create your database (Supabase)

1. Go to **https://supabase.com** and sign up (use "Continue with GitHub").
2. Click **New project**:
   - **Name:** `scale-storm`
   - **Database password:** click *Generate*, then save it in your password manager.
   - **Region:** *West EU (London)*
3. Wait about 2 minutes while it sets up.
4. In the left sidebar open **SQL Editor**, then click **New query**.
5. Open `supabase/schema.sql` from this repo on GitHub and click the **copy** icon. Paste it into the editor and click **Run**.
   - You should see "Success. No rows returned". That creates every table plus the security rules.
6. In the left sidebar open **Project Settings → API** (in newer dashboards it may be **API Keys** / **Data API**). Copy these two values somewhere for Step 3:
   - **Project URL**, which looks like `https://abcdefgh.supabase.co`
   - **anon / public key**, a long string starting `eyJ…` (or `sb_publishable_…`)

   ⚠️ Never use the `service_role` / secret key anywhere. The app doesn't need it.

7. Open **Authentication → Sign In / Providers → Email** and switch **Confirm email** **off**. This lets you sign in straight away. You can turn it back on later.

---

## Step 3: Put it online (Vercel)

1. Go to **https://vercel.com** and sign up with GitHub.
2. Click **Add New… → Project** and **Import** your `dashboard` repository.
3. Before you click Deploy, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Project URL from Step 2 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your anon / public key from Step 2 |

4. Click **Deploy** and wait about 1 minute. You'll get a link like `https://dashboard-yourname.vercel.app`.

**Optional:** in Vercel → **Settings → Domains** you can add a custom domain, for example `hq.scalestorm.co.uk`.

---

## Step 4: Create your account, then lock the door

1. Open your new link and click **Create an account**. Enter your name, email and a strong password.
   - **The first account created becomes the owner.** Do this before anyone else.
2. Back in Supabase, open **Authentication → Sign In / Providers** and switch **Allow new users to sign up** **off**.
   Now nobody else can create an account on your dashboard.

You're live. 🎉 Default categories and habits are created for you on first sign-in.

---

## Step 5: Put it on your phone

**iPhone:** open your link in **Safari**, tap **Share**, then **Add to Home Screen**.
**Android:** open your link in **Chrome**, tap **⋮**, then **Add to Home screen**.

It opens full-screen like an app, with the Scale Storm icon.

---

## Step 6 (optional): Connect Starling so transactions import automatically

Without this, you upload a CSV from the Starling app each week. With this, you tap **Fetch transactions** instead.

The connection is **read-only**: the app can see transactions but can never move money.

1. Go to **https://developer.starlingbank.com** and sign up for a free developer account.
2. In the developer portal, open **Personal Access** and link your Starling account. Approve the request in your Starling app.
3. Create a **personal access token** with **read-only** permissions for accounts and transactions:
   - `account:read`
   - `account-list:read`
   - `transaction:read`

   ❌ Don't tick anything that mentions payments, payees or transfers.
4. Copy the token. Starling only shows it once.
5. Your **business** account needs its own token. Link the business account and repeat steps 2 to 4.
6. In Vercel → your project → **Settings → Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `STARLING_BUSINESS_TOKEN` | the business account token |
   | `STARLING_PERSONAL_TOKEN` | the personal account token |

7. In Vercel → **Deployments**, click **⋯ → Redeploy** on the latest deployment.
8. In the app, open **Finance → Import** and pick an account. It should say **Connected**.

The tokens live only on the server. They're never sent to your browser or stored in the database.

> If Starling's portal wording differs from the above (they update it occasionally), look for "personal access token" and read-only account and transaction scopes. If a sync ever fails, the CSV upload still works.

**Starling CSV export (no setup needed):** in the Starling app, go to **Account → Statements**, choose the dates and export as **CSV**. Then open **Finance → Import** and drop the file in. Overlapping dates are fine because duplicates are skipped automatically.

---

## Step 7 (optional): Show your Google Calendar

1. Open Google Calendar on a computer and go to **⚙️ Settings**.
2. Click your calendar under **Settings for my calendars** and scroll to **Integrate calendar**.
3. Copy the **Secret address in iCal format**.
4. In Scale Storm, go to **Settings → Google Calendar**, paste it and click **Save**.

Your next two weeks of calls now appear on **Today** and **Meetings**. Access is read-only, and nothing is written back to your calendar.

---

## Adding a team member later

1. In Supabase, open **Authentication → Users → Invite user** and enter their email.
2. They click the link in their email, set a password and sign in.

Team members see the **Pipeline, Clients, Outreach, Tasks, Meetings and business Notes** only.
**Finance, goals, habits and your daily streak are invisible to them.** The database enforces this, not just the screens.

To remove someone, delete them in **Authentication → Users**.

---

## Backups

- **Settings → Your data → Download full backup** saves everything to a single file. Do it monthly and keep it in Google Drive or iCloud.
- Supabase's free plan doesn't include automatic daily backups. Pro ($25/mo) does, if you ever want it.
- Free Supabase projects pause after **7 days with no use**. Using it daily, you'll never hit this. If it ever pauses, click **Restore** in Supabase and nothing is lost.

---

## Running it on your own computer (optional, for tinkering)

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no `.env.local` file it runs in demo mode. To use your real database locally, copy `.env.example` to `.env.local` and fill in the values.

```bash
npm test          # money, tax, bank import and habit logic
npm run typecheck
npm run lint
```

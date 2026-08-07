# Connecting ReSALE to Supabase

Seven steps, about ten minutes. Most of that is waiting for the project to
provision.

---

## 1. Create the project

Go to [supabase.com/dashboard](https://supabase.com/dashboard) and sign in
(GitHub login is fastest). Then **New project**.

| Field | What to put |
| --- | --- |
| **Name** | `resale` |
| **Database Password** | Click Generate, then **save it in your password manager** |
| **Region** | **Southeast Asia (Singapore)** — closest to PH, lowest latency |
| **Plan** | Free is plenty |

> **Save the database password before you leave the page.** It is shown once.
> You don't need it for the app to run, but you need it for direct database
> access later, and recovering it means resetting it.

Provisioning takes a minute or two. Wait for the green **Active** badge.

---

## 2. Run the database setup

Left sidebar → **SQL Editor** → **New query**.

Open `supabase/setup/00_run_all.sql` from this project, copy the whole file,
paste it in, and hit **Run** (or `Ctrl+Enter`).

That one file is all five migrations concatenated in order — tables, the truth
table views, row level security, seed data, and grants. **Run it once**, on a
fresh project.

You should see `Success. No rows returned`. That's correct — it's all schema, no
SELECTs.

<details>
<summary>If you'd rather run the five files separately</summary>

Paste them in filename order from `supabase/migrations/`:

1. `20260806000100_init.sql` — tables, enums, triggers
2. `20260806000200_views.sql` — truth table and scored listings
3. `20260806000300_rls.sql` — row level security
4. `20260806000400_seed.sql` — retailers, categories, sample items and comps
5. `20260806000500_grants.sql` — view grants

Order matters: the views read tables from step 1, and the seed reads a view from
step 2.
</details>

---

## 3. Confirm it worked

New query, run this:

```sql
select brand, model, srp_reference, resale_median, comp_count, confidence
from public.v_truth_table
order by brand;
```

Ten rows, each with an SRP and a resale median. If you get that, the schema,
views and seed data are all in place.

If it errors with *relation does not exist*, step 2 didn't fully run — scroll up
in the SQL editor output for the first red error and paste it to me.

---

## 4. Copy your two keys

Left sidebar → **Settings** (gear) → **API Keys**.

You need two values:

- **Project URL** — `https://xxxxxxxxxxxx.supabase.co`
- **Publishable key** — starts with `sb_publishable_`

> Supabase is retiring the old `anon` key. New projects show a **publishable
> key** instead; older ones show an `anon` JWT starting with `eyJ`. Either works
> here — the client library takes both. If you only see `anon`, look under a
> **Legacy API Keys** tab.

Open `.env` in `D:\Codes\Resale` and fill in both:

```
VITE_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxxxxxxx
```

**Do not** use the secret key (`sb_secret_...`) or `service_role` key here.
Anything prefixed `VITE_` gets compiled into the public JavaScript bundle. The
publishable key is *designed* to be public — row level security is what protects
your data, not the secrecy of that key.

`.env` is already in `.gitignore`.

---

## 5. Turn off email confirmation (development only)

Otherwise you can't sign in until you click a link in an email.

**Authentication** → **Sign In / Providers** → **Email** → switch off **Confirm
email** → Save.

Turn this back on before anyone else uses the app.

---

## 6. Start it

Vite only reads `.env` at startup, so **restart the dev server** if it's already
running (`Ctrl+C` first):

```powershell
npm run dev
```

Go to http://localhost:5173, click **Join Now**, and create your account.

If the login page still says Supabase isn't configured, the `.env` values
didn't load — check for stray quotes or spaces, and confirm you restarted.

---

## 7. Make yourself an admin

Regular accounts can add items and SRP captures. Admins can also edit retailers,
categories, and anyone's items.

Back in the SQL Editor, using the email you just signed up with:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

Sign out and back in for it to take effect.

---

## You're connected

Open **Truth Table** — ten seeded items with SRP, resale medians and spreads.

### Before you trust any number

**The seeded SRP figures are placeholders.** I made them up so the table would
render on a fresh install. They are not verified PH retail prices. Replace them
from **SRP Manager** with real captures before acting on any margin the app
shows you.

The sample listings are synthetic too. Clear them once real data flows in:

```sql
delete from public.listings where uid like 'seed:%';
```

---

## Next: real listings

The ingest endpoint is built but not deployed. When you're ready:

```powershell
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy ingest-listings
npx supabase functions deploy rematch-listings
```

Then create an ingest key — see `supabase/functions/README.md`.

Remember what that endpoint is and isn't: it **accepts** listings, it doesn't
scrape. Facebook Marketplace and Carousell both prohibit automated scraping in
their terms and actively block it. Run your collector wherever you like and POST
the results in — and check each platform's terms first.

---

## When something breaks

| Symptom | Cause |
| --- | --- |
| Login page says Supabase isn't configured | `.env` still has placeholders, or the dev server wasn't restarted |
| Signed in, but every page is empty | Step 2 didn't run — check with the query in step 3 |
| `permission denied for table` | The grants migration (file 5) didn't run |
| `relation "v_truth_table" does not exist` | The views migration (file 2) didn't run |
| Sign-up succeeds but sign-in fails | Email confirmation still on — step 5 |
| `Invalid API key` | You pasted the secret key, or the key has a trailing space |

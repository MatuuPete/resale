# Putting ReSALE on GitHub

## 1. Check git is installed

```powershell
git --version
```

Nothing back? Install from [git-scm.com](https://git-scm.com/download/win), accept
the defaults, then reopen PowerShell.

First time using git on this machine:

```powershell
git config --global user.name "Matt"
git config --global user.email "mattyoupete@gmail.com"
```

---

## 2. Confirm your key won't be committed

`.env` holds your Supabase key and is listed in `.gitignore`. Verify before you
commit anything:

```powershell
cd D:\Codes\Resale
git init
git add .
git status --short | Select-String "\.env$"
```

**That should print nothing.** If `.env` appears, stop and fix `.gitignore`
before continuing.

Sanity check what *is* staged — should be roughly 60 files, no `node_modules`:

```powershell
git status --short | Measure-Object -Line
```

---

## 3. First commit

```powershell
git commit -m "ReSALE: resale arbitrage app for PH gadget market"
git branch -M main
```

---

## 4. Create the repo on GitHub

Go to [github.com/new](https://github.com/new).

| Field | Value |
| --- | --- |
| Repository name | `resale` |
| Description | Resale arbitrage platform for the Philippine secondhand gadget market |
| Visibility | Public (so it's linkable from your resume) |
| Initialize with README | **Leave unticked** — you already have one |

---

## 5. Push

Copy the URL GitHub shows you, then:

```powershell
git remote add origin https://github.com/YOUR-USERNAME/resale.git
git push -u origin main
```

A browser window will open to authenticate the first time.

---

## 6. Tidy the repo page

On the repo, click the gear next to **About** and add:

- **Description:** Compare brand-new retail prices against live resale listings to find profitable flips in the Philippine secondhand gadget market
- **Topics:** `react` `typescript` `supabase` `postgresql` `tailwindcss` `vite`

---

## Is it safe that the Supabase key is public?

Your `.env` isn't committed, so the question is mostly moot — but worth knowing:
the **publishable** key is designed to be exposed. It ships inside the
JavaScript of any Supabase app. What protects your data is the row-level
security in migration 3, not the secrecy of that key.

The **secret** key (`sb_secret_...`) is the opposite — it bypasses RLS
entirely. It lives only in Supabase Edge Function secrets, never in this repo
and never in a `VITE_` variable.

---

## Later, when you change something

```powershell
git add .
git commit -m "what you changed"
git push
```

---

## If you accidentally commit a secret

Removing it in a later commit is **not enough** — it stays in the history.
Rotate the key in the Supabase dashboard (Settings → API Keys → the ⋮ menu),
which makes the leaked one useless. That's faster and safer than rewriting
history.

---

## Worth doing before you share the link

The README is what a recruiter or interviewer reads first. Two things make it
land better:

1. **A screenshot.** Run `npm run dev`, grab the truth table and landing page,
   drop them in a `docs/` folder, and reference them at the top of the README.
2. **Be straight about the data.** The README already says the SRP figures are
   verified with sources and that the resale side needs a collector. Leave that
   in — an interviewer who spots an overstated claim trusts nothing else on the
   page, and honest scoping notes read as engineering judgement.

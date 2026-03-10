# PainPointer
Finds pain points for different niches.

---

## How the App Works (Local Dev)

There are two separate servers running when you develop locally:

| Server | Folder | URL | What it does |
|---|---|---|---|
| **Backend** | `backend/` | http://localhost:8787 | Python Worker (Cloudflare). Handles API routes, Google OAuth, and all database reads/writes. |
| **Frontend** | `frontend/` | http://localhost:5173 | React/Vite app. The UI the user sees. Calls the backend API. |

The **database** (`painpointer-db`) also has two versions:
- **Local** — a SQLite file on your machine inside `backend/.wrangler/state/v3/d1/`. Used automatically when you run `npx wrangler dev`. Fast, no internet needed.
- **Remote** — a real Cloudflare D1 database in your Cloudflare account. Used in production and when you add `--remote` to Wrangler commands.

**These two databases are completely separate.** Changes in local do not sync to remote, and vice versa. Any `CREATE TABLE` or schema changes must be applied to **both** manually.

---

## Local Dev Setup Checklist

Do this once when setting up on a new machine, or after cloning the repo.

### Backend
- [ ] `cd backend && npm install` — install Wrangler and Node deps
- [ ] Copy `.dev.vars.example` to `.dev.vars` and fill in the real secret:
  ```
  GOOGLE_CLIENT_SECRET=GOCSPX-...
  ```
- [ ] In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → your OAuth client → **Authorized redirect URIs**, make sure `http://localhost:8787/auth/google/callback` is listed
- [ ] Create the `users` table in the **local** DB (only needed once):
  ```bash
  npx wrangler d1 execute painpointer-db \
    --command "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password_hash TEXT);"
  ```

### Frontend
- [ ] `cd frontend && npm install` — install React/Vite deps

---

## Starting Local Dev

Open **two terminals**:

**Terminal 1 — Backend:**
```bash
cd backend
npx wrangler dev
```
Runs on http://localhost:8787

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```
Runs on http://localhost:5173

Open http://localhost:5173 in your browser.

---

## Common Commands

### Backend / Wrangler

```bash
# Start local dev server
cd backend && npx wrangler dev

# Deploy backend to Cloudflare (production)
cd backend && npx wrangler deploy

# Set a production secret (run once, never commit secrets)
cd backend && npx wrangler secret put GOOGLE_CLIENT_SECRET
```

### Database — Local

```bash
cd backend

# View all users
npx wrangler d1 execute painpointer-db \
  --command "SELECT * FROM users;"

# Run a schema change locally
npx wrangler d1 execute painpointer-db \
  --command "ALTER TABLE users ADD COLUMN some_column TEXT;"

# Run a SQL file locally
npx wrangler d1 execute painpointer-db --file=../schema.sql
```

### Database — Remote (Production)

Same commands, just add `--remote`:

```bash
cd backend

# View all users in production
npx wrangler d1 execute painpointer-db --remote \
  --command "SELECT * FROM users;"

# Apply schema change to production
npx wrangler d1 execute painpointer-db --remote \
  --command "ALTER TABLE users ADD COLUMN some_column TEXT;"
```

### Frontend

```bash
cd frontend

# Start local dev
npm run dev

# Build for production
npm run build
```

---

## Google OAuth Flow (How Sign-In Works)

1. User clicks **"Sign in with Google"** in the React app.
2. Frontend calls `GET http://localhost:8787/auth/google/url`.
3. Backend returns a Google authorization URL. Frontend redirects the browser there.
4. Google shows its sign-in screen. User approves.
5. Google redirects browser to `http://localhost:8787/auth/google/callback?code=...`.
6. Backend exchanges the `code` for a Google access token (server-to-server call to Google).
7. Backend fetches the user's email from Google.
8. Backend inserts the email into the `users` table (or ignores if already exists).
9. Backend creates a signed JWT token (valid 7 days) and redirects to `http://localhost:5173?token=...`.
10. Frontend reads the token from the URL, stores it in `localStorage`, and clears the URL.
11. Subsequent API calls send `Authorization: Bearer <token>` in the header.

---

## Moving from Local to Production

When you're ready to deploy:

1. **Apply your schema to the remote DB** (if not done already):
   ```bash
   cd backend
   npx wrangler d1 execute painpointer-db --remote \
     --command "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password_hash TEXT);"
   ```

2. **Set production secrets** (only needed once):
   ```bash
   cd backend
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

3. **Update `wrangler.jsonc`** — change `FRONTEND_URL` to your real frontend domain before deploying.

4. **Deploy the backend**:
   ```bash
   cd backend && npx wrangler deploy
   ```

5. **Add production redirect URI** in Google Cloud Console:
   - `https://backend.<your-subdomain>.workers.dev/auth/google/callback`

6. **Deploy the frontend** (Cloudflare Pages or wherever you host it).

---

## Notes

- **OAuth is in testing mode** — only approved test users can sign in until you publish the OAuth consent screen in Google Cloud Console. Add your own email as a test user in the OAuth consent screen settings.
- **`.dev.vars` is gitignored** — never commit it. It holds your local secrets.
- **`GOOGLE_CLIENT_ID`** is safe to be in `wrangler.jsonc` (it's a public identifier). The secret must stay out of the repo.
- **Every schema change** (new column, new table, etc.) must be run on both local and remote databases separately.

- **Feature Description

## Reddit

Uses PullPush to create a stash of 10,000 posts for a reddit community of your choice.
- Stores the title of the post, the description and the comments.
- As new posts get added the older ones get kicked out of the stash of posts, keeping it at 10,000.

(On the main page it tells the user were it is at in the data fetching process for this niche)
(Main page for reddit in the niche will beused as a hub for tracking progress of operations)
(Will probaly take about 10 minutes)
(Gives you the option to increase the DB size but at the cost of taking more time, also lets you know it stacks up asynchronouley)

# PastPainPointTrendAnalyzer
(Uses the 10,000 post database)
Allows you to create a search for a specific painpoints

Uses math to create a graph based on the frequency of painpoints mentioned. Then shows you a trendline of how much the want
for this painpont is moving.

# Top Theme
Give you the top theme of the day, the week, the month and the year.
(Start to use the larger db for this)

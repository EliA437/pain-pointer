# PainPointer
Finds pain points for different niches.

# Setup
Start Backend: In the backend folder, run npx wrangler dev. It will likely run on http://localhost:8787.

Start Frontend: In the frontend folder, run npm run dev. It will likely run on http://localhost:5173.

Click the Button: Go to your browser, click "Click to Test DB Connection," and check the status message.


## Notes:

// Managing the database with local and remote developement

What you should do before/after deploy
Before/after first deploy, run your CREATE TABLE ... (or migrations) once with --remote so the production D1 has the same schema as your local DB.
For future schema changes, run matching d1 execute ... (or proper migrations) in both:
local (no --remote) for dev
remote (--remote) for prod.


// View DB

npx wrangler d1 execute painpointer-db \
  --command "SELECT * FROM users LIMIT 20;"
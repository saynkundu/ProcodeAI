# Procode AI

Mobile-first DSA practice MVP: React + Tailwind CSS + Node.js/Express + Judge0 + OpenAI.

## Run locally
Requires Node.js 20+.

### Backend
```bash
cd server
cp .env.example .env
npm install
npm run dev
```

### Frontend (new terminal)
```bash
cd client
npm install
npm run dev
```
Open http://localhost:5173.

## Environment
The backend reads `server/.env`. Set `DATABASE_URL` to your Neon pooled connection string to store the saved problem list in Postgres; without it, local development uses `server/data/problems.json`. The app password is `procode123`; change `APP_PASSWORD` in `server/.env` to choose your own, then restart the backend. Sign-in is restored from a secure backend cookie for up to 12 hours; programmes remain stored after sign-out or cookie expiry. Add your OpenAI API key to `OPENAI_API_KEY` when you're ready to use AI hints and reviews. Keep these values on the backend; never put them in the frontend.

Code execution is optional and needs a Judge0 service. Set `JUDGE0_BASE_URL` to its endpoint, and add `JUDGE0_API_KEY` and `JUDGE0_HOST` if that service requires them. Leave these blank to use problem lookup and the practice workspace without code execution.

In local development, problems are stored by the backend in `server/data/problems.json` and cached in the browser. When `DATABASE_URL` is configured, the backend creates a `procode_app_state` table in Neon and stores the saved problem list there. If the table is empty on first access, it imports the local JSON file when available.

The frontend can override the API base with `client/.env`:
`VITE_API_URL=http://localhost:5000/api`

## Deploy to Vercel with Neon
Create a Neon project and use its pooled connection string as `DATABASE_URL` in the Vercel backend project's environment variables. The backend creates its table on first use and imports `server/data/problems.json` if that file is present and the table has no saved row. Vercel deployments require `DATABASE_URL`.

Create two Vercel projects from the same GitHub repository:
- **Backend:** root directory `server`; Vercel detects the Express app. Set `DATABASE_URL`, `CLIENT_ORIGIN` to the exact frontend origin without a trailing slash, `APP_PASSWORD`, and a long random `APP_SESSION_SECRET`. Add `OPENAI_API_KEY` and Judge0 variables if you use those features.
- **Frontend:** root directory `client`; build command `npm run build`, output directory `dist`. Set `VITE_API_URL` to `https://<your-backend>.vercel.app/api`.

The frontend sends credentialed requests and the backend allows the origin in `CLIENT_ORIGIN`. Production login cookies are marked `SameSite=None; Secure` for the separate deployments.

## What works in this MVP
- Look up a LeetCode problem by number and add it to your library.
- Search/filter your saved problem list.
- Open a coding workspace for each problem.
- Python, Java and C# editor tabs.
- Draft autosave in browser localStorage.
- Run code through Judge0 and view stdout/stderr/compiler output.
- Request progressive AI hints (hidden until requested).
- Request AI code review (advisory only).

## Current limitations
- Problem lookup uses LeetCode's public GraphQL endpoint and requires an internet connection.
- Judge0 executes submitted code, but this starter does not yet create hidden LeetCode test cases or claim Accepted. It sends stdin only; extend with problem-specific test harnesses and expected outputs to validate submissions.
- Saved programmes are stored on the backend (Neon when `DATABASE_URL` is configured, or a local JSON file otherwise). Coding drafts remain in the current browser's localStorage.
- Never expose OpenAI/Judge0 keys in frontend code. Never execute untrusted code directly on your Express server.

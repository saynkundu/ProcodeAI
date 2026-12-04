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
The backend reads `server/.env`. A local development file is included with safe defaults. The app password is `procode123`; change `APP_PASSWORD` in `server/.env` to choose your own, then restart the backend. Login is remembered for the current tab only. Add your OpenAI API key to `OPENAI_API_KEY` when you're ready to use AI hints and reviews. Keep these values on the backend; never put them in the frontend.

Code execution is optional and needs a Judge0 service. Set `JUDGE0_BASE_URL` to its endpoint, and add `JUDGE0_API_KEY` and `JUDGE0_HOST` if that service requires them. Leave these blank to use problem lookup and the practice workspace without code execution.

Problems are stored by the backend in `server/data/problems.json` and cached in the browser. Keep the server data directory when moving or backing up this local setup.

The frontend can override the API base with `client/.env`:
`VITE_API_URL=http://localhost:5000/api`

## Deploy to Render
Create two services from the same GitHub repository:
- **Backend web service:** root directory `server`, build command `npm ci`, start command `npm start`.
- **Frontend static site:** root directory `client`, build command `npm ci && npm run build`, publish directory `dist`. Set `VITE_API_URL` to `https://<your-backend>.onrender.com/api`.

Attach a persistent disk to the backend mounted at `/var/data`, and set `DATA_DIR=/var/data`. Set `CLIENT_ORIGIN` to the frontend's `onrender.com` URL, `APP_PASSWORD` to your chosen login password, `APP_SESSION_SECRET` to a long random value, and `OPENAI_API_KEY` to your key. Add the Judge0 variables only if you use code execution. Render's default service filesystem is temporary; the disk keeps the problem list across deploys.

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
- Problems and drafts are local to the current browser/device. MongoDB, accounts, cloud sync and PWA install support are next phases.
- Never expose OpenAI/Judge0 keys in frontend code. Never execute untrusted code directly on your Express server.

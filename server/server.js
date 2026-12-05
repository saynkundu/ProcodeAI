import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import OpenAI from 'openai'
import { neon } from '@neondatabase/serverless'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHmac, timingSafeEqual } from 'node:crypto'

const app = express()
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null
if (process.env.VERCEL && !sql) throw new Error('DATABASE_URL must be configured on Vercel.')
const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '')
app.use(cors({ origin: clientOrigin, credentials: true }))
app.use(express.json({ limit: '1mb' }))

const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null
const languageIds = { Python: 71, Java: 62, 'C#': 51 }
const sessionCookie = 'procode_session'
const appPassword = process.env.APP_PASSWORD || ''
const sessionSecret = process.env.APP_SESSION_SECRET || appPassword
const sessionLifetime = 12 * 60 * 60 * 1000
function safeEqual(a, b) {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
  return left.length === right.length && timingSafeEqual(left, right)
}
function makeSessionToken(expiresAt) {
  const signature = createHmac('sha256', sessionSecret).update(String(expiresAt)).digest('base64url')
  return `${expiresAt}.${signature}`
}
function hasValidSession(req) {
  const cookie = req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(`${sessionCookie}=`))
  if (!cookie || !sessionSecret) return false
  const token = decodeURIComponent(cookie.slice(sessionCookie.length + 1))
  const [expiresText, signature] = token.split('.')
  const expiresAt = Number(expiresText)
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || !signature) return false
  const expected = makeSessionToken(expiresAt).split('.')[1]
  return safeEqual(signature, expected)
}
app.post('/api/auth/login', (req, res) => {
  if (!appPassword) return res.status(503).json({ error: 'APP_PASSWORD is not configured on the backend.' })
  const password = req.body?.password
  if (typeof password !== 'string' || !safeEqual(password, appPassword)) return res.status(401).json({ error: 'Incorrect password.' })
  const expiresAt = Date.now() + sessionLifetime
  res.cookie(sessionCookie, makeSessionToken(expiresAt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: sessionLifetime,
    path: '/api'
  })
  res.json({ authenticated: true })
})
app.get('/api/auth/session', (req, res) => res.json({ authenticated: hasValidSession(req) }))
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(sessionCookie, {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api'
  })
  res.json({ authenticated: false })
})
app.use('/api', (req, res, next) => {
  if (['/auth/login', '/auth/session', '/auth/logout', '/health'].includes(req.path)) return next()
  if (!appPassword) return res.status(503).json({ error: 'APP_PASSWORD is not configured on the backend.' })
  if (!hasValidSession(req)) return res.status(401).json({ error: 'Enter the app password to continue.' })
  next()
})
const dataDirectory = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : resolve(dirname(fileURLToPath(import.meta.url)), 'data')
const problemsFile = resolve(dataDirectory, 'problems.json')
let savedProblems
let databaseReady

async function readProblemsFile() {
  try {
    const problems = JSON.parse(await readFile(problemsFile, 'utf8'))
    return Array.isArray(problems) ? problems : []
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    return []
  }
}

async function ensureDatabaseReady() {
  if (!sql) return
  if (!databaseReady) {
    databaseReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS procode_app_state (
        id integer PRIMARY KEY CHECK (id = 1),
        problems jsonb NOT NULL DEFAULT '[]'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`
      const rows = await sql`SELECT id FROM procode_app_state WHERE id = 1`
      if (!rows.length) {
        const existingProblems = await readProblemsFile()
        await sql`INSERT INTO procode_app_state (id, problems)
          VALUES (1, ${JSON.stringify(existingProblems)}::jsonb)
          ON CONFLICT (id) DO NOTHING`
      }
    })()
  }
  try {
    await databaseReady
  } catch (err) {
    databaseReady = undefined
    throw err
  }
}

async function readSavedProblems() {
  if (sql) {
    await ensureDatabaseReady()
    const rows = await sql`SELECT problems FROM procode_app_state WHERE id = 1`
    const problems = rows[0]?.problems
    return Array.isArray(problems) ? problems : []
  }
  if (savedProblems) return savedProblems
  savedProblems = await readProblemsFile()
  return savedProblems
}
async function writeSavedProblems(problems) {
  if (sql) {
    await ensureDatabaseReady()
    await sql`INSERT INTO procode_app_state (id, problems, updated_at)
      VALUES (1, ${JSON.stringify(problems)}::jsonb, now())
      ON CONFLICT (id) DO UPDATE
      SET problems = EXCLUDED.problems, updated_at = now()`
    return
  }
  await mkdir(dirname(problemsFile), { recursive: true })
  await writeFile(problemsFile, JSON.stringify(problems, null, 2), 'utf8')
  savedProblems = problems
}
const problemIndex = new Map()
let problemIndexComplete = false
const htmlToText = html => String(html || '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|pre|h[1-6])\s*>/gi, '\n')
  .replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()

async function getLeetCodeProblem(number) {
  const query = `query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) { problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) { total: totalNum questions: data { questionFrontendId title titleSlug difficulty } } }`
  const headers = {
    'Content-Type': 'application/json', 'Accept': 'application/json',
    'Origin': 'https://leetcode.com', 'Referer': 'https://leetcode.com/problemset/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
  }
  const pageSize = 50
  async function fetchPage(skip) {
    const response = await fetch('https://leetcode.com/graphql/', {
      method: 'POST', headers,
      body: JSON.stringify({ operationName: 'problemsetQuestionList', query, variables: { categorySlug: '', limit: pageSize, skip, filters: {} } })
    })
    if (!response.ok) throw new Error(`LeetCode problem list request failed (HTTP ${response.status}).`)
    const payload = await response.json()
    const list = payload.data?.problemsetQuestionList
    if (payload.errors?.length) throw new Error(`LeetCode rejected the problem list query: ${payload.errors[0].message}`)
    if (!Array.isArray(list?.questions)) throw new Error('LeetCode returned an unexpected problem list.')
    for (const q of list.questions) problemIndex.set(String(q.questionFrontendId), q)
    return list
  }

  if (!problemIndexComplete && !problemIndex.has(String(number))) {
    // LeetCode commonly caps list responses at 50 even when a larger limit is requested.
    // Check the nearby offset first, then scan by the actual response size if the order differs.
    const nearby = await fetchPage(Math.max(0, Number(number) - pageSize))
    if (!problemIndex.has(String(number))) {
      let skip = 0
      let total = Number(nearby.total) || Infinity
      while (skip < total) {
        const list = skip === Math.max(0, Number(number) - pageSize) ? nearby : await fetchPage(skip)
        if (!list.questions.length) break
        if (problemIndex.has(String(number))) break
        skip += list.questions.length
        total = Number(list.total) || total
      }
      if (skip >= total || !problemIndex.has(String(number))) problemIndexComplete = true
    }
  }
  const match = problemIndex.get(String(number))
  if (!match) return null
  const problemDetailsQuery = `query questionData($titleSlug: String!) { question(titleSlug: $titleSlug) { questionFrontendId title titleSlug difficulty content exampleTestcases codeSnippets { lang langSlug code } topicTags { name } } }`
  const response = await fetch('https://leetcode.com/graphql/', {
    method: 'POST', headers: {
      'Content-Type': 'application/json', 'Accept': 'application/json',
      'Origin': 'https://leetcode.com', 'Referer': `https://leetcode.com/problems/${match.titleSlug}/`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({ query: problemDetailsQuery, variables: { titleSlug: match.titleSlug } })
  })
  if (!response.ok) throw new Error(`LeetCode problem details request failed (HTTP ${response.status}).`)
  const payload = await response.json()
  return payload.data?.question || null
}

app.post('/api/problems/lookup', async (req, res) => {
  const number = String(req.body?.number ?? '').trim()
  if (!/^\d+$/.test(number)) return res.status(400).json({ error: 'Enter a valid LeetCode problem number.' })
  try {
    const q = await getLeetCodeProblem(number)
    if (!q) return res.status(404).json({ error: `LeetCode problem #${number} was not found.` })
    res.json({
      number: Number(q.questionFrontendId), title: q.title,
      difficulty: q.difficulty, topics: (q.topicTags || []).map(t => t.name),
      description: htmlToText(q.content), examples: q.exampleTestcases || '',
      constraints: '', url: `https://leetcode.com/problems/${q.titleSlug}/`,
      starters: Object.fromEntries((q.codeSnippets || []).map(s => [
        s.lang === 'Python3' ? 'Python' : s.lang === 'Java' ? 'Java' : s.lang === 'C#' ? 'C#' : null, s.code
      ]).filter(([lang]) => lang))
    })
  } catch (err) {
    console.error('problem lookup:', err)
    res.status(502).json({ error: err.message || 'Could not retrieve the problem from LeetCode.' })
  }
})

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'procode-ai-api' }))

app.get('/api/problems', async (_req, res) => {
  try { res.json(await readSavedProblems()) }
  catch (err) {
    console.error('read problems:', err)
    res.status(500).json({
      error: 'Could not load the saved problem list.',
      diagnostic: { storage: sql ? 'Neon database' : 'local file', code: err.code || err.name || 'unknown' }
    })
  }
})

app.put('/api/problems', async (req, res) => {
  const problems = req.body?.problems
  if (!Array.isArray(problems)) return res.status(400).json({ error: 'A problems array is required.' })
  if (problems.length > 10000 || problems.some(p => !p || typeof p.id !== 'string' || !p.title || p.number == null)) {
    return res.status(400).json({ error: 'The problem list contains invalid entries.' })
  }
  try {
    await writeSavedProblems(problems)
    res.json({ saved: problems.length })
  } catch (err) {
    console.error('save problems:', err)
    res.status(500).json({
      error: 'Could not save the problem list to the server.',
      diagnostic: { storage: sql ? 'Neon database' : 'local file', code: err.code || err.name || 'unknown' }
    })
  }
})

app.post('/api/execute', async (req, res) => {
  try {
    const { language, sourceCode, stdin = '' } = req.body || {}
    if (!languageIds[language]) return res.status(400).json({ error: 'Unsupported language.' })
    if (typeof sourceCode !== 'string' || !sourceCode.trim()) return res.status(400).json({ error: 'Source code is required.' })
    if (sourceCode.length > 50000) return res.status(413).json({ error: 'Code is too large.' })
    const base = (process.env.JUDGE0_BASE_URL?.trim() || 'https://ce.judge0.com').replace(/\/$/, '')
    const headers = { 'Content-Type': 'application/json' }
    if (process.env.JUDGE0_API_KEY) headers['X-RapidAPI-Key'] = process.env.JUDGE0_API_KEY
    if (process.env.JUDGE0_HOST) headers['X-RapidAPI-Host'] = process.env.JUDGE0_HOST
    const submit = await fetch(`${base}/submissions?base64_encoded=false&wait=true`, {
      method: 'POST', headers, body: JSON.stringify({ language_id: languageIds[language], source_code: sourceCode, stdin })
    })
    const data = await submit.json()
    if (!submit.ok) return res.status(submit.status).json({ error: data.message || 'Judge0 submission failed.' })
    // Some Judge0 hosts do not support wait=true. Poll if a token is returned without a result.
    if (data.token && !data.status?.description) {
      let final = data
      for (let i = 0; i < 12; i++) {
        await new Promise(r => setTimeout(r, 900))
        const poll = await fetch(`${base}/submissions/${data.token}?base64_encoded=false`, { headers })
        final = await poll.json()
        if (final.status?.id >= 3) break
      }
      return res.json(final)
    }
    return res.json(data)
  } catch (err) {
    console.error('execute:', err)
    return res.status(500).json({ error: 'Code execution service error.' })
  }
})

app.post('/api/ai/hint', async (req, res) => {
  try {
    if (!openai) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured on the backend.' })
    const { problem, level } = req.body || {}
    if (!problem?.title) return res.status(400).json({ error: 'Problem is required.' })
    const n = Math.min(3, Math.max(1, Number(level) || 1))
    const instruction = [
      'Give one concise, progressive programming hint. Do not provide the full solution or complete code.',
      'Hint level 1: conceptual direction only.',
      'Hint level 2: suggest a relevant data structure or algorithm and why.',
      'Hint level 3: give pseudocode-level steps, still no full code.'
    ][n - 1]
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      messages: [
        { role: 'system', content: 'You are a patient DSA tutor. Give hints based only on the problem statement and requirements. Do not ask for, inspect, evaluate, or comment on the learner’s code or approach. Help the learner reason independently and never reveal a full code solution.' },
        { role: 'user', content: `${instruction}\nProblem: ${problem.title}\nStatement: ${problem.description || ''}\nExamples: ${problem.examples || ''}\nConstraints: ${problem.constraints || ''}` }
      ],
      temperature: 0.4
    })
    res.json({ hint: completion.choices[0]?.message?.content || 'Try breaking the problem into smaller steps.' })
  } catch (err) {
    console.error('hint:', err)
    res.status(500).json({ error: 'Could not generate a hint.' })
  }
})

app.post('/api/ai/evaluate', async (req, res) => {
  try {
    if (!openai) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured on the backend.' })
    const { problem, code, language } = req.body || {}
    if (!problem?.title || typeof code !== 'string') return res.status(400).json({ error: 'Problem and code are required.' })
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a careful DSA correctness reviewer. Compare the submitted code with the problem statement. Decide whether the code appears logically correct, including important edge cases. You cannot execute code, so never claim it was run or tested. If the code is incomplete, has a bug, or correctness is uncertain, choose retry. Return only a JSON object with exactly these fields: verdict ("correct" or "retry") and explanation (a concise, specific reason). Mark correct only when the implementation appears to solve the stated problem.' },
        { role: 'user', content: `Evaluate this ${language} attempt.\nProblem: ${problem.title}\nStatement: ${problem.description || ''}\nExamples: ${problem.examples || ''}\nCode:\n${code}` }
      ],
      temperature: 0.2
    })
    const content = completion.choices[0]?.message?.content || ''
    const evaluation = JSON.parse(content)
    if (!['correct', 'retry'].includes(evaluation.verdict) || typeof evaluation.explanation !== 'string') {
      throw new Error('AI returned an invalid evaluation.')
    }
    res.json({ verdict: evaluation.verdict, explanation: evaluation.explanation })
  } catch (err) {
    console.error('evaluate:', err)
    res.status(500).json({ error: 'Could not evaluate the code.' })
  }
})

const port = Number(process.env.PORT || 5000)
app.listen(port, () => console.log(`Procode AI API listening on http://localhost:${port}`))

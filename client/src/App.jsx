import React, { useEffect, useMemo, useRef, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { Check, Code2, Filter, Lightbulb, Plus, Search, Trash2, ArrowLeft, Sparkles, X, RotateCw, Eye, EyeOff, Maximize2, Minimize2 } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const apiFetch = (path, options = {}) => fetch(`${API}${path}`, { ...options, credentials: 'include' })
async function readApiJson(response) {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    const detail = response.status === 404
      ? `API endpoint not found (HTTP 404). Check that VITE_API_URL is the backend URL ending in /api. Current value: ${API}`
      : `Backend returned a non-JSON response (HTTP ${response.status}). Check that VITE_API_URL points to the deployed backend.`
    throw new Error(detail)
  }
  return response.json()
}
const starters = {
  Python: 'class Solution:\n    def twoSum(self, nums, target):\n        # Write your solution here\n        pass\n',
  Java: 'class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        // Write your solution here\n        return new int[]{};\n    }\n}',
  'C#': 'public class Solution {\n    public int[] TwoSum(int[] nums, int target) {\n        // Write your solution here\n        return new int[]{};\n    }\n}'
}
const languages = { Python: python(), Java: java(), 'C#': java() }
const initial = [{ id: 'lc-1', number: 1, title: 'Two Sum', difficulty: 'Easy', topics: ['Array', 'Hash Table'], description: 'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.', examples: 'Input: nums = [2,7,11,15], target = 9\nOutput: [0,1]', constraints: '2 <= nums.length <= 10⁴\nEach input has exactly one solution.', status: 'Todo' }]
const cls = (...v) => v.filter(Boolean).join(' ')
function readLocal(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }
const clockText = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export default function App() {
  const [problems, setProblems] = useState(() => { try { return JSON.parse(localStorage.getItem('vault-problems')) || initial } catch { return initial } })
  const [problemsLoaded, setProblemsLoaded] = useState(false)
  const [serverProblemsLoaded, setServerProblemsLoaded] = useState(false)
  const [problemLoadError, setProblemLoadError] = useState('')
  const [problemLoadAttempt, setProblemLoadAttempt] = useState(0)
  const [codes, setCodes] = useState(() => { try { return JSON.parse(localStorage.getItem('vault-codes')) || {} } catch { return {} } })
  const [session, setSession] = useState(() => readLocal('vault-session', null))
  const [sessionSummary, setSessionSummary] = useState(() => readLocal('vault-session-summary', null))
  const [activeId, setActiveId] = useState(() => { const saved = readLocal('vault-session', null); return saved?.ids?.[saved.index] || null })
  const [language, setLanguage] = useState('Java')
  const [todayIds, setTodayIds] = useState(() => { try { return JSON.parse(localStorage.getItem('vault-today')) || [] } catch { return [] } })
  const [todayMinutes, setTodayMinutes] = useState('30')
  const [randomCount, setRandomCount] = useState('3')
  const [randomMinutes, setRandomMinutes] = useState('30')
  const [clockNow, setClockNow] = useState(Date.now())
  const [query, setQuery] = useState('')
  const [lookupNumber, setLookupNumber] = useState('')
  const [lookupBusy, setLookupBusy] = useState(false)
  const [filter, setFilter] = useState('All')
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ number: '', title: '', difficulty: 'Easy', description: '', examples: '', constraints: '' })
  const [result, setResult] = useState(null)
  const [hint, setHint] = useState('')
  const [hintLevel, setHintLevel] = useState(0)
  const [busy, setBusy] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const autoEvaluationStarted = useRef(false)
  const [toast, setToast] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isRotated, setIsRotated] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const active = problems.find(p => p.id === activeId)
  const key = active ? `${active.id}-${language}` : ''
  const code = codes[key] ?? active?.starters?.[language] ?? starters[language]
  const remainingSeconds = session ? Math.max(0, Math.ceil((session.deadline - clockNow) / 1000)) : 0
  const sessionPercent = sessionSummary ? Math.round(sessionSummary.correct / Math.max(1, sessionSummary.total) * 100) : 0
  const sessionGreeting = sessionPercent === 100 ? 'Excellent work!' : sessionPercent >= 80 ? 'Great job!' : sessionPercent >= 60 ? 'Nice effort!' : 'Keep practicing!'

  useEffect(() => localStorage.setItem('vault-problems', JSON.stringify(problems)), [problems])
  useEffect(() => localStorage.setItem('vault-codes', JSON.stringify(codes)), [codes])
  useEffect(() => localStorage.setItem('vault-today', JSON.stringify(todayIds)), [todayIds])
  useEffect(() => { if (session) localStorage.setItem('vault-session', JSON.stringify(session)); else localStorage.removeItem('vault-session') }, [session])
  useEffect(() => { if (sessionSummary) localStorage.setItem('vault-session-summary', JSON.stringify(sessionSummary)); else localStorage.removeItem('vault-session-summary') }, [sessionSummary])
  useEffect(() => {
    let cancelled = false
    apiFetch('/auth/session').then(response => response.json()).then(data => {
      if (!cancelled) {
        setAuthenticated(Boolean(data.authenticated))
      }
    }).catch(() => {
      if (!cancelled) setAuthError('Cannot reach the backend. Start the server, then try again.')
    }).finally(() => { if (!cancelled) setAuthReady(true) })
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (!session) return
    const timer = setInterval(() => setClockNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [session])
  useEffect(() => {
    if (!authenticated) {
      setServerProblemsLoaded(false)
      setProblemsLoaded(false)
      return
    }
    let cancelled = false
    setProblemLoadError('')
    async function loadProblems() {
      try {
        const response = await apiFetch('/problems')
        const saved = await response.json()
        if (!response.ok || !Array.isArray(saved)) {
          const diagnostic = saved.diagnostic ? ` (${saved.diagnostic.storage}, ${saved.diagnostic.code})` : ''
          throw new Error(`${saved.error || 'Could not load saved problems.'}${diagnostic}`)
        }
        // The server owns the shared list. Merging this browser's local cache here
        // would make each browser display a different list and push it back upstream.
        if (!cancelled) setProblems(saved)
        if (!cancelled) setServerProblemsLoaded(true)
      } catch (err) {
        if (!cancelled) setProblemLoadError(err.message || 'Could not load the shared programme list.')
      } finally {
        if (!cancelled) setProblemsLoaded(true)
      }
    }
    loadProblems()
    return () => { cancelled = true }
  }, [authenticated, problemLoadAttempt])
  useEffect(() => {
    if (!authenticated || !problemsLoaded || !serverProblemsLoaded) return
    apiFetch('/problems', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problems })
    }).then(async response => {
      if (!response.ok) {
        const data = await response.json()
        const diagnostic = data.diagnostic ? ` (${data.diagnostic.storage}, ${data.diagnostic.code})` : ''
        throw new Error(`${data.error || 'Could not save problems to the server.'}${diagnostic}`)
      }
    }).catch(err => setToast(`Problem list is only saved in this browser: ${err.message}`))
  }, [problems, problemsLoaded, serverProblemsLoaded, authenticated])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t) } }, [toast])
  useEffect(() => {
    function syncFullscreenState() {
      setIsFullscreen(Boolean(document.fullscreenElement))
      setFullscreenError('')
    }
    document.addEventListener('fullscreenchange', syncFullscreenState)
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState)
  }, [])
  useEffect(() => {
    function handleFullscreenShortcut(event) {
      if (event.key.toLowerCase() !== 'f' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return
      if ((!active || sessionSummary) && !document.fullscreenElement) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      toggleFullscreen()
    }
    document.addEventListener('keydown', handleFullscreenShortcut)
    return () => document.removeEventListener('keydown', handleFullscreenShortcut)
  }, [active, sessionSummary])

  const visible = useMemo(() => problems.filter(p => {
    const q = query.toLowerCase()
    return (!q || `${p.number} ${p.title} ${(p.topics || []).join(' ')}`.toLowerCase().includes(q)) && (filter === 'All' || p.difficulty === filter)
  }), [problems, query, filter])

  function open(p) {
    setActiveId(p.id)
    setCodes(old => Object.fromEntries(Object.entries(old).filter(([draftKey]) => !draftKey.startsWith(`${p.id}-`))))
    setResult(null); setHint(''); setHintLevel(0)
  }
  async function toggleFullscreen() {
    setFullscreenError('')
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen()
      } else {
        throw new Error('Fullscreen mode is not supported by this browser.')
      }
    } catch (error) {
      setFullscreenError(error.message || 'Could not change fullscreen mode.')
    }
  }
  function toggleToday(id) {
    setTodayIds(old => old.includes(id) ? old.filter(item => item !== id) : [...old, id])
  }
  function startToday() {
    const ids = todayIds.filter(id => problems.some(p => p.id === id))
    startSession(ids, todayMinutes, 'selected')
  }
  function startRandom() {
    const count = Number(randomCount)
    if (problems.length < count) {
      setToast(`Add at least ${count} problems before starting random practice.`)
      return
    }
    const shuffled = [...problems]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    startSession(shuffled.slice(0, count).map(p => p.id), randomMinutes, 'random')
  }
  function startSession(ids, requestedMinutes, mode) {
    const first = problems.find(p => p.id === ids[0])
    if (!first) return
    const minutes = Math.min(240, Math.max(1, Number(requestedMinutes) || 30))
    const startedAt = Date.now()
    autoEvaluationStarted.current = false
    setSessionSummary(null)
    setClockNow(startedAt)
    const originalStatuses = Object.fromEntries(ids.map(id => {
      const problem = problems.find(p => p.id === id)
      return [id, problem?.status || 'Todo']
    }))
    setSession({ ids, index: 0, deadline: startedAt + minutes * 60_000, outcomes: {}, mode, originalStatuses })
    open(first)
  }
  function completeSession(currentSession, outcomes, message) {
    const correct = currentSession.ids.filter(id => outcomes[id] === 'correct').length
    setSessionSummary({ ids: currentSession.ids, outcomes, correct, total: currentSession.ids.length })
    setSession(null)
    setActiveId(null)
    setResult(null)
    if (currentSession.mode === 'selected') setTodayIds(old => old.filter(id => !currentSession.ids.includes(id)))
    setToast(message || `Session complete: ${correct}/${currentSession.ids.length} correct (${Math.round(correct / currentSession.ids.length * 100)}%).`)
  }
  function advanceSession(currentSession, problemId, outcome) {
    const outcomes = { ...currentSession.outcomes, [problemId]: outcome }
    const nextIndex = currentSession.index + 1
    if (nextIndex >= currentSession.ids.length) {
      completeSession(currentSession, outcomes)
      return
    }
    const next = problems.find(p => p.id === currentSession.ids[nextIndex])
    if (!next) {
      completeSession(currentSession, outcomes, 'Session ended because a selected problem is no longer in your list.')
      return
    }
    setSession({ ...currentSession, index: nextIndex, outcomes })
    open(next)
  }
  function skipCurrent() {
    if (!session || !active || busy) return
    advanceSession(session, active.id, 'skipped')
  }
  async function quitApp() {
    const ids = new Set(session?.ids || [])
    try { await apiFetch('/auth/logout', { method: 'POST' }) } catch { /* Lock the UI even if the backend cannot be reached. */ }
    if (session) setProblems(current => current.map(p => ids.has(p.id) ? { ...p, status: session.originalStatuses?.[p.id] || 'Todo' } : p))
    setCodes({})
    setTodayIds([])
    setSession(null)
    setSessionSummary(null)
    setActiveId(null)
    setResult(null); setHint(''); setHintLevel(0)
    autoEvaluationStarted.current = false
    setAuthenticated(false)
  }
  function addProblem(e) {
    e.preventDefault()
    if (!form.number.trim() || !form.title.trim()) return
    if (problems.some(p => String(p.number) === form.number.trim())) { setToast('This problem number is already in your list.'); return }
    const p = { ...form, id: `custom-${Date.now()}`, number: Number(form.number) || form.number, topics: [], status: 'Todo' }
    setProblems(old => [p, ...old]); setShowAdd(false); setForm({ number: '', title: '', difficulty: 'Easy', description: '', examples: '', constraints: '' }); open(p); setToast('Problem added.')
  }
  async function lookupProblem(e) {
    e.preventDefault()
    const number = lookupNumber.trim()
    if (!/^\d+$/.test(number)) { setToast('Enter a valid LeetCode problem number.'); return }
    const existing = problems.find(p => String(p.number) === number)
    if (existing) { setToast(`Problem #${number} is already in your list.`); setLookupNumber(''); return }
    setLookupBusy(true)
    try {
      const r = await apiFetch('/problems/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number }) })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Could not find that problem.')
      const p = { ...data, id: `lc-${data.number}`, status: 'Todo' }
      setProblems(old => [p, ...old])
      setLookupNumber('')
      setToast(`Added #${p.number} ${p.title} to your list.`)
    } catch (err) { setToast(err.message) }
    finally { setLookupBusy(false) }
  }
  function saveCode(value) { setCodes(old => ({ ...old, [key]: value })) }
  async function requestHint() {
    setBusy(true)
    try {
      const r = await apiFetch('/ai/hint', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problem: active, level: hintLevel + 1 }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Hint request failed')
      setHint(d.hint); setHintLevel(n => n + 1)
    } catch (e) { setHint(`${e.message}. Check backend and OpenAI API configuration.`) }
    finally { setBusy(false) }
  }
  async function review({ automatic = false } = {}) {
    const reviewedProblem = active
    const reviewSession = session
    setBusy(true)
    try {
      const r = await apiFetch('/ai/evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problem: reviewedProblem, code, language }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Review failed')
      setResult({ verdict: d.verdict, explanation: d.explanation })
      if (d.verdict === 'correct' && reviewedProblem) {
        setProblems(current => current.map(p => p.id === reviewedProblem.id ? { ...p, status: 'Solved' } : p))
      }
      if (automatic && reviewSession && reviewedProblem) {
        completeSession(reviewSession, { ...reviewSession.outcomes, [reviewedProblem.id]: d.verdict === 'correct' ? 'correct' : 'retry' }, 'Time is up. Your code was checked and the session score is ready.')
      } else if (d.verdict === 'correct' && reviewSession && reviewedProblem?.id === reviewSession.ids[reviewSession.index]) {
        setToast('Correct! Moving to the next selected problem.')
        advanceSession(reviewSession, reviewedProblem.id, 'correct')
      }
    } catch (e) {
      if (automatic && reviewSession) completeSession(reviewSession, { ...reviewSession.outcomes, ...(reviewedProblem ? { [reviewedProblem.id]: 'retry' } : {}) }, `Time is up, but the AI check failed: ${e.message}`)
      else setToast(e.message)
    } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!authenticated || !session || remainingSeconds > 0 || busy || !problemsLoaded) return
    if (autoEvaluationStarted.current) return
    autoEvaluationStarted.current = true
    if (active) review({ automatic: true })
    else completeSession(session, session.outcomes, 'Time is up. Your session score is ready.')
  }, [authenticated, session, remainingSeconds, busy, problemsLoaded, activeId])
  async function login(e) {
    e.preventDefault()
    setAuthBusy(true); setAuthError('')
    try {
      const response = await apiFetch('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) })
      const data = await readApiJson(response)
      if (!response.ok) throw new Error(data.error || 'Could not unlock Procode AI.')
      setAuthenticated(true)
      setPassword('')
    } catch (err) { setAuthError(err.message) }
    finally { setAuthBusy(false) }
  }
  function remove(id) { setProblems(old => old.filter(p => p.id !== id)); setTodayIds(old => old.filter(item => item !== id)); if (activeId === id) setActiveId(null) }

  if (!authReady) return <div className="grid min-h-screen place-items-center bg-[#090d18] text-sm text-slate-400">Loading Procode AI…</div>
  if (!authenticated) return <div className="grid min-h-screen place-items-center bg-[#090d18] px-4 text-slate-100">
    <form onSubmit={login} className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#101827] p-7 shadow-2xl">
      <div className="mb-6 flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-500/20 text-indigo-300"><Code2 size={22}/></div>
        <div><h1 className="text-xl font-bold">Procode <span className="text-indigo-300">AI</span></h1><p className="mt-1 text-xs text-slate-500">Enter your password to continue</p></div>
      </div>
      <label className="block text-xs font-medium text-slate-400">
        Password
        <span className="relative mt-2 block">
          <input autoFocus type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#090d18] px-4 py-3 pr-12 text-sm text-white outline-none focus:border-indigo-400" />
          <button type="button" onClick={() => setShowPassword(visible => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute inset-y-0 right-0 inline-flex items-center px-4 text-slate-400 hover:text-white">
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </span>
      </label>
      {authError && <p role="alert" className="mt-3 text-sm text-rose-300">{authError}</p>}
      <button disabled={authBusy || !password} className="mt-5 w-full rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50">{authBusy ? 'Unlocking…' : 'Unlock app'}</button>
    </form>
  </div>
  if (authenticated && !problemsLoaded) return <div className="grid min-h-screen place-items-center bg-[#090d18] text-sm text-slate-400">Loading saved programmes…</div>
  if (authenticated && !serverProblemsLoaded) return <div className="grid min-h-screen place-items-center bg-[#090d18] px-4 text-slate-100"><div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101827] p-6"><h1 className="text-lg font-semibold">Couldn’t load saved programmes</h1><p role="alert" className="mt-2 text-sm text-slate-400">{problemLoadError || 'The backend did not return the shared programme list.'}</p><button onClick={() => { setProblemsLoaded(false); setProblemLoadAttempt(n => n + 1) }} className="mt-5 rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400">Retry</button></div></div>

  return <div className="min-h-screen bg-[#090d18] text-slate-100">
    <div className={cls('app-rotate-target', isRotated && 'app-rotated')}>
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0c1220]/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1450px] items-center justify-between px-4 sm:px-6">
        <button onClick={() => { if (!session) setActiveId(null) }} className="flex items-center gap-2.5 text-left">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/20 text-indigo-300"><Code2 size={20}/></div>
          <div><div className="font-bold">Procode <span className="text-indigo-300">AI</span></div><div className="text-[10px] tracking-[.2em] text-slate-500">YOUR DSA WORKSPACE</div></div>
        </button>
        <div className="flex items-center gap-2"><button disabled={busy} onClick={quitApp} className="rounded-lg border border-rose-400/20 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-400/10 disabled:opacity-40">Quit app</button><span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-300">MVP</span></div>
      </div>
    </header>

    <main className="mx-auto max-w-[1450px] px-4 py-5 sm:px-6 sm:py-7">
      {sessionSummary ? <>
        <section className="mx-auto max-w-3xl rounded-3xl border border-indigo-400/20 bg-[#101827] p-6 text-center shadow-2xl sm:p-10">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-indigo-400/10 text-indigo-200"><Sparkles size={30}/></div>
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-indigo-300">{sessionSummary.mode === 'random' ? 'Random practice complete' : 'Today’s practice complete'}</p>
          <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{sessionGreeting}</h1>
          <p className="mt-3 text-slate-400">You got <span className="font-semibold text-white">{sessionSummary.correct} of {sessionSummary.total}</span> problems correct.</p>
          <div className="mx-auto my-7 grid h-36 w-36 place-items-center rounded-full border-8 border-indigo-400/30 bg-indigo-400/5"><span className="text-4xl font-bold text-indigo-200">{sessionPercent}%</span></div>
          <div className="mb-7 flex flex-wrap justify-center gap-2">{sessionSummary.ids.map(id => { const p = problems.find(problem => problem.id === id); const outcome = sessionSummary.outcomes[id]; return <span key={id} className={cls('rounded-full px-3 py-1.5 text-xs', outcome === 'correct' ? 'bg-emerald-400/10 text-emerald-300' : outcome === 'skipped' ? 'bg-amber-400/10 text-amber-300' : 'bg-rose-400/10 text-rose-300')}>{p?.title || 'Problem'}: {outcome === 'correct' ? 'Correct' : outcome === 'skipped' ? 'Skipped' : outcome === 'retry' ? 'Needs work' : 'Not completed'}</span> })}</div>
          <button onClick={() => setSessionSummary(null)} className="rounded-xl bg-indigo-500 px-6 py-3 text-sm font-bold hover:bg-indigo-400">Return to home</button>
        </section>
      </> : !active ? <>
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-indigo-300">Personal coding library</p><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Your problems, <span className="text-slate-500">your progress.</span></h1><p className="mt-2 text-sm text-slate-400">Save a problem, open its workspace, and solve it in your preferred language.</p></div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={lookupProblem} className="flex gap-2">
              <input aria-label="LeetCode problem number" inputMode="numeric" value={lookupNumber} onChange={e => setLookupNumber(e.target.value)} placeholder="Add LeetCode number, e.g. 1" className="w-56 rounded-xl border border-white/10 bg-[#101827] px-3 py-3 text-sm outline-none focus:border-indigo-400" />
              <button disabled={lookupBusy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold hover:bg-indigo-400 disabled:opacity-50"><Plus size={17}/>{lookupBusy ? 'Adding...' : 'Add to list'}</button>
            </form>
            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#101827] px-3 text-xs text-slate-400">Selected time
              <input type="number" min="1" max="240" value={todayMinutes} onChange={e => setTodayMinutes(e.target.value)} className="w-14 bg-transparent py-3 text-sm text-white outline-none" aria-label="Practice time in minutes" /> min
            </label>
            <button onClick={startToday} disabled={!todayIds.length} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/15 disabled:opacity-40"><Check size={17}/>Start today ({todayIds.length})</button>
          </div>
        </div>
        <section className="mb-6 rounded-2xl border border-indigo-400/15 bg-indigo-400/5 p-4 sm:p-5"><div className="mb-3"><h2 className="font-semibold">Random practice</h2><p className="mt-1 text-xs text-slate-400">Choose how many problems and how much time. We’ll pick a different set from your library each session.</p></div><div className="flex flex-wrap items-end gap-3"><label className="text-xs text-slate-400">Problems<select value={randomCount} onChange={e => setRandomCount(e.target.value)} className="mt-1 block rounded-lg border border-white/10 bg-[#090d18] px-3 py-2.5 text-sm text-white"><option value="3">3 problems</option><option value="4">4 problems</option><option value="5">5 problems</option></select></label><label className="text-xs text-slate-400">Time limit (minutes)<input type="number" min="1" max="240" value={randomMinutes} onChange={e => setRandomMinutes(e.target.value)} className="mt-1 block w-28 rounded-lg border border-white/10 bg-[#090d18] px-3 py-2.5 text-sm text-white outline-none" /></label><button onClick={startRandom} disabled={problems.length < Number(randomCount)} title={problems.length < Number(randomCount) ? `Add ${Number(randomCount) - problems.length} more problems first` : 'Start random practice'} className="rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-40">Start random practice</button><span className="ml-auto text-sm font-medium text-slate-300">{problems.length} total problems</span></div></section>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search title, number or topic..." className="w-full rounded-xl border border-white/10 bg-[#101827] py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-400"/></div>
          <div className="flex items-center gap-2"><Filter size={16} className="text-slate-500"/><select value={filter} onChange={e => setFilter(e.target.value)} className="flex-1 rounded-xl border border-white/10 bg-[#101827] px-3 py-3 text-sm sm:flex-none"><option>All</option><option>Easy</option><option>Medium</option><option>Hard</option></select></div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#101827]">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-4"><div className="font-semibold">Problem library <span className="ml-2 text-xs font-normal text-slate-500">{visible.length} problems · {todayIds.length} selected for today</span></div></div>
          {visible.length ? <div className="divide-y divide-white/5">{visible.map((p, index) => <div key={p.id} className="flex items-center gap-2 px-3 py-4 hover:bg-white/[.025] sm:gap-3 sm:px-4">
            <button onClick={() => open(p)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-sm font-semibold text-slate-300">{index + 1}</div><div className="min-w-0"><div className="truncate font-medium">{p.title}</div><div className="mt-1 text-xs text-slate-500">LeetCode #{p.number}</div><div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500"><span>{(p.topics || []).join(' · ') || 'No topics yet'}</span><span>·</span><span className={p.difficulty === 'Easy' ? 'text-emerald-400' : p.difficulty === 'Medium' ? 'text-amber-300' : 'text-rose-400'}>{p.difficulty}</span></div></div></button>
            <button onClick={() => toggleToday(p.id)} aria-label={todayIds.includes(p.id) ? 'Remove from today’s practice' : 'Select for today’s practice'} aria-pressed={todayIds.includes(p.id)} title={todayIds.includes(p.id) ? 'Selected for today' : 'Select for today'} className={cls('grid h-9 w-9 shrink-0 place-items-center rounded-lg', todayIds.includes(p.id) ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/5 text-slate-600 hover:text-emerald-300')}><Check size={17}/></button><button onClick={() => remove(p.id)} aria-label="Delete problem" className="rounded-lg p-2 text-slate-600 hover:text-rose-300"><Trash2 size={16}/></button><button onClick={() => open(p)} className="rounded-lg bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-300">Open</button>
          </div>)}</div> : <div className="p-10 text-center text-sm text-slate-500">No problems yet. Add your first one.</div>}
        </div>
        <p className="mt-4 text-center text-xs text-slate-600">Problems are saved on the server. Today’s selection is saved in this browser.</p>
      </> : <>
        <div className="mb-4 flex items-center justify-between"><button onClick={() => { if (session) return; setActiveId(null) }} disabled={!!session} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white disabled:opacity-40"><ArrowLeft size={17}/> Problem library</button><span className="text-xs text-slate-500">Problem #{active.number}</span></div>
        {session && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/5 px-4 py-3"><div><span className="text-xs text-slate-400">Time remaining</span><div className={cls('font-mono text-xl font-bold', remainingSeconds <= 60 ? 'text-rose-300' : 'text-amber-200')}>{clockText(remainingSeconds)}</div></div><span className="text-sm text-slate-400">Problem {session.index + 1} of {session.ids.length}</span><button disabled={busy} onClick={skipCurrent} className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-40">Skip problem</button></div>}
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,.8fr)_minmax(0,1.2fr)]">
          <section className="rounded-2xl border border-white/10 bg-[#101827]">
            <div className="border-b border-white/10 p-4">
              <div className="mb-2 flex items-center gap-2"><span className="text-xs text-slate-500">#{active.number}</span><span className={cls('rounded-full px-2 py-1 text-[10px]', active.difficulty === 'Easy' ? 'bg-emerald-400/10 text-emerald-300' : active.difficulty === 'Medium' ? 'bg-amber-400/10 text-amber-300' : 'bg-rose-400/10 text-rose-300')}>{active.difficulty}</span></div>
              <h2 className="text-xl font-bold">{active.title}</h2>
              <div className="mt-2 flex flex-wrap gap-2">{(active.topics || []).map(t => <span key={t} className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-slate-400">{t}</span>)}</div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setIsRotated(rotated => !rotated)} aria-label="Rotate page 180 degrees" aria-pressed={isRotated} className="mobile-rotate-button inline-flex items-center gap-2 rounded-lg border border-indigo-300/30 bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400">
                  <RotateCw size={15} aria-hidden="true" /> Rotate
                </button>
                <button type="button" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'} aria-keyshortcuts="F" aria-pressed={isFullscreen} title="Toggle fullscreen (F)" className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                  {isFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
                  {isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
                </button>
              </div>
              {isFullscreen && <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-medium text-emerald-200">Fullscreen mode active. Press F outside the editor or select Exit fullscreen to leave.</p>}
              {fullscreenError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">{fullscreenError}</p>}
            </div>
            <div className="space-y-5 p-4"><div><h3 className="mb-2 text-sm font-semibold">Description</h3><p className="whitespace-pre-wrap text-sm leading-6 text-slate-400">{active.description}</p></div>{active.examples && <div><h3 className="mb-2 text-sm font-semibold">Examples</h3><pre className="whitespace-pre-wrap rounded-xl bg-[#090d18] p-3 text-xs leading-5 text-slate-400">{active.examples}</pre></div>}{active.constraints && <div><h3 className="mb-2 text-sm font-semibold">Constraints</h3><p className="whitespace-pre-wrap text-xs leading-5 text-slate-400">{active.constraints}</p></div>}
              <div className="rounded-xl border border-indigo-400/15 bg-indigo-400/5 p-3"><div className="mb-2 flex items-center gap-2 text-sm font-semibold text-indigo-200"><Lightbulb size={16}/> AI Hint</div>{hint ? <p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{hint}</p> : <p className="mb-3 text-xs text-slate-500">Hints are hidden until you request one. Try independently first.</p>}<button disabled={busy || hintLevel >= 3} onClick={requestHint} className="rounded-lg border border-indigo-300/20 px-3 py-2 text-xs font-semibold text-indigo-200 disabled:opacity-40">{hint ? 'Reveal next hint' : 'Reveal hint'} · {Math.min(hintLevel + 1, 3)}/3</button></div>
            </div>
          </section>
          <section className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#101827]">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-3 sm:px-4"><div className="flex items-center gap-2 text-sm font-semibold"><Code2 size={16} className="text-indigo-300"/> Code workspace</div><select value={language} onChange={e => setLanguage(e.target.value)} className="rounded-lg border border-white/10 bg-[#090d18] px-3 py-2 text-xs"><option>Python</option><option>Java</option><option>C#</option></select></div>
            <div className="bg-[#0b1120]"><CodeMirror value={code} height="min(48vh, 480px)" theme="dark" extensions={[languages[language]]} onChange={saveCode} basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true, highlightActiveLine: true }} /></div>
            <div className="border-t border-white/10 p-3"><button disabled={busy} onClick={review} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"><Sparkles size={16}/>{busy ? 'Checking code...' : 'Check my code with AI'}</button></div>
            <div className="border-t border-white/10 p-3 sm:p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">AI verdict</h3><span className="text-[10px] text-slate-500">Reasoned review, no code execution</span></div>{result?.verdict ? <div className={cls('rounded-xl border p-4', result.verdict === 'correct' ? 'border-emerald-400/25 bg-emerald-400/10' : 'border-rose-400/25 bg-rose-400/10')}><div className={cls('mb-2 flex items-center gap-2 font-semibold', result.verdict === 'correct' ? 'text-emerald-300' : 'text-rose-300')}>{result.verdict === 'correct' ? <Check size={17}/> : <X size={17}/>} {result.verdict === 'correct' ? 'Correct' : 'Try again'}</div><p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{result.explanation}</p></div> : <p className="text-xs text-slate-500">Ask AI to check your code against the problem statement.</p>}</div>
          </section>
        </div>
      </>}
    </main>

    {showAdd && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) setShowAdd(false) }}><form onSubmit={addProblem} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#101827] p-5 sm:rounded-2xl"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-bold">Add a problem</h2><p className="mt-1 text-xs text-slate-500">Add the problem details to your personal library.</p></div><button type="button" onClick={() => setShowAdd(false)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5"><X size={18}/></button></div>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-400">LeetCode number<input required value={form.number} onChange={e => setForm({ ...form, number: e.target.value })} placeholder="e.g. 1" className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white outline-none focus:border-indigo-400"/></label><label className="text-xs text-slate-400">Difficulty<select value={form.difficulty} onChange={e => setForm({ ...form, difficulty: e.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white"><option>Easy</option><option>Medium</option><option>Hard</option></select></label></div>
      <label className="mt-3 block text-xs text-slate-400">Problem title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Two Sum" className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white outline-none focus:border-indigo-400"/></label>
      <label className="mt-3 block text-xs text-slate-400">Problem statement<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={4} placeholder="Paste the problem statement..." className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white outline-none focus:border-indigo-400"/></label>
      <label className="mt-3 block text-xs text-slate-400">Examples<textarea value={form.examples} onChange={e => setForm({ ...form, examples: e.target.value })} rows={2} placeholder="Input and expected output..." className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white outline-none focus:border-indigo-400"/></label>
      <label className="mt-3 block text-xs text-slate-400">Constraints<textarea value={form.constraints} onChange={e => setForm({ ...form, constraints: e.target.value })} rows={2} placeholder="Problem constraints..." className="mt-2 w-full rounded-lg border border-white/10 bg-[#090d18] p-3 text-sm text-white outline-none focus:border-indigo-400"/></label>
      <button className="mt-5 w-full rounded-xl bg-indigo-500 px-4 py-3 text-sm font-bold hover:bg-indigo-400">Add to my programmes</button>
    </form></div>}
    {toast && <div className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl border border-white/10 bg-[#202b40] px-4 py-3 text-sm shadow-xl lg:bottom-6">{toast}</div>}
    </div>
  </div>
}

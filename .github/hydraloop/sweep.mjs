#!/usr/bin/env node
// HydraLoop sweep (stand-in for `hydraloop sweep`, task story 5.11).
// Restarts a chain that stopped with no reason: it adds loop-go once and
// says why in a comment. It never restarts a chain that a run stopped on
// purpose (stop, needs-ask, verify-failed), and it tries only once in a row.
//
// Env: GITHUB_REPOSITORY, GITHUB_TOKEN, optional PLANNING_TOKEN (used to add
// the label, so it counts as Son's action), SWEEP_DRY_RUN=1, GITHUB_API_URL.
import fs from 'node:fs'

const API = process.env.GITHUB_API_URL || 'https://api.github.com'
const R = process.env.GITHUB_REPOSITORY
const READ_TOKEN = process.env.GITHUB_TOKEN || process.env.PLANNING_TOKEN
const LABEL_TOKEN = process.env.PLANNING_TOKEN || process.env.GITHUB_TOKEN
const DRY = process.env.SWEEP_DRY_RUN === '1'
const NOW = Date.now()
const MARKER = /<!-- hydraloop:([a-z-]+) run=(\S+?)(?: reason=([a-z-]+))? -->/g
const HAS_MARKER = /<!-- hydraloop:/

async function gh(method, path, body, token = READ_TOKEN) {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'hydraloop-sweep',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const txt = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${txt.slice(0, 300)}`)
  return txt ? JSON.parse(txt) : null
}
const get = (p) => gh('GET', p)
async function all(p) {
  const out = []
  for (let page = 1; page <= 10; page++) {
    const rows = await get(`${p}${p.includes('?') ? '&' : '?'}per_page=100&page=${page}`)
    const list = Array.isArray(rows) ? rows : rows.items
    out.push(...list)
    if (list.length < 100) break
  }
  return out
}

function config() {
  const text = fs.existsSync('hydraloop.yaml') ? fs.readFileSync('hydraloop.yaml', 'utf8') : ''
  const num = (k, d) => Number((text.match(new RegExp(`^\\s+${k}:\\s*(\\d+)`, 'm')) || [])[1] ?? d)
  return {
    paused: /^paused:\s*true/m.test(text),
    daily: num('daily', 30),
    staleMin: num('stale_lock_minutes', 90),
  }
}

const isTaskBranch = (ref) => /^hl\/\d+-/.test(ref)
const markersOf = (comments) =>
  comments.flatMap((c) =>
    [...(c.body || '').matchAll(MARKER)].map((m) => ({ name: m[1], run: m[2], reason: m[3], at: Date.parse(c.created_at), comment: c })),
  )

function stop(reason) {
  console.log(`No restart: ${reason}`)
  process.exit(0)
}

async function main() {
  if (!R || !READ_TOKEN) throw new Error('set GITHUB_REPOSITORY and GITHUB_TOKEN')
  const cfg = config()
  if (cfg.paused) stop('hydraloop.yaml says paused: true')

  const labeled = await get(`/repos/${R}/issues?labels=loop-go&state=all&per_page=5`)
  if (labeled.length) stop(`loop-go is already on #${labeled[0].number}; a run is starting`)

  // Any marker in the last stale_lock_minutes means a run is alive.
  const since = new Date(NOW - cfg.staleMin * 60_000).toISOString()
  const recent = markersOf(await all(`/repos/${R}/issues/comments?since=${since}`))
  const live = recent.find((m) => m.name !== 'sweep' && m.at > NOW - cfg.staleMin * 60_000)
  if (live) stop(`a run wrote ${live.name} ${Math.round((NOW - live.at) / 60000)} min ago`)

  const pulls = await all(`/repos/${R}/pulls?state=all&sort=updated&direction=desc`)
  const taskPulls = pulls.filter((p) => isTaskBranch(p.head.ref))
  const merged = taskPulls.filter((p) => p.merged_at).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))
  const open = taskPulls.filter((p) => p.state === 'open')
  if (!merged.length && !open.length) stop('the chain has not started yet; Son starts the first run')

  // Markers on the open task PRs and the newest merged ones.
  const watched = [...open, ...merged.slice(0, 10)]
  const markers = []
  const answeredPrs = []
  for (const p of watched) {
    const comments = await all(`/repos/${R}/issues/${p.number}/comments`)
    const ms = markersOf(comments).map((m) => ({ ...m, pr: p }))
    markers.push(...ms)
    // An open PR whose newest marker asks Son and has no newer comment from Son waits on him.
    const last = ms.sort((a, b) => b.at - a.at)[0]
    if (p.state === 'open' && last?.name === 'needs-ask') {
      const answered = comments.some((c) => Date.parse(c.created_at) > last.at && !HAS_MARKER.test(c.body || ''))
      if (!answered) stop(`PR #${p.number} waits on Son (Ask Son)`)
      answeredPrs.push(p)
    }
  }
  markers.sort((a, b) => b.at - a.at)
  const end = markers.find((m) => ['landed', 'stop', 'verify-failed'].includes(m.name))
  if (end && end.name !== 'landed') stop(`the chain stopped on purpose (${end.name}${end.reason ? `: ${end.reason}` : ''}) on PR #${end.pr.number}`)
  const lastSweep = markers.find((m) => m.name === 'sweep')
  const lastRun = markers.find((m) => m.name !== 'sweep')
  if (lastSweep && (!lastRun || lastSweep.at > lastRun.at)) stop('the sweep already restarted the chain once and no run has written since; Son must look')

  const day = merged.filter((p) => Date.parse(p.merged_at) > NOW - 86_400_000).length
  if (day >= cfg.daily) stop(`daily limit: ${day} task PRs merged in 24 hours`)

  // Current sprint and its first ready task.
  const ms = (await all(`/repos/${R}/milestones?state=open`)).filter((m) => /^Sprint \d+$/.test(m.title))
  ms.sort((a, b) => Number(a.title.slice(7)) - Number(b.title.slice(7)))
  if (!ms.length) stop('no open sprint milestone')
  const sprint = ms[0]
  const q = encodeURIComponent(`repo:${R} is:issue is:open label:task -label:manual milestone:"${sprint.title}"`)
  const tasks = (await get(`/search/issues?q=${q}&per_page=100`)).items
  if (!tasks.length) stop(`${sprint.title} has no open tasks`)
  const pri = (i) => {
    const l = i.labels.map((x) => x.name)
    const p = ['P0', 'P1', 'P2', 'P3'].findIndex((x) => l.includes(x))
    return (p < 0 ? 2 : p) * 2 + (l.includes('pin') ? 0 : 1)
  }
  tasks.sort((a, b) => pri(a) - pri(b) || a.number - b.number)
  const closed = new Map()
  const isClosed = async (n) => {
    if (!closed.has(n)) closed.set(n, (await get(`/repos/${R}/issues/${n}`)).state === 'closed')
    return closed.get(n)
  }
  // An open task PR that Son answered goes first, as the runbook picks it.
  let next = answeredPrs[0] ? { title: answeredPrs[0].title, number: answeredPrs[0].number } : null
  for (const t of next ? [] : tasks) {
    const needs = ((t.body || '').match(/\*\*Needs:\*\*([^\n]*)/) || [])[1] || ''
    const nums = [...needs.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))
    let ok = true
    for (const n of nums) if (!(await isClosed(n))) ok = false
    if (!ok) continue
    const blockers = await get(`/repos/${R}/issues/${t.number}/dependencies/blocked_by`)
    if (blockers.some((b) => b.state === 'open')) continue
    next = t
    break
  }
  if (!next) stop(`nothing ready in ${sprint.title}`)

  const target = merged[0] || open[0]
  const why = `the chain stopped with no reason. Next ready task: ${next.title} (#${next.number}).`
  console.log(`Restart: ${why} Label goes on PR #${target.number}.`)
  if (DRY) return
  await gh(
    'POST',
    `/repos/${R}/issues/${target.number}/comments`,
    { body: `Sweep: ${why} I added \`loop-go\` to start a run. <!-- hydraloop:sweep run=sweep-${new Date(NOW).toISOString().slice(0, 16)} -->` },
  )
  await gh('POST', `/repos/${R}/issues/${target.number}/labels`, { labels: ['loop-go'] }, LABEL_TOKEN)
}

main().catch((e) => {
  console.error(e.stack || e.message)
  process.exit(1)
})

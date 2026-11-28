#!/usr/bin/env node
// Sync planning/*.yaml to GitHub.
//
//   node scripts/sync.mjs --check            check the YAML files, print totals
//   node scripts/sync.mjs --preview <dir>    write every issue body to <dir> and BACKLOG.md
//   node scripts/sync.mjs                    create what is missing on GitHub
//   node scripts/sync.mjs --update           also rewrite existing issues from the YAML
//   node scripts/sync.mjs --only labels,milestones,releases,issues,project
//   node scripts/sync.mjs --dry-run          read GitHub, print the writes, write nothing
//
// Env: GITHUB_REPOSITORY (owner/name), GITHUB_TOKEN, and PLANNING_TOKEN
// (a personal token with repo and project scopes; needed for the project board).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPlan, sprintTitle } from './model.mjs'
import { body, title, labels, issueType, releaseBody, milestoneDescription, MARKER_RE } from './render.mjs'
import { GitHub } from './github.mjs'
import { syncProject } from './project.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined)
const log = (...a) => console.log(...a)

const LABEL_COLORS = {
  epic: ['5319e7', 'A large body of work: a group of stories'],
  story: ['0e8a16', 'A user story: a group of tasks that gives one result'],
  task: ['fbca04', 'One piece of work a run can take from pick to merge'],
  P0: ['b60205', 'Priority 0: do first'],
  P1: ['d93f0b', 'Priority 1: high'],
  P2: ['fbca04', 'Priority 2: normal (no priority label counts as P2)'],
  P3: ['0e8a16', 'Priority 3: low'],
  'size:small': ['c2e0c6', 'One area; no new route, page or migration; no decision change'],
  'size:feature': ['bfd4f2', 'New behaviour, no new or changed screen'],
  'size:full': ['d4c5f9', 'A new or changed screen, a migration, a new service or a decision change'],
  // Labels the HydraLoop loop itself uses (see the design doc).
  'loop-go': ['1d76db', 'Starts the next HydraLoop run'],
  'found-by-loop': ['c5def5', 'Opened by a HydraLoop run during triage'],
  manual: ['e99695', 'Needs the owner: a live check or a manual step'],
  pin: ['f9d0c4', 'Puts the issue at the top of its priority group'],
}

async function main() {
  const { plan, errors } = loadPlan(ROOT)
  const count = (k) => plan.items.filter((i) => i.kind === k).length
  const points = plan.items.filter((i) => i.kind === 'task').reduce((a, t) => a + (t.points || 0), 0)
  log(`Plan: ${count('epic')} epics, ${count('story')} stories, ${count('task')} tasks, ${points} points, ${plan.sprints.size} sprints, ${plan.releases.size} releases`)
  if (errors.length) {
    log(`\n${errors.length} problem(s):`)
    for (const e of errors) log(`  - ${e}`)
    process.exit(1)
  }
  if (flag('--check')) return

  if (flag('--preview')) {
    const dir = path.resolve(opt('--preview') || 'preview')
    fs.mkdirSync(dir, { recursive: true })
    const nums = new Map()
    for (const it of plan.items) {
      fs.writeFileSync(path.join(dir, `${it.id}.md`), `# ${title(it)}\n\nLabels: ${labels(it).join(', ')}\n\n${body(it, plan, nums)}\n`)
    }
    for (const r of plan.releases.values()) fs.writeFileSync(path.join(dir, `release-${r.version}.md`), releaseBody(r, plan, nums))
    fs.writeFileSync(path.join(ROOT, 'BACKLOG.md'), overview(plan))
    log(`Wrote ${plan.items.length} bodies to ${dir} and planning/BACKLOG.md`)
    return
  }

  const repo = process.env.GITHUB_REPOSITORY
  if (!repo) throw new Error('set GITHUB_REPOSITORY=owner/name')
  const token = process.env.PLANNING_TOKEN || process.env.GITHUB_TOKEN
  const gh = new GitHub({ token, log, dryRun: flag('--dry-run') })
  const only = new Set((opt('--only') || 'labels,milestones,issues,releases,project').split(','))
  const R = `/repos/${repo}`

  if (only.has('labels')) await syncLabels(gh, R, plan)
  const milestones = only.has('milestones') || only.has('issues') ? await syncMilestones(gh, R, plan, only.has('milestones')) : new Map()
  let issues = new Map()
  if (only.has('issues')) issues = await syncIssues(gh, R, plan, milestones, flag('--update'))
  if (only.has('releases')) await syncReleases(gh, R, plan, issues.size ? issues : await findIssues(gh, R))
  if (only.has('project')) {
    if (!process.env.PLANNING_TOKEN) {
      log('\nProject board: skipped. Add a PLANNING_TOKEN secret (classic token with repo and project scopes) and run again.')
    } else {
      await syncProject(gh, repo, plan, issues.size ? issues : await findIssues(gh, R), log)
    }
  }
  log(`\nDone. ${gh.writeCount} write requests.`)
}

async function syncLabels(gh, R, plan) {
  log('\nLabels')
  const want = { ...LABEL_COLORS }
  for (const [a, d] of Object.entries(plan.areas)) want[`area:${a}`] = ['c5def5', d]
  for (const r of plan.releases.values()) want[`release:${r.version}`] = ['bfdadc', `${r.version} - ${r.name}`]
  const have = new Map((await gh.paginate(`${R}/labels`)).map((l) => [l.name, l]))
  for (const [name, [color, description]] of Object.entries(want)) {
    const l = have.get(name)
    if (!l) {
      await gh.post(`${R}/labels`, { name, color, description })
      log(`  + ${name}`)
    } else if (l.color !== color || (l.description || '') !== description) {
      await gh.patch(`${R}/labels/${encodeURIComponent(name)}`, { color, description })
      log(`  ~ ${name}`)
    }
  }
}

async function syncMilestones(gh, R, plan, write) {
  log('\nSprints (milestones)')
  const have = new Map((await gh.paginate(`${R}/milestones?state=all`)).map((m) => [m.title, m]))
  const out = new Map()
  for (const s of plan.sprints.values()) {
    const t = sprintTitle(s.number)
    const description = milestoneDescription(plan, s)
    const due_on = `${String(s.end).slice(0, 10)}T23:59:59Z`
    let m = have.get(t)
    if (!m && write) {
      m = await gh.post(`${R}/milestones`, { title: t, description, due_on })
      log(`  + ${t}`)
    } else if (m && write && (m.description !== description || String(m.due_on).slice(0, 10) !== due_on.slice(0, 10))) {
      m = await gh.patch(`${R}/milestones/${m.number}`, { description, due_on })
      log(`  ~ ${t}`)
    }
    if (m?.number) out.set(s.number, m.number)
  }
  return out
}

// Map of plan id -> { number, id, node_id, body, title, labels, milestone }
async function findIssues(gh, R) {
  const all = await gh.paginate(`${R}/issues?state=all`)
  const out = new Map()
  for (const i of all) {
    if (i.pull_request) continue
    const m = (i.body || '').match(MARKER_RE)
    if (m && !out.has(m[1])) out.set(m[1], i)
  }
  return out
}

async function syncIssues(gh, R, plan, milestones, update) {
  log('\nIssues')
  const issues = await findIssues(gh, R)
  const nums = new Map([...issues].map(([k, v]) => [k, v.number]))
  const created = new Set()
  let useType = process.env.PLANNING_ISSUE_TYPES !== 'off'

  for (const it of plan.items) {
    const want = {
      title: title(it),
      body: body(it, plan, nums),
      labels: labels(it),
      milestone: it.kind === 'epic' ? null : milestones.get(it.sprint) ?? null,
    }
    const have = issues.get(it.id)
    if (!have) {
      let res
      try {
        res = await gh.post(`${R}/issues`, { ...want, ...(useType ? { type: issueType(it) } : {}) })
      } catch (e) {
        if (useType && [400, 403, 404, 422].includes(e.status)) {
          log(`  issue types not available here (${e.status}); creating without a type`)
          useType = false
          res = await gh.post(`${R}/issues`, want)
        } else throw e
      }
      if (gh.dryRun) res = { number: -1, id: -1, node_id: '', body: want.body }
      issues.set(it.id, res)
      nums.set(it.id, res.number)
      created.add(it.id)
      log(`  + #${res.number} ${want.title}`)
    } else if (update) {
      const curLabels = (have.labels || []).map((l) => l.name)
      const extra = curLabels.filter((l) => !want.labels.includes(l) && !isPlanLabel(l))
      const patch = {}
      if (have.title !== want.title) patch.title = want.title
      if ((have.body || '') !== want.body) patch.body = want.body
      const mergedLabels = [...want.labels, ...extra]
      if (mergedLabels.sort().join() !== curLabels.sort().join()) patch.labels = mergedLabels
      if ((have.milestone?.number ?? null) !== want.milestone) patch.milestone = want.milestone
      if (Object.keys(patch).length) {
        issues.set(it.id, { ...have, ...(await gh.patch(`${R}/issues/${have.number}`, patch)) })
        log(`  ~ #${have.number} ${want.title} (${Object.keys(patch).join(', ')})`)
      }
    }
  }

  log('\nSub-issues (epic > story > task)')
  for (const it of plan.items) {
    if (!it.children?.length || gh.dryRun) continue
    const parent = issues.get(it.id)
    const fresh = it.children.every((c) => created.has(c.id))
    const linked = fresh ? new Set() : new Set((await gh.paginate(`${R}/issues/${parent.number}/sub_issues`)).map((s) => s.id))
    for (const c of it.children) {
      const child = issues.get(c.id)
      if (linked.has(child.id)) continue
      await gh.post(`${R}/issues/${parent.number}/sub_issues`, { sub_issue_id: child.id }, { allow: [422] })
    }
    log(`  ${title(it)}: ${it.children.length} sub-issues`)
  }

  log('\nBlocked-by links (from "needs")')
  let links = 0
  for (const it of plan.items) {
    if (it.kind !== 'task' || !it.needs.length || gh.dryRun) continue
    const me = issues.get(it.id)
    const have = created.has(it.id)
      ? new Set()
      : new Set((await gh.paginate(`${R}/issues/${me.number}/dependencies/blocked_by`)).map((b) => b.id))
    for (const n of it.needs) {
      const dep = issues.get(n)
      if (have.has(dep.id)) continue
      try {
        await gh.post(`${R}/issues/${me.number}/dependencies/blocked_by`, { issue_id: dep.id }, { allow: [422] })
        links++
      } catch (e) {
        log(`  could not link ${it.id} blocked by ${n}: ${e.message}`)
      }
    }
  }
  log(`  ${links} new links`)
  return issues
}

function isPlanLabel(l) {
  return ['epic', 'story', 'task', 'P0', 'P1', 'P2', 'P3'].includes(l) || /^(area|release|size):/.test(l)
}

async function syncReleases(gh, R, plan, issues) {
  log('\nReleases (drafts)')
  const nums = new Map([...issues].map(([k, v]) => [k, v.number]))
  const have = new Map((await gh.paginate(`${R}/releases`)).map((r) => [r.tag_name, r]))
  for (const r of plan.releases.values()) {
    const name = `${r.version} - ${r.name}`
    const b = releaseBody(r, plan, nums)
    const cur = have.get(r.version)
    if (!cur) {
      await gh.post(`${R}/releases`, { tag_name: r.version, name, body: b, draft: true })
      log(`  + ${name} (draft)`)
    } else if (cur.draft && (cur.body !== b || cur.name !== name)) {
      await gh.patch(`${R}/releases/${cur.id}`, { name, body: b })
      log(`  ~ ${name}`)
    }
  }
}

function overview(plan) {
  const lines = [
    '# HydraLoop backlog',
    '',
    'This file is made by `npm run preview` in `planning/`. Do not edit it by hand: edit the YAML files and run the script again.',
    '',
    '## Releases',
    '',
    '| Release | Name | Target | Goal |',
    '| --- | --- | --- | --- |',
    ...[...plan.releases.values()].map((r) => `| ${r.version} | ${r.name} | ${String(r.target).slice(0, 10)} | ${r.goal} |`),
    '',
    '## Sprints',
    '',
    '| Sprint | Dates | Goal | Stories | Tasks | Points |',
    '| --- | --- | --- | --- | --- | --- |',
  ]
  for (const s of plan.sprints.values()) {
    const items = plan.items.filter((i) => i.kind !== 'epic' && i.sprint === s.number)
    const tasks = items.filter((i) => i.kind === 'task')
    lines.push(
      `| ${s.number} | ${String(s.start).slice(0, 10)} to ${String(s.end).slice(0, 10)} | ${s.goal} | ${items.length - tasks.length} | ${tasks.length} | ${tasks.reduce((a, t) => a + t.points, 0)} |`,
    )
  }
  lines.push('', '## Epics, stories and tasks', '')
  for (const e of plan.items.filter((i) => i.kind === 'epic')) {
    lines.push(`### ${e.id} - ${e.src.title} (${e.release}, ${e.priority})`, '', String(e.src.goal).trim(), '')
    for (const s of e.children) {
      lines.push(`- **Story ${s.id} - ${s.src.title}** (Sprint ${s.sprint}, ${s.priority})`)
      for (const t of s.children) {
        lines.push(`  - ${t.id} - ${t.src.title} (${t.size}, ${t.points} pt, ${t.priority}${t.needs.length ? `, needs ${t.needs.join(', ')}` : ''})`)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}

main().catch((e) => {
  console.error(e.stack || e.message)
  process.exit(1)
})

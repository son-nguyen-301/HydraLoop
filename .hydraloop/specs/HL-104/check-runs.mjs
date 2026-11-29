// Reads GitHub REST answers that proofs.sh saved, for HL-104 items 1 and 2.
// It makes no network call.
//
// node check-runs.mjs runs <check-runs.json> <workflow-runs.json> <want>
//   Picks the newest GitHub Actions check run named "check (node 20)" and
//   "check (node 22)". Each must be completed with conclusion <want>, and belong to
//   a workflow run named CI on a pull_request. Prints JOB <id> for each.
// node check-runs.mjs lint <job.json>
//   The first step of the job that failed must be the lint step, and every step
//   before it must have passed.
//
// Prints what it read, then one BAD line with every fault. Exits 1 on any fault.
import fs from 'node:fs'

const NAMES = ['check (node 20)', 'check (node 22)']
const [mode, ...args] = process.argv.slice(2)
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const show = (v) => JSON.stringify(v)
const bad = []

if (mode === 'runs') {
  const [crFile, wrFile, want] = args
  const cr = read(crFile)
  const wr = read(wrFile)
  const runs = cr.check_runs ?? []
  console.log('check runs: ' + cr.total_count + ' (read ' + runs.length + ')')
  if (cr.total_count > runs.length) bad.push('more check runs than one page holds')
  for (const r of runs) {
    console.log('  ' + [r.id, show(r.name), r.app?.slug, r.status, r.conclusion, 'suite ' + r.check_suite?.id, r.html_url].join('  '))
  }
  const ciSuites = new Set()
  const workflows = wr.workflow_runs ?? []
  console.log('workflow runs: ' + wr.total_count + ' (read ' + workflows.length + ')')
  for (const w of workflows) {
    console.log('  ' + [w.id, show(w.name), w.event, w.status, w.conclusion, 'suite ' + w.check_suite_id, w.html_url].join('  '))
    if (w.name === 'CI' && w.event === 'pull_request') ciSuites.add(w.check_suite_id)
  }
  for (const name of NAMES) {
    const mine = runs.filter((r) => r.name === name && r.app?.slug === 'github-actions').sort((a, b) => b.id - a.id)
    if (!mine.length) {
      bad.push('no GitHub Actions check run named ' + show(name))
      continue
    }
    const r = mine[0]
    console.log('newest ' + show(name) + ': ' + r.id + ' ' + r.status + ' ' + r.conclusion)
    if (r.status !== 'completed') bad.push(show(name) + ' is ' + r.status + ', not completed')
    else if (r.conclusion !== want) bad.push(show(name) + ' is ' + r.conclusion + ', want ' + want)
    if (!ciSuites.has(r.check_suite?.id)) bad.push(show(name) + ' is not from a CI workflow run on a pull_request')
    console.log('JOB ' + r.id)
  }
} else if (mode === 'lint') {
  const job = read(args[0])
  const steps = job.steps ?? []
  console.log('job ' + job.id + ' ' + show(job.name) + ' ' + job.conclusion)
  for (const s of steps) console.log('  step ' + s.number + ' ' + show(s.name) + ' ' + s.conclusion)
  const i = steps.findIndex((s) => s.conclusion === 'failure')
  if (i < 0) bad.push('no step of ' + show(job.name) + ' failed')
  else {
    if (!/lint/i.test(steps[i].name)) {
      bad.push('the first failed step of ' + show(job.name) + ' is ' + show(steps[i].name) + ', not the lint step')
    }
    const before = steps.slice(0, i).filter((s) => s.conclusion !== 'success')
    if (before.length) bad.push('a step before lint did not pass: ' + show(before[0].name))
  }
} else {
  bad.push('unknown mode ' + show(mode))
}

if (bad.length) {
  console.log('BAD: ' + bad.join('; '))
  process.exit(1)
}

// Checks the shape of .github/workflows/ci.yml for HL-104 item 3.
// Usage: node check-ci.mjs <workflow file>
// Prints one line per check and one BAD line with every fault. Exits 1 on any fault.
// It reads the file only. It needs the yaml package from the root node_modules.
import fs from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { parseDocument } from 'yaml'

const file = process.argv[2]
const bad = []
const ok = []
const check = (good, what) => (good ? ok : bad).push(what)
const show = (v) => JSON.stringify(v)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

if (!file || !fs.existsSync(file)) {
  console.log('BAD: ' + (file || '(no path)') + ' not found')
  process.exit(1)
}

const text = fs.readFileSync(file, 'utf8')
const doc = parseDocument(text)
if (doc.errors.length) {
  console.log('BAD: the file is not valid YAML: ' + doc.errors.map((e) => e.message).join('; '))
  process.exit(1)
}
const wf = doc.toJS()
if (!isObj(wf)) {
  console.log('BAD: the file is not a YAML map')
  process.exit(1)
}

// From the "In scope" list: the name item 1 reads, and the header comment.
check(wf.name === 'CI', 'name is "CI" (got ' + show(wf.name) + ')')
const beforeJobs = text.split(/^jobs:/m)[0]
check(/^#\s*\S/m.test(beforeJobs), 'a header comment comes before jobs:')

// Triggers: exactly pull_request (any base branch) and push to main.
// YAML 1.2 reads the key on as the string "on", not as true. Check that too.
check(!Object.hasOwn(wf, 'true'), 'the key on is read as "on", not as true')
const on = wf.on
check(isObj(on), 'on is a map (got ' + show(on) + ')')
if (isObj(on)) {
  const keys = Object.keys(on).sort()
  check(isDeepStrictEqual(keys, ['pull_request', 'push']), 'on has exactly pull_request and push (got ' + show(keys) + ')')
  const pr = on.pull_request
  check(pr === null || (isObj(pr) && Object.keys(pr).length === 0), 'pull_request has no filter, so any base branch (got ' + show(pr) + ')')
  check(isDeepStrictEqual(on.push, { branches: ['main'] }), 'push is exactly {branches: [main]} (got ' + show(on.push) + ')')
}

// Permissions: exactly contents read at the top, and no job sets its own.
check(isDeepStrictEqual(wf.permissions, { contents: 'read' }), 'permissions is exactly {contents: read} (got ' + show(wf.permissions) + ')')

const jobs = isObj(wf.jobs) ? wf.jobs : {}
const jobNames = Object.keys(jobs)
check(isDeepStrictEqual(jobNames, ['check']), 'jobs has exactly one job, check (got ' + show(jobNames) + ')')
for (const [id, job] of Object.entries(jobs)) {
  check(!(isObj(job) && Object.hasOwn(job, 'permissions')), 'job ' + id + ' sets no permissions of its own')
}

const job = isObj(jobs.check) ? jobs.check : {}
check(job['runs-on'] === 'ubuntu-latest', 'runs-on is ubuntu-latest (got ' + show(job['runs-on']) + ')')
const t = job['timeout-minutes']
check(Number.isInteger(t) && t > 0, 'timeout-minutes is a whole number above 0 (got ' + show(t) + ')')
check(!Object.hasOwn(job, 'continue-on-error'), 'the job has no continue-on-error')
check(!Object.hasOwn(job, 'if'), 'the job has no if:')

const strategy = isObj(job.strategy) ? job.strategy : {}
check(strategy['fail-fast'] === false, 'strategy.fail-fast is false (got ' + show(strategy['fail-fast']) + ')')
const matrix = isObj(strategy.matrix) ? strategy.matrix : {}
check(isDeepStrictEqual(Object.keys(matrix), ['node']), 'the matrix has only the key node (got ' + show(Object.keys(matrix)) + ')')
const nodes = Array.isArray(matrix.node) ? matrix.node.map(String) : matrix.node
check(isDeepStrictEqual(nodes, ['20', '22']), 'matrix node is [20, 22] (got ' + show(matrix.node) + ')')

// The check run names: the job name with the matrix value put in.
const MATRIX_NODE = /\$\{\{\s*matrix\.node\s*\}\}/g
for (const v of ['20', '22']) {
  const name = typeof job.name === 'string' ? job.name.replace(MATRIX_NODE, v) : job.name
  check(name === 'check (node ' + v + ')', 'Node ' + v + ' runs as "check (node ' + v + ')" (got ' + show(name) + ')')
}

// Steps: checkout, setup-node, then the five npm commands, one per step, in order.
const steps = Array.isArray(job.steps) ? job.steps : []
const RUNS = ['npm ci', 'npm run lint', 'npm run typecheck', 'npm test', 'npm run build']
check(steps.length === 2 + RUNS.length, 'there are 7 steps (got ' + steps.length + ')')
const s0 = isObj(steps[0]) ? steps[0] : {}
check(s0.uses === 'actions/checkout@v4' && !Object.hasOwn(s0, 'run'), 'step 1 uses actions/checkout@v4 (got ' + show(s0.uses) + ')')
const s1 = isObj(steps[1]) ? steps[1] : {}
const w1 = isObj(s1.with) ? s1.with : {}
check(s1.uses === 'actions/setup-node@v4' && !Object.hasOwn(s1, 'run'), 'step 2 uses actions/setup-node@v4 (got ' + show(s1.uses) + ')')
check(typeof w1['node-version'] === 'string' && /^\$\{\{\s*matrix\.node\s*\}\}$/.test(w1['node-version']), 'setup-node takes node-version from the matrix (got ' + show(w1['node-version']) + ')')
check(w1.cache === 'npm', 'setup-node has cache: npm (got ' + show(w1.cache) + ')')
RUNS.forEach((want, i) => {
  const s = isObj(steps[i + 2]) ? steps[i + 2] : {}
  const got = typeof s.run === 'string' ? s.run.trim() : s.run
  check(got === want && !Object.hasOwn(s, 'uses'), 'step ' + (i + 3) + ' runs only ' + show(want) + ' (got ' + show(got) + ')')
})
steps.forEach((s, i) => {
  check(!(isObj(s) && Object.hasOwn(s, 'continue-on-error')), 'step ' + (i + 1) + ' has no continue-on-error')
  check(!(isObj(s) && Object.hasOwn(s, 'if')), 'step ' + (i + 1) + ' has no if:')
})

// Text checks: no secrets and no pull_request_target anywhere, comments too.
check(!text.includes('secrets.'), 'the file names no secrets.')
check(!text.includes('pull_request_target'), 'the file names no pull_request_target')

for (const line of ok) console.log('ok   ' + line)
for (const line of bad) console.log('BAD  ' + line)
if (bad.length) {
  console.log('BAD: ' + bad.join('; '))
  process.exit(1)
}
console.log('all ' + ok.length + ' checks hold')

// The GitHub smoke script (HL-315): runs every read call of the real GitHub client against one
// repo and prints one line per call, so a cloud session can prove REST works there. It makes no
// write call, so it is safe on any repo.
//
// With --record (HL-318) it also saves six real answers to test/fixtures/github/, with logins,
// emails and repo names replaced, so test/core/github/mappers.test.ts tests the mappers on them.
// --issue and --pull choose the issue and PR it reads.
//
// Run: npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]
// In a Claude Code cloud session, set NODE_USE_ENV_PROXY=1 (Node 22.21 or newer): Node's fetch
// does not read HTTPS_PROXY, and GitHub answers 401 without the proxy.

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { Env } from '../src/core/env.js'
import { toHydraError } from '../src/core/errors.js'
import { createClient } from '../src/core/github/client.js'
import type { GitHubClient } from '../src/core/github/client.js'
import type { Fetch } from '../src/core/github/request.js'
import { oneLine } from '../src/core/one-line.js'

/** The usage line, printed after a bad argument. */
export const SMOKE_USAGE =
  'usage: npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]'

/** The proxy note, printed to stderr when a proxy is set and fetch will not use it. */
export const PROXY_NOTE =
  'smoke-github: note: HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not 1, so fetch does not use the proxy. Run with NODE_USE_ENV_PROXY=1 (Node 22.21 or newer).'

/** Where --record writes, from the package root. */
export const FIXTURE_DIR = 'test/fixtures/github'

/** The files --record writes, in order. */
export const FIXTURE_FILES: readonly string[] = Object.freeze([
  'issue.json',
  'pull.json',
  'comments.json',
  'check-runs.json',
  'status.json',
  'blocked-by.json',
])

export interface SmokeIo {
  out(line: string): void
  err(line: string): void
}

export interface SmokeDeps {
  readonly io: SmokeIo
  readonly env: Env
  /** --record passes the recording fetch; without it, only the repo is passed. */
  makeClient(repo: string, fetch?: Fetch): GitHubClient
  /** The fetch --record wraps. Default: the global fetch. */
  readonly fetch?: Fetch
  /** Writes one fixture. Default: a write relative to the working folder. */
  readonly writeFile?: (file: string, text: string) => void
}

export interface SmokeCounts {
  ok: number
  failed: number
  skipped: number
}

/** The issue and PR to read, instead of the first of each list. */
export interface SmokePick {
  readonly issue?: number
  readonly pull?: number
}

type StepResult<T> = { ok: true; value: T } | { ok: false }

/** The error's message as one line. Never throws, whatever was thrown. */
function messageOf(err: unknown): string {
  return oneLine(toHydraError(err).message)
}

/**
 * Makes the 12 read calls in a fixed order and prints one line per call, then the count line.
 * A call that rejects or throws prints a fail line and the run goes on. A call that needs an
 * issue or a PR the list did not give prints a skip line. pick.issue and pick.pull choose the
 * issue and PR; the lists are still read.
 */
export async function runSmoke(
  client: GitHubClient,
  out: (line: string) => void,
  pick: SmokePick = {},
): Promise<SmokeCounts> {
  const counts: SmokeCounts = { ok: 0, failed: 0, skipped: 0 }

  async function step<T>(
    name: string,
    call: () => Promise<T>,
    text: (value: T) => string,
  ): Promise<StepResult<T>> {
    let value: T
    try {
      value = await call()
    } catch (err) {
      out(`fail ${name}: ${messageOf(err)}`)
      counts.failed += 1
      return { ok: false }
    }
    out(`ok   ${name}: ${text(value)}`)
    counts.ok += 1
    return { ok: true, value }
  }

  function skip(name: string, why: string): void {
    out(`skip ${name}: ${why}`)
    counts.skipped += 1
  }

  await step(
    'whoAmI',
    () => client.whoAmI(),
    (login) => oneLine(login),
  )
  await step(
    'listRepoLabels',
    () => client.listRepoLabels(),
    (labels) => `${labels.length} labels`,
  )

  const issues = await step(
    'listIssues',
    () => client.listIssues(),
    (list) => `${list.length} open issues`,
  )
  const issueNumber = pick.issue ?? (issues.ok ? issues.value[0]?.number : undefined)
  if (issueNumber === undefined) {
    const why = issues.ok ? 'no open issue' : 'needs listIssues'
    for (const name of ['getIssue', 'listComments', 'listBlockedBy', 'freshBlockers']) {
      skip(name, why)
    }
  } else {
    const n = issueNumber
    await step(
      'getIssue',
      () => client.getIssue(n),
      () => `#${n}`,
    )
    await step(
      'listComments',
      () => client.listComments(n),
      (list) => `${list.length} comments on #${n}`,
    )
    await step(
      'listBlockedBy',
      () => client.listBlockedBy(n),
      (list) => `${list.length} blockers of #${n}`,
    )
    await step(
      'freshBlockers',
      () => client.freshBlockers(n),
      (list) => `${list.length} open blockers of #${n}`,
    )
  }

  const pulls = await step(
    'listPullRequests',
    () => client.listPullRequests({ state: 'all' }),
    (list) => `${list.length} pull requests`,
  )
  let sha: string | undefined
  if (pick.pull !== undefined) {
    const n = pick.pull
    const got = await step(
      'getPullRequest',
      () => client.getPullRequest(n),
      () => `#${n}`,
    )
    if (got.ok) sha = got.value.head_sha
    else skip('getCiState', 'needs getPullRequest')
  } else {
    const pull = pulls.ok ? pulls.value[0] : undefined
    if (pull === undefined) {
      const why = pulls.ok ? 'no pull request' : 'needs listPullRequests'
      skip('getPullRequest', why)
      skip('getCiState', why)
    } else {
      const n = pull.number
      await step(
        'getPullRequest',
        () => client.getPullRequest(n),
        () => `#${n}`,
      )
      sha = pull.head_sha
    }
  }
  if (sha !== undefined) {
    const s = sha
    await step(
      'getCiState',
      () => client.getCiState(s),
      (ci) => `${ci.state} for ${s.slice(0, 7)}`,
    )
  }

  await step(
    'listMilestones',
    () => client.listMilestones(),
    (list) => `${list.length} open milestones`,
  )
  await step(
    'currentMilestone',
    () => client.currentMilestone(),
    (milestone) => (milestone === null ? 'none' : oneLine(milestone.title)),
  )

  out(`${counts.ok} ok, ${counts.failed} failed, ${counts.skipped} skipped`)
  return counts
}

/** True when the env value is a string that is not blank. */
function isSet(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/** Decimal digits with no leading zero. */
const WHOLE = /^[1-9][0-9]*$/

interface Args {
  readonly repo: string
  readonly pick: SmokePick
  readonly record: boolean
}

/** A whole number of 1 or more, or undefined when the text is not one. */
function wholeNumber(text: string): number | undefined {
  if (!WHOLE.test(text)) return undefined
  const n = Number(text)
  return Number.isSafeInteger(n) ? n : undefined
}

/** The arguments from argv, or the reason they are bad. */
function readArgs(argv: readonly string[]): Args | { reason: string } {
  let values: { repo?: string; issue?: string; pull?: string; record?: boolean }
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        repo: { type: 'string' },
        issue: { type: 'string' },
        pull: { type: 'string' },
        record: { type: 'boolean' },
      },
      strict: true,
      allowPositionals: false,
    }).values
  } catch (err) {
    return { reason: messageOf(err) }
  }
  const { repo } = values
  if (repo === undefined) return { reason: '--repo is required' }
  if (repo.trim() === '') return { reason: '--repo must not be blank' }
  const pick: { issue?: number; pull?: number } = {}
  for (const key of ['issue', 'pull'] as const) {
    const text = values[key]
    if (text === undefined) continue
    const n = wholeNumber(text)
    if (n === undefined) return { reason: `--${key} must be a whole number of 1 or more` }
    pick[key] = n
  }
  return { repo, pick, record: values.record === true }
}

/**
 * A fetch that passes every call on and keeps the JSON body of each GET answered 200, by the
 * URL's path, first answer only. A body that is not JSON is not kept.
 */
function recordingFetch(base: Fetch, kept: Map<string, unknown>): Fetch {
  return async (url, init) => {
    const answer = await base(url, init)
    const method = (init.method ?? 'GET').toUpperCase()
    if (method === 'GET' && answer.status === 200) {
      try {
        const where = new URL(url).pathname
        const data: unknown = await answer.clone().json()
        if (!kept.has(where)) kept.set(where, data)
      } catch {
        // Not JSON, or not a URL: nothing to keep.
      }
    }
    return answer
  }
}

/** Text as a regex that matches it as is. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
}

/** Text with only A-Z made a-z. */
function foldAscii(text: string): string {
  return text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
const KEPT_EMAIL = 'git@github.com'
const FAKE_EMAIL = 'user@example.com'
const FAKE_OWNER = 'fake-owner'
const FAKE_NAME = 'fake-repo'

/** False for logins that are not a person: github and bots. Takes a folded login. */
function isPersonal(folded: string): boolean {
  return folded !== 'github' && !folded.endsWith('[bot]')
}

/** Calls see on every value of value, depth first, arrays by index, objects by own key order. */
function walk(value: unknown, see: (key: string | null, value: unknown) => void): void {
  if (Array.isArray(value)) {
    for (const item of value as unknown[]) {
      see(null, item)
      walk(item, see)
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      see(key, item)
      walk(item, see)
    }
  }
}

/** A new value with every string mapped by change. Keys and other values stay. */
function rebuild(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value)
  if (Array.isArray(value)) return (value as unknown[]).map((item) => rebuild(item, change))
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) out[key] = rebuild(item, change)
    return out
  }
  return value
}

/**
 * New copies of answers with personal data replaced: the owner's login becomes fake-owner, other
 * personal logins fake-user-<k> in the order first seen (github and [bot] logins stay), owner/name fake-owner/fake-repo, a string that is
 * only the repo name fake-repo, and emails user@example.com (git@github.com stays). Logins and
 * names compare with only A-Z folded. Keys, numbers, booleans and null stay.
 */
export function scrubAnswers(answers: readonly unknown[], repo: string): unknown[] {
  const slash = repo.indexOf('/')
  const owner = repo.slice(0, slash)
  const name = repo.slice(slash + 1)

  const fakes = new Map<string, string>()
  fakes.set(foldAscii(owner), FAKE_OWNER)
  let next = 1
  for (const answer of answers) {
    walk(answer, (key, value) => {
      if (key !== 'login' || typeof value !== 'string') return
      const folded = foldAscii(value)
      if (fakes.has(folded) || !isPersonal(folded)) return
      fakes.set(folded, `fake-user-${next}`)
      next += 1
    })
  }

  const pair = new RegExp(escapeRegExp(`${owner}/${name}`), 'gi')
  const logins = [...fakes.keys()]
    .filter((login) => login !== '')
    .sort((a, b) => b.length - a.length)
  const loginPattern = new RegExp(
    `(?<![A-Za-z0-9-])(?:${logins.map(escapeRegExp).join('|')})(?![A-Za-z0-9-])`,
    'gi',
  )
  const foldedName = foldAscii(name)

  const change = (text: string): string => {
    let out = text.replace(pair, `${FAKE_OWNER}/${FAKE_NAME}`)
    if (foldAscii(out) === foldedName) out = FAKE_NAME
    if (logins.length > 0) {
      // One pass, so a fake value is never replaced again.
      out = out.replace(loginPattern, (login) => fakes.get(foldAscii(login)) ?? login)
    }
    return out.replace(EMAIL, (email) => (email === KEPT_EMAIL ? email : FAKE_EMAIL))
  }
  return answers.map((answer) => rebuild(answer, change))
}

/** The path of each fixture's answer, after /repos/<owner>/<name>. */
const FIXTURE_PATHS: Readonly<Record<string, RegExp>> = Object.freeze({
  'issue.json': /^\/issues\/[0-9]+$/,
  'pull.json': /^\/pulls\/[0-9]+$/,
  'comments.json': /^\/issues\/[0-9]+\/comments$/,
  'check-runs.json': /^\/commits\/[0-9a-f]{40}\/check-runs$/,
  'status.json': /^\/commits\/[0-9a-f]{40}\/status$/,
  'blocked-by.json': /^\/issues\/[0-9]+\/dependencies\/blocked_by$/,
})

/** Writes the kept answers as fixtures. Gives the number of fixtures that failed. */
function writeFixtures(
  repo: string,
  kept: ReadonlyMap<string, unknown>,
  writeFile: (file: string, text: string) => void,
  out: (line: string) => void,
): number {
  const prefix = `/repos/${repo}`
  const hits = FIXTURE_FILES.map((name) => {
    const pattern = FIXTURE_PATHS[name]
    for (const [where, data] of kept) {
      if (pattern === undefined || !where.startsWith(prefix)) continue
      if (pattern.test(where.slice(prefix.length))) return { data }
    }
    return undefined
  })
  const found = hits.filter((hit) => hit !== undefined)
  const scrubbed = scrubAnswers(
    found.map((hit) => hit.data),
    repo,
  )
  let failed = 0
  let next = 0
  FIXTURE_FILES.forEach((name, i) => {
    if (hits[i] === undefined) {
      out(`fail record ${name}: no answer`)
      failed += 1
      return
    }
    const value = scrubbed[next]
    next += 1
    const file = `${FIXTURE_DIR}/${name}`
    try {
      writeFile(file, `${JSON.stringify(value, null, 2)}\n`)
    } catch (err) {
      out(`fail record ${name}: ${messageOf(err)}`)
      failed += 1
      return
    }
    out(`recorded ${file}`)
  })
  return failed
}

/** Writes text to file, from the working folder, making the folder first. */
function writeFromCwd(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, text)
}

/**
 * Runs the smoke script and gives the exit code: 0 when no call or record failed, 1 when one did
 * or something else threw, 2 for bad arguments (then no GitHub call is made).
 */
export async function main(argv: readonly string[], deps: SmokeDeps): Promise<number> {
  try {
    const { io, env } = deps
    const read = readArgs(argv)
    let client: GitHubClient | undefined
    let reason = 'reason' in read ? read.reason : ''
    const kept = new Map<string, unknown>()
    if ('repo' in read) {
      try {
        client = read.record
          ? deps.makeClient(read.repo, recordingFetch(deps.fetch ?? globalThis.fetch, kept))
          : deps.makeClient(read.repo)
      } catch (err) {
        reason = messageOf(err)
      }
    }
    if (client === undefined || !('repo' in read)) {
      io.err(`smoke-github: ${reason}`)
      io.err(SMOKE_USAGE)
      return 2
    }
    if ((isSet(env.HTTPS_PROXY) || isSet(env.https_proxy)) && env.NODE_USE_ENV_PROXY !== '1') {
      io.err(PROXY_NOTE)
    }
    const out = (line: string): void => io.out(line)
    const counts = await runSmoke(client, out, read.pick)
    let failed = counts.failed
    if (read.record) {
      failed += writeFixtures(read.repo, kept, deps.writeFile ?? writeFromCwd, out)
    }
    return failed === 0 ? 0 : 1
  } catch (err) {
    try {
      deps.io.err(`smoke-github: ${messageOf(err)}`)
    } catch {
      // Nowhere left to write.
    }
    return 1
  }
}

/** True when node runs this file as the entry, not when a test imports it. */
function isEntry(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  return import.meta.url === pathToFileURL(path.resolve(entry)).href
}

if (isEntry()) {
  process.exitCode = await main(process.argv.slice(2), {
    io: {
      out: (line) => process.stdout.write(`${line}\n`),
      err: (line) => process.stderr.write(`${line}\n`),
    },
    env: process.env,
    makeClient: (repo, fetch) => createClient({ repo }, fetch === undefined ? {} : { fetch }),
  })
}

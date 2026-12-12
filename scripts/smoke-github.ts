// The GitHub smoke script (HL-315): runs every read call of the real GitHub client against one
// repo and prints one line per call, so a cloud session can prove REST works there. It makes no
// write call, so it is safe on any repo.
//
// Run: npm run smoke:github -- --repo <owner/name>
// In a Claude Code cloud session, set NODE_USE_ENV_PROXY=1 (Node 22.21 or newer): Node's fetch
// does not read HTTPS_PROXY, and GitHub answers 401 without the proxy.

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { Env } from '../src/core/env.js'
import { toHydraError } from '../src/core/errors.js'
import { createClient } from '../src/core/github/client.js'
import type { GitHubClient } from '../src/core/github/client.js'
import { oneLine } from '../src/core/one-line.js'

/** The usage line, printed after a bad argument. */
export const SMOKE_USAGE = 'usage: npm run smoke:github -- --repo <owner/name>'

/** The proxy note, printed to stderr when a proxy is set and fetch will not use it. */
export const PROXY_NOTE =
  'smoke-github: note: HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not 1, so fetch does not use the proxy. Run with NODE_USE_ENV_PROXY=1 (Node 22.21 or newer).'

export interface SmokeIo {
  out(line: string): void
  err(line: string): void
}

export interface SmokeDeps {
  readonly io: SmokeIo
  readonly env: Env
  makeClient(repo: string): GitHubClient
}

export interface SmokeCounts {
  ok: number
  failed: number
  skipped: number
}

type StepResult<T> = { ok: true; value: T } | { ok: false }

/** The error's message as one line. Never throws, whatever was thrown. */
function messageOf(err: unknown): string {
  return oneLine(toHydraError(err).message)
}

/**
 * Makes the 12 read calls in a fixed order and prints one line per call, then the count line.
 * A call that rejects or throws prints a fail line and the run goes on. A call that needs an
 * issue or a PR the list did not give prints a skip line.
 */
export async function runSmoke(
  client: GitHubClient,
  out: (line: string) => void,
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
  const issue = issues.ok ? issues.value[0] : undefined
  if (issue === undefined) {
    const why = issues.ok ? 'no open issue' : 'needs listIssues'
    for (const name of ['getIssue', 'listComments', 'listBlockedBy', 'freshBlockers']) {
      skip(name, why)
    }
  } else {
    const n = issue.number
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
  const pull = pulls.ok ? pulls.value[0] : undefined
  if (pull === undefined) {
    const why = pulls.ok ? 'no pull request' : 'needs listPullRequests'
    skip('getPullRequest', why)
    skip('getCiState', why)
  } else {
    const n = pull.number
    const sha = pull.head_sha
    await step(
      'getPullRequest',
      () => client.getPullRequest(n),
      () => `#${n}`,
    )
    await step(
      'getCiState',
      () => client.getCiState(sha),
      (ci) => `${ci.state} for ${sha.slice(0, 7)}`,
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

/** The repo from argv, or the reason it is bad. */
function readRepo(argv: readonly string[]): { repo: string } | { reason: string } {
  let repo: string | undefined
  try {
    const parsed = parseArgs({
      args: [...argv],
      options: { repo: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    })
    repo = parsed.values.repo
  } catch (err) {
    return { reason: messageOf(err) }
  }
  if (repo === undefined) return { reason: '--repo is required' }
  if (repo.trim() === '') return { reason: '--repo must not be blank' }
  return { repo }
}

/**
 * Runs the smoke script and gives the exit code: 0 when no call failed, 1 when one did or
 * something else threw, 2 for bad arguments (then no GitHub call is made).
 */
export async function main(argv: readonly string[], deps: SmokeDeps): Promise<number> {
  try {
    const { io, env } = deps
    const read = readRepo(argv)
    let client: GitHubClient | undefined
    let reason = 'reason' in read ? read.reason : ''
    if ('repo' in read) {
      try {
        client = deps.makeClient(read.repo)
      } catch (err) {
        reason = messageOf(err)
      }
    }
    if (client === undefined) {
      io.err(`smoke-github: ${reason}`)
      io.err(SMOKE_USAGE)
      return 2
    }
    if ((isSet(env.HTTPS_PROXY) || isSet(env.https_proxy)) && env.NODE_USE_ENV_PROXY !== '1') {
      io.err(PROXY_NOTE)
    }
    const counts = await runSmoke(client, (line) => io.out(line))
    return counts.failed === 0 ? 0 : 1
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
    makeClient: (repo) => createClient({ repo }),
  })
}

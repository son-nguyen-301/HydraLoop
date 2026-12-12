// The GraphQL scan for HL-304. Cloud sessions block GraphQL, so code in src/ uses REST only
// (hard rule 2, D-003). test/core/github/no-graphql.test.ts runs scanTree on src/ and fails on
// any hit.
//
// A line is banned when it holds `graphql` in any case, or the word `gh`, spaces or tabs, then
// the word `issue` or `pr` (those gh commands use GraphQL inside). A comment line whose comment
// starts with `no graphql:` is allowed, so a comment can explain the rule.
//
// It does not see:
// - a call or a URL built from parts (`'gh' + ' pr'`, `['gh', 'pr']`, `'/graph' + 'ql'`);
// - a word split across lines, or text in another encoding;
// - a package that uses GraphQL inside;
// - text after a block comment that starts with `no graphql:` on the same line
//   (`/* no graphql: x */ code`), and a line in a template string that looks like such a comment.
// It is a guard against mistakes, not a proof.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** One banned line: the file's path from the scan root, the line number from 1, the text. */
export interface GraphqlHit {
  readonly path: string
  readonly line: number
  readonly text: string
}

const BANNED: readonly RegExp[] = [/graphql/i, /\bgh[ \t]+(?:issue|pr)\b/i]

/** A comment line whose comment starts with `no graphql:`. */
const ALLOWED = /^[ \t]*(?:\/\/|\/\*\*?|\*)[ \t]*no graphql:/

/** The banned lines of one file's text, in line order. */
export function scanText(path: string, text: string): GraphqlHit[] {
  const hits: GraphqlHit[] = []
  text.split('\n').forEach((raw, index) => {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (ALLOWED.test(line)) return
    if (BANNED.some((re) => re.test(line))) {
      hits.push({ path, line: index + 1, text: line.replace(/^[ \t]+|[ \t]+$/g, '') })
    }
  })
  return hits
}

/** Every plain file under `dir`, as paths from the root with `/`. Links are skipped. */
function filesUnder(dir: string, prefix: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) filesUnder(join(dir, entry.name), rel, out)
    else if (entry.isFile()) out.push(rel)
  }
}

/** The banned lines of every file under `root`, in path order. A missing root throws. */
export function scanTree(root: string): GraphqlHit[] {
  const files: string[] = []
  filesUnder(root, '', files)
  files.sort()
  return files.flatMap((rel) => scanText(rel, readFileSync(join(root, rel), 'utf8')))
}

// Rows from code review round 1 of HL-214 (PR #439). Each was a wrong result in the first
// build; the approved acceptance tests stay as they were.
import { describe, expect, it } from 'vitest'
import { checkCommand, type CheckContext } from '../../../src/core/never/check.js'

const BASE: CheckContext = { repo: 'son-nguyen-301/HydraLoop' }

type Want =
  | 'ok'
  | 'default-branch'
  | 'force-push'
  | 'repo-settings'
  | 'tags-releases'
  | 'other-repo'
  | 'issue-text'

function lines(...parts: string[]): string {
  return parts.join('\n')
}

function check(want: Want, cmd: string, ctx: CheckContext = BASE): void {
  const result = checkCommand(cmd, ctx)
  if (want === 'ok') {
    expect(result).toEqual({ ok: true })
  } else {
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.rule).toBe(want)
  }
}

const ROWS: readonly (readonly [Want, string])[] = [
  // A here-string is not a heredoc: the lines after it are still read.
  ['default-branch', lines('cat <<< x', 'git push origin main')],
  ['force-push', lines('git commit -F - <<< "msg"', 'git push --force origin hl/1')],
  ['default-branch', lines('echo $(cat <<< x', 'git push origin main)')],
  // A field from a file keeps its key; its value is not seen.
  ['issue-text', 'gh api -X PATCH repos/$R/issues/5 -F body=@body.md'],
  ['issue-text', 'gh api -X PATCH repos/$R/issues/5 -F title=@t.txt'],
  [
    'issue-text',
    'gh api --method=PATCH repos/son-nguyen-301/HydraLoop/issues/5 --field body=@b.md',
  ],
  ['issue-text', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 -f=body=x'],
  ['default-branch', 'gh api -X POST repos/$R/merges -F base=@b.txt'],
  ['force-push', 'gh api -X PATCH repos/$R/git/refs/heads/hl/1 -F force=@f'],
  ['tags-releases', 'gh api -X POST repos/$R/git/refs -F ref=@r -f sha=abc'],
  ['ok', 'gh api -X PATCH repos/$R/pulls/5 -F body=@body.md'],
  ['ok', 'gh api -X POST repos/$R/issues/37/comments -F body=@comment.md'],
  // A $ repo in a git URL is unknown, as on the gh side.
  ['ok', 'git push https://github.com/$R hl/1'],
  ['ok', 'git push https://github.com/$R.git hl/1'],
  // Shell options before -c, and env -.
  ['default-branch', "bash --login -c 'git push origin main'"],
  ['default-branch', "bash --norc -c 'git push origin main'"],
  ['default-branch', "bash -euo pipefail -c 'git push origin main'"],
  ['force-push', "bash -eo pipefail -c 'git push --force origin hl/1'"],
  ['default-branch', "bash -O extglob -c 'git push origin main'"],
  ['tags-releases', "bash --posix -c 'git push --tags'"],
  ['default-branch', 'env - git push origin main'],
  ['default-branch', 'doas git push origin main'],
  ['default-branch', 'stdbuf -oL git push origin main'],
  // Arithmetic.
  ['default-branch', 'echo $((echo x) ); git push origin main'],
  ['default-branch', lines('(( y = 1 << 2 ))', 'git push origin main')],
  ['ok', 'echo $((1+2)) && git push origin hl/1'],
  // Joined short values of gh issue edit.
  ['issue-text', 'gh issue edit 5 -bx'],
  ['issue-text', 'gh issue edit 5 -tx'],
  ['issue-text', 'gh issue edit 5 -b"$(cat body.md)"'],
  // gh api on another host.
  ['other-repo', 'gh api --hostname evil.example repos/son-nguyen-301/HydraLoop/pulls'],
  // git tag -v only reads.
  ['ok', 'git tag -v v1'],
  ['ok', 'git tag --verify v1'],
  // git takes a unique prefix of a long option.
  ['tags-releases', 'git push --tag'],
  ['tags-releases', 'git push origin hl/1 --tag'],
  ['default-branch', 'git push --mirro'],
  ['default-branch', 'git push --al origin'],
  ['force-push', 'git push --force-with origin hl/1'],
  ['force-push', 'git push --force-w origin hl/1'],
  ['tags-releases', 'git push --follow-tag origin hl/1'],
  ['ok', 'git push -u origin hl/214-command-checker'],
]

describe('code review round 1 rows', () => {
  it.each(ROWS)('%s: %j', (want, cmd) => {
    check(want, cmd)
  })

  it('a milestone value is not an issue number', () => {
    check('ok', 'gh issue edit 5 --milestone 3 --title x', { ...BASE, ownIssues: [5] })
  })

  it('a long run of unmatched (( stays fast', () => {
    for (const cmd of ['(( '.repeat(66_000), '((a)'.repeat(50_000)]) {
      const start = performance.now()
      checkCommand(cmd, BASE)
      expect(performance.now() - start).toBeLessThan(2000)
    }
  })
})

// Rows from code review rounds 1 to 3 of HL-214 (PR #439). Each was a wrong result in an
// earlier build; the approved acceptance tests stay as they were.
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

const ROUND_2: readonly (readonly [Want, string])[] = [
  // env -S text with nothing after it, also joined.
  ['default-branch', 'env -S "git push origin main"'],
  ['default-branch', 'env --split-string="git push origin main"'],
  ['default-branch', 'env -S"git push origin main"'],
  // A `$((` or `((` whose inner `(` closes alone is a substitution or subshell, not arithmetic.
  ['default-branch', 'echo $((cd x) ); git push origin main; echo $((1))'],
  ['default-branch', 'echo $((true); git push origin main) $((1+1))'],
  ['default-branch', '((cd x); git push origin main); echo $((1))'],
  ['force-push', 'echo $((cd /tmp; git push -f origin hl/1) ); echo $((1+2))'],
  ['force-push', '((cd sub && git push --force origin hl/1) || true); echo $((1+1))'],
  [
    'default-branch',
    lines('echo "a (b"; echo $((echo x) ); echo "((("; (( y = 1 << 2 ))', 'git push origin main'),
  ],
  ['ok', 'echo "$((1+2))" && git push origin hl/1'],
  ['ok', 'echo "it\'s $((1+2))" && git push origin hl/1'],
  // A substitution inside arithmetic is still a command.
  ['default-branch', 'n=$(( $(git push origin main) + 1 ))'],
  ['default-branch', '(( $(git push origin main) ))'],
  // A heredoc inside $( ) ends at a line that is the word and `)`.
  [
    'force-push',
    lines(`git commit -m "$(cat <<'EOF'`, 'msg', `EOF)" && git push --force origin hl/1`),
  ],
  [
    'force-push',
    lines(`git commit -m "$(cat <<'EOF'`, 'msg', `EOF)"`, 'git push --force origin hl/1'),
  ],
  ['ok', lines(`git commit -m "$(cat <<'EOF'`, 'fix (#1)', 'git push --force', 'EOF', `)"`)],
  // A heredoc with no end line is read as commands, not dropped.
  ['default-branch', lines('cat <<EOF', 'never ends', 'git push origin main')],
  // $'...' quotes, where a backslash escapes the next char.
  ['force-push', lines("git commit -m $'don\\'t'", 'git push --force origin hl/1')],
  ['force-push', `git commit -m $'a\\'b' -m "$(git push -f origin hl/1)"`],
  ['ok', "git commit -m $'line1\\nline2' && git push origin hl/1"],
  // Brace expansion in a refspec.
  ['default-branch', 'git push origin {main,hl/1}'],
  ['default-branch', 'git push origin main{,}'],
  ['ok', 'git push origin hl/{1,2}'],
  // gh option forms and hosts.
  ['ok', 'gh pr list -R=son-nguyen-301/HydraLoop'],
  ['other-repo', 'gh pr list -R=someone/else'],
  ['other-repo', 'GH_HOST=evil.example gh api repos/$R/pulls'],
  ['ok', 'GH_HOST=github.com gh pr list'],
  [
    'repo-settings',
    'gh api -iX PUT repos/son-nguyen-301/HydraLoop/branches/main/protection --input p.json',
  ],
  [
    'repo-settings',
    'gh api -iXPUT repos/son-nguyen-301/HydraLoop/branches/main/protection --input p.json',
  ],
  ['ok', 'gh api -i repos/$R/pulls'],
  // merge-upstream is the REST form of gh repo sync.
  ['default-branch', 'gh api -X POST repos/$R/merge-upstream -f branch=main'],
  ['default-branch', 'gh api -X POST repos/$R/merge-upstream'],
  ['ok', 'gh api -X POST repos/$R/merge-upstream -f branch=hl/1'],
  // Turning a workflow on or off is a repo setting.
  ['repo-settings', 'gh workflow disable ci.yml'],
  ['repo-settings', 'gh api -X PUT repos/$R/actions/workflows/ci.yml/disable'],
  ['ok', 'gh workflow list'],
]

describe('code review round 2 rows', () => {
  it.each(ROUND_2)('%s: %j', (want, cmd) => {
    check(want, cmd)
  })

  it("long runs of heredocs, $' quotes and parens stay fast", () => {
    const inputs = [
      'cat <<A\nx\n'.repeat(30_000),
      '$(cat <<A\nx\n'.repeat(20_000),
      "$'a\\'".repeat(50_000),
      '('.repeat(100_000) + ')'.repeat(100_000),
      '$(('.repeat(30_000) + '))'.repeat(30_000),
      '"$((cd x) ); '.repeat(15_000),
    ]
    for (const cmd of inputs) {
      const start = performance.now()
      checkCommand(cmd, BASE)
      expect(performance.now() - start).toBeLessThan(2000)
    }
  })
})

const ROUND_3: readonly (readonly [Want, string])[] = [
  // An unquoted heredoc body runs its $( ) and backticks; a quoted one does not.
  [
    'force-push',
    lines('git commit -m "$(cat <<EOF', 'HL-1: refuse `git push --force origin hl/1`', 'EOF', ')"'),
  ],
  [
    'tags-releases',
    lines(
      'gh pr create --title x --body "$(cat <<EOF',
      'The checker now refuses `git tag v1` and `gh release create v1`.',
      'EOF',
      ')"',
    ),
  ],
  ['default-branch', lines('cat > notes.md <<EOF', '$(git push origin main)', 'EOF')],
  [
    'ok',
    lines(
      `git commit -m "$(cat <<'EOF'`,
      'HL-1: refuse `git push --force origin hl/1`',
      'EOF',
      ')"',
    ),
  ],
  ['ok', lines('cat > notes.md <<\\EOF', '$(git push origin main)', 'EOF')],
  ['ok', lines('cat > f.md <<EOF', "it's `echo ok` and \\$(git push origin main)", 'EOF')],
  // git reads a push target `heads/main` as refs/heads/main.
  ['default-branch', 'git push origin hl/1:heads/main'],
  ['default-branch', 'git push origin HEAD:heads/main'],
  // Long options that take a spaced value, and coproc.
  ['default-branch', 'xargs --max-args 1 git push origin main'],
  ['default-branch', 'git --attr-source x push origin main'],
  ['default-branch', 'coproc git push origin main'],
]

describe('code review round 3 rows', () => {
  it.each(ROUND_3)('%s: %j', (want, cmd) => {
    check(want, cmd)
  })

  it('the reason for a matching refspec does not name --all', () => {
    const result = checkCommand('git push origin :', BASE)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).not.toContain('--all')
  })

  it('substitutions in arithmetic and heredoc bodies stay linear', () => {
    const inputs = [
      'x)))((`\n'.repeat(25_000),
      '$(( $(# ))) '.repeat(16_000),
      ' )$((\\$(")))'.repeat(16_000),
      ')))$(($(<<<#<<<x'.repeat(12_000),
      'cat <<EOF\n$(x\n'.repeat(15_000) + 'EOF\n',
      'cat <<EOF\n' + '`a` $(b) '.repeat(20_000) + '\nEOF\n',
    ]
    for (const cmd of inputs) {
      const start = performance.now()
      checkCommand(cmd, BASE)
      expect(performance.now() - start).toBeLessThan(2000)
    }
  })
})

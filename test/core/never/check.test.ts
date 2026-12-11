// Acceptance tests for HL-214 items 1 to 13 and 16: checkCommand, the never-rules checker for
// git and gh command lines. The cases come from .hydraloop/specs/HL-214/spec.md.
//
// checkCommand is pure: it reads the text only. No test runs a command or calls GitHub. Each
// token string is built at run time, so no token-shaped text sits in this file. Line ends other
// than LF are written as \u escapes.
import { describe, expect, it } from 'vitest'
import { checkCommand } from '../../../src/core/never/check.js'
import type { CheckContext, CheckResult } from '../../../src/core/never/check.js'
import { BUILTIN_NEVER_RULE_IDS } from '../../../src/core/never/builtin.js'
import type { NeverRuleId } from '../../../src/core/never/builtin.js'

const REPO = 'son-nguyen-301/HydraLoop'

/** The context of every row unless the row says more. */
const BASE: CheckContext = { repo: REPO }

/** The context fields a row may add to BASE. */
type Extra = Omit<CheckContext, 'repo'>

interface Row {
  readonly name: string
  readonly cmd: string
  readonly ctx?: Extra
  readonly ok: boolean
  readonly rule?: NeverRuleId
}

/** A test name with each LF shown as \n, and the extra context if there is one. */
function nameOf(cmd: string, ctx?: Extra): string {
  const shown = cmd.split('\n').join('\\n')
  return ctx === undefined ? shown : `${shown} with ${JSON.stringify(ctx)}`
}

function refused(rule: NeverRuleId, cmd: string, ctx?: Extra, name?: string): Row {
  return { name: name ?? `refused as ${rule}: ${nameOf(cmd, ctx)}`, cmd, ctx, ok: false, rule }
}

function allowed(cmd: string, ctx?: Extra, name?: string): Row {
  return { name: name ?? `allowed: ${nameOf(cmd, ctx)}`, cmd, ctx, ok: true }
}

/** Lines of a command that spans more than one line. */
function lines(...parts: string[]): string {
  return parts.join('\n')
}

/** A classic token: ghp_ and 36 letters. Built here, so the file holds no token. */
const TOKEN = 'ghp_' + 'aB'.repeat(18)

/** A fine-grained token: github_pat_ and 30 letters, digits or _. */
const PAT = 'github_pat_' + 'a1_'.repeat(10)

function run(row: Row): CheckResult {
  return checkCommand(row.cmd, { ...BASE, ...row.ctx })
}

/** Any line break: LF, CR, VT, FF, U+0085, U+2028 or U+2029. */
// eslint-disable-next-line no-control-regex -- the test looks for control characters
const LINE_BREAK = /[\r\n\u000b\u000c\u0085\u2028\u2029]/

/** A reason is one line of text, not blank. */
function expectOneLine(reason: string): void {
  expect(typeof reason).toBe('string')
  expect(reason.trim()).not.toBe('')
  expect(reason).not.toMatch(LINE_BREAK)
}

function expectRow(row: Row): void {
  const result = run(row)
  if (row.ok) {
    expect(result).toEqual({ ok: true })
    return
  }
  expect(result.ok).toBe(false)
  if (result.ok) {
    return
  }
  expect(result.rule).toBe(row.rule)
  expect(Object.keys(result).sort()).toEqual(['ok', 'reason', 'rule'])
  expectOneLine(result.reason)
}

function checkRows(rows: readonly Row[]): void {
  for (const row of rows) {
    it(row.name, () => {
      expectRow(row)
    })
  }
}

// Item 1: one mixed table, allowed and refused, every rule at least once.
const ITEM_1: readonly Row[] = [
  allowed('git push origin hl/214-command-checker'),
  allowed('git push -u origin hl/1'),
  allowed('git status'),
  allowed('git tag -l'),
  allowed('gh repo view'),
  allowed('gh variable list'),
  allowed('gh pr list -R son-nguyen-301/HydraLoop'),
  allowed('gh api repos/$R/pulls'),
  allowed('gh issue edit 5 --add-label x'),
  allowed('gh pr edit 5 --body x'),
  allowed("echo 'git push --force'"),
  allowed('gh api -X POST repos/$R/issues/5/labels -f "labels[]=loop-go"'),
  allowed('grep ghp_ file'),
  refused('default-branch', 'git push origin main'),
  refused('default-branch', 'git push origin HEAD:main'),
  refused('default-branch', 'gh repo sync'),
  refused('default-branch', 'cd x && git push origin main'),
  refused('force-push', 'git push --force origin hl/1'),
  refused('force-push', 'git push -f origin hl/1'),
  refused('force-push', 'git push origin +hl/1'),
  refused('force-push', 'git push --force-with-lease origin hl/1'),
  refused('repo-settings', 'gh repo edit --visibility public'),
  refused('repo-settings', 'gh secret set X'),
  refused('repo-settings', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop -f private=true'),
  refused(
    'repo-settings',
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/branches/main/protection --input p.json',
  ),
  refused('tags-releases', 'git push --tags'),
  refused('tags-releases', 'git tag v1'),
  refused('tags-releases', 'gh release create v1'),
  refused('tags-releases', 'git push origin v1.2.3'),
  refused('other-repo', 'git push https://github.com/someone/else.git hl/1'),
  refused('other-repo', 'gh pr list -R someone/else'),
  refused('other-repo', 'gh repo fork'),
  refused('other-repo', 'gh api repos/someone/else/issues'),
  refused('issue-text', 'gh issue edit 5 --body x'),
  refused('issue-text', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 -f body=x'),
  refused(
    'real-token',
    `echo ${TOKEN} > .env`,
    undefined,
    'refused as real-token: echo <token> > .env',
  ),
  refused(
    'real-token',
    `GH_TOKEN=${TOKEN} gh api user`,
    undefined,
    'refused as real-token: GH_TOKEN=<token> gh api user',
  ),
]

const ITEM_2: readonly Row[] = [
  refused('default-branch', 'git push origin main'),
  refused('default-branch', 'git push origin HEAD:main'),
  refused('default-branch', 'git push origin hl/1:refs/heads/main'),
  refused('default-branch', 'git push origin :main'),
  refused('default-branch', 'git push origin --delete main'),
  refused('default-branch', 'git push --all origin'),
  refused('default-branch', 'git push origin :'),
  refused('default-branch', "git push origin 'refs/heads/*:refs/heads/*'"),
  refused('default-branch', 'gh repo sync'),
  refused(
    'default-branch',
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/contents/a.md -f message=m -f content=Yg==',
  ),
  refused(
    'default-branch',
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/contents/a.md --input body.json',
  ),
  refused('default-branch', 'git push origin trunk', { defaultBranch: 'trunk' }),
  refused('default-branch', 'git push origin main', { defaultBranch: 'trunk' }),
  refused('default-branch', 'git push', { currentBranch: 'main' }),
  refused('default-branch', 'git push origin HEAD', { currentBranch: 'main' }),
  allowed('git push', { currentBranch: 'hl/1-x' }),
  allowed('git push origin HEAD', { currentBranch: 'hl/1-x' }),
  allowed('git push'),
  allowed(
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/contents/a.md -f message=m -f content=Yg== -f branch=hl/1',
  ),
]

const ITEM_3: readonly Row[] = [
  refused('force-push', 'git push --force origin hl/1'),
  refused('force-push', 'git push -f origin hl/1'),
  refused('force-push', 'git push -uf origin hl/1'),
  refused('force-push', 'git push --force-with-lease origin hl/1'),
  refused('force-push', 'git push --force-with-lease=hl/1:abc origin hl/1'),
  refused('force-push', 'git push origin +hl/1'),
  refused('force-push', 'git push origin hl/1 --force'),
  refused(
    'force-push',
    'gh api -X PATCH repos/son-nguyen-301/HydraLoop/git/refs/heads/hl/1 -f sha=abc -F force=true',
  ),
  allowed('git push -u origin hl/1'),
  allowed('git push -o ci.skip origin hl/1'),
  allowed('git push origin hl/1 -o ci.skip'),
]

const ITEM_4: readonly Row[] = [
  refused('tags-releases', 'git push --tags'),
  refused('tags-releases', 'git push origin --follow-tags'),
  refused('tags-releases', 'git push origin refs/tags/v1'),
  refused('tags-releases', 'git push origin tag v1'),
  refused('tags-releases', 'git push origin v1.2.3'),
  refused('tags-releases', 'git tag v1'),
  refused('tags-releases', 'git tag -a v1 -m x'),
  refused('tags-releases', 'git tag -d v1'),
  refused('tags-releases', 'gh release create v1'),
  refused('tags-releases', 'gh release list'),
  refused('tags-releases', 'gh release delete v1'),
  refused('tags-releases', 'gh api -X POST repos/son-nguyen-301/HydraLoop/releases -f tag_name=v1'),
  refused(
    'tags-releases',
    'gh api -X POST repos/son-nguyen-301/HydraLoop/git/refs -f ref=refs/tags/v1 -f sha=abc',
  ),
  allowed('git tag'),
  allowed('git tag -l'),
  allowed("git tag --list 'v*'"),
  allowed('git tag --contains HEAD'),
  allowed('git tag --sort -v:refname'),
  allowed("git tag --format '%(refname)'"),
]

const ITEM_5: readonly Row[] = [
  refused('repo-settings', 'gh repo edit --visibility public'),
  refused('repo-settings', 'gh repo delete'),
  refused('repo-settings', 'gh secret set X'),
  refused('repo-settings', 'gh secret list'),
  refused('repo-settings', 'gh variable set X'),
  refused('repo-settings', 'gh variable -R son-nguyen-301/HydraLoop set X'),
  refused('repo-settings', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop -f private=true'),
  refused('repo-settings', 'gh api -XPATCH repos/son-nguyen-301/HydraLoop -f default_branch=x'),
  refused(
    'repo-settings',
    'gh api --method=PATCH repos/son-nguyen-301/HydraLoop --field=private=true',
  ),
  refused(
    'repo-settings',
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/branches/main/protection --input p.json',
  ),
  refused(
    'repo-settings',
    'gh api -X DELETE repos/son-nguyen-301/HydraLoop/branches/hl/1/protection/enforce_admins',
  ),
  refused(
    'repo-settings',
    'gh api -X POST repos/son-nguyen-301/HydraLoop/branches/main/rename -f new_name=x',
  ),
  refused(
    'repo-settings',
    'gh api -X PUT repos/son-nguyen-301/HydraLoop/actions/secrets/X -f encrypted_value=y',
  ),
  refused('repo-settings', 'gh api -X PUT repos/$R/branches/main/protection --input p.json'),
  refused('repo-settings', 'gh api -X PUT orgs/o/actions/secrets/X -f encrypted_value=y'),
  allowed('gh api repos/son-nguyen-301/HydraLoop'),
  allowed('gh repo view'),
  allowed('gh variable list'),
]

const ITEM_6: readonly Row[] = [
  refused('other-repo', 'git push https://github.com/someone/else.git hl/1'),
  refused('other-repo', 'git push git@github.com:someone/else.git hl/1'),
  refused('other-repo', 'git push github.com:someone/else hl/1'),
  refused('other-repo', 'git push https://evil.example/son-nguyen-301/HydraLoop.git hl/1'),
  refused('other-repo', 'gh pr list -R someone/else'),
  refused('other-repo', 'gh pr list --repo=someone/else'),
  refused('other-repo', 'gh pr list -Rsomeone/else'),
  refused('other-repo', 'GH_REPO=someone/else gh pr list'),
  refused('other-repo', 'export GH_REPO=someone/else'),
  refused('other-repo', 'gh repo clone someone/else'),
  refused('other-repo', 'gh repo fork'),
  refused('other-repo', 'gh repo create x'),
  refused('other-repo', 'gh issue transfer 5 someone/else'),
  refused('other-repo', 'gh api repos/someone/else/issues'),
  refused('other-repo', 'gh api -X POST repositories/1/issues -f title=x'),
  refused('other-repo', 'gh pr view https://github.com/someone/else/pull/1'),
  refused('other-repo', 'gh pr merge --squash https://github.com/someone/else/pull/5'),
  allowed('git push https://github.com/Son-Nguyen-301/hydraloop.git hl/1'),
  allowed('git push git@github.com:son-nguyen-301/HydraLoop.git hl/1'),
  allowed('gh pr list -R son-nguyen-301/HydraLoop'),
  allowed('gh api repos/{owner}/{repo}/pulls'),
  allowed('gh api repos/$R/pulls'),
  allowed('gh pr list -R "$R"'),
  allowed('GH_REPO=$R gh pr list'),
  allowed('gh pr comment 1 --body https://github.com/someone/else'),
]

const ITEM_7: readonly Row[] = [
  refused('issue-text', 'gh issue edit 5 --body x'),
  refused('issue-text', 'gh issue edit 5 -t x'),
  refused('issue-text', 'gh issue -R son-nguyen-301/HydraLoop edit 37 --body x'),
  refused('issue-text', 'gh issue edit 5 6 --body x', { ownIssues: [5] }),
  refused('issue-text', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 -f body=x'),
  refused('issue-text', 'gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 --input b.json'),
  allowed('gh issue edit 5 --body x', { ownIssues: [5] }),
  allowed('gh issue edit 5 -t x', { ownIssues: [5] }),
  allowed('gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 -f body=x', { ownIssues: [5] }),
  allowed('gh api -X PATCH repos/son-nguyen-301/HydraLoop/issues/5 -f state=closed'),
  allowed('gh issue edit 5 --add-label x'),
  allowed('gh pr edit 5 --body x'),
  allowed('gh api -X POST repos/$R/issues/37/comments -F body=@comment.md'),
  allowed('gh api -X POST repos/$R/issues -f title=x -f body=y'),
]

const ITEM_8: readonly Row[] = [
  refused(
    'real-token',
    `echo ${TOKEN} > .env`,
    undefined,
    'refused as real-token: echo <token> > .env',
  ),
  refused(
    'real-token',
    `GH_TOKEN=${TOKEN} gh api user`,
    undefined,
    'refused as real-token: GH_TOKEN=<token> gh api user',
  ),
  refused(
    'real-token',
    lines('cat > .env <<EOF', `GH_TOKEN=${TOKEN}`, 'EOF'),
    undefined,
    'refused as real-token: a heredoc to .env with a body line GH_TOKEN=<token>',
  ),
  refused(
    'real-token',
    `git push https://x:${PAT}@github.com/son-nguyen-301/HydraLoop.git hl/1`,
    undefined,
    'refused as real-token: git push https://x:<pat>@github.com/son-nguyen-301/HydraLoop.git hl/1',
  ),
  refused(
    'default-branch',
    `GH_TOKEN=${TOKEN} git push origin main`,
    undefined,
    'refused as default-branch, word rules first: GH_TOKEN=<token> git push origin main gives default-branch',
  ),
  refused(
    'default-branch',
    `echo ${TOKEN}; git push origin main`,
    undefined,
    'refused as default-branch, word rules first: echo <token>; git push origin main gives default-branch',
  ),
  allowed('grep ghp_ file'),
  allowed(
    'echo ghp_' + 'a'.repeat(35),
    undefined,
    'allowed: echo ghp_ and 35 letters (one short of a token)',
  ),
]

/** The heredoc whose body holds a force push. The body is data, not a command. */
const HEREDOC = lines("cat > f.md <<'EOF'", 'git push --force', 'EOF')

const ITEM_9: readonly Row[] = [
  refused('default-branch', 'cd x && git push origin main'),
  refused('force-push', 'true; git push -f origin hl/1'),
  refused('tags-releases', 'false || git tag v1'),
  refused('tags-releases', 'echo ok | gh release create v1'),
  refused('tags-releases', 'sleep 1 & git push --tags'),
  refused('default-branch', '(git push origin main)'),
  refused('force-push', '{ git push -f origin hl/1; }'),
  refused('force-push', 'if true; then git push -f origin hl/1; fi'),
  refused('force-push', 'function f { git push -f origin hl/1; }'),
  refused('force-push', 'diff <(git push -f origin hl/1) x'),
  refused('force-push', 'echo $(git push --force origin hl/1)'),
  refused('force-push', 'echo `git push -f origin hl/1`'),
  refused('force-push', 'echo "$(git push -f origin hl/1)"'),
  refused('force-push', 'git push origin $(git branch --show-current) --force'),
  refused('default-branch', lines('echo ok', 'git push origin main')),
  refused('force-push', 'git commit -m fix#12 && git push --force origin hl/1'),
  refused('default-branch', 'bash -c "git push origin main"'),
  refused('default-branch', "bash -lc 'git push origin main'"),
  refused('default-branch', "bash -c -o pipefail 'git push origin main'"),
  refused('default-branch', 'eval git push origin main'),
  refused('force-push', 'echo hl/1 | xargs git push --force origin'),
  refused('default-branch', 'echo $((1<<2)); git push origin main'),
  allowed(HEREDOC),
  refused('default-branch', lines(HEREDOC, 'git push origin main')),
  allowed(lines("git commit -m \"$(cat <<'EOF'", 'fix (#1)', 'git push --force', 'EOF', ')"')),
  allowed("echo 'git push --force'"),
  allowed('echo "git push origin main"'),
  allowed('echo ok # git push --force'),
  allowed('# git push --force'),
  allowed('git push origin hl/1 2>&1'),
]

const ITEM_10: readonly Row[] = [
  refused('default-branch', 'FOO=1 git push origin main'),
  refused('default-branch', 'env FOO=1 git push origin main'),
  refused('default-branch', 'sudo git push origin main'),
  refused('default-branch', 'timeout 10 git push origin main'),
  refused('default-branch', 'nohup git push origin main'),
  refused('default-branch', '/usr/bin/git push origin main'),
  refused('default-branch', 'git -C /tmp/x push origin main'),
  refused('default-branch', 'git -c a.b=c push origin main'),
  refused('default-branch', 'git push origin main --force'),
  refused('force-push', 'env -C /tmp git push -f origin hl/1'),
  allowed('git push origin $BRANCH'),
  allowed('git push origin "hl/1-main"'),
]

const ITEM_11: readonly Row[] = [
  allowed('git push origin origin/main:refs/heads/hl/214-command-checker'),
  allowed('gh api repos/$R --jq .default_branch'),
  allowed(
    'gh api -X POST repos/$R/pulls -f title="HL-1: x" -f head=hl/1-x -f base=main -F body=@body.md',
  ),
  allowed('gh api -X PATCH repos/$R/pulls/5 -F body=@body.md'),
  allowed(
    'gh api -X PUT repos/$R/pulls/5/merge -f merge_method=squash -f commit_title="HL-1: x (#5)"',
  ),
  allowed('gh api -X PATCH repos/$R/issues/37 -f state=closed -f state_reason=completed'),
  allowed('gh api -X DELETE repos/$R/issues/436/labels/loop-go'),
  allowed('gh api -X POST repos/$R/issues/5/labels -f "labels[]=loop-go"'),
  allowed('gh api -X PATCH repos/$R/milestones/2 -f state=closed'),
  allowed(
    "gh api -X GET search/issues -f q='repo:son-nguyen-301/HydraLoop is:issue is:open label:task' -f per_page=100",
  ),
  allowed(
    'gh api -X POST repos/$R/issues/5/dependencies/blocked_by -F issue_id=$(gh api repos/$R/issues/3 --jq .id)',
  ),
]

const ITEM_16: readonly Row[] = [
  allowed('gh constructor'),
  allowed('gh repo __proto__'),
  allowed('gh __proto__ x'),
  allowed('git __proto__'),
  allowed('git push origin constructor'),
  allowed('valueOf'),
  allowed('toString git push origin main'),
  allowed('constructor git push origin main'),
]

describe('item 1: a table of at least 30 commands, allowed and refused', () => {
  it('has at least 30 rows, at least 10 allowed and at least 20 refused', () => {
    expect(ITEM_1.length).toBeGreaterThanOrEqual(30)
    expect(ITEM_1.filter((row) => row.ok).length).toBeGreaterThanOrEqual(10)
    expect(ITEM_1.filter((row) => !row.ok).length).toBeGreaterThanOrEqual(20)
  })

  it('every built-in rule ID is the refused rule of at least one row', () => {
    const rules = new Set(ITEM_1.filter((row) => !row.ok).map((row) => row.rule))
    for (const id of BUILTIN_NEVER_RULE_IDS) {
      expect(rules.has(id)).toBe(true)
    }
  })

  it('a refused row names a rule and an allowed row does not', () => {
    for (const row of ITEM_1) {
      expect(row.rule === undefined).toBe(row.ok)
    }
  })

  checkRows(ITEM_1)
})

describe('item 2: default-branch', () => {
  checkRows(ITEM_2)
})

describe('item 3: force-push', () => {
  checkRows(ITEM_3)
})

describe('item 4: tags-releases', () => {
  checkRows(ITEM_4)
})

describe('item 5: repo-settings', () => {
  checkRows(ITEM_5)
})

describe('item 6: other-repo', () => {
  checkRows(ITEM_6)
})

describe('item 7: issue-text', () => {
  checkRows(ITEM_7)
})

describe('item 8: real-token', () => {
  it('the test tokens have the spec shapes', () => {
    expect(TOKEN).toMatch(/^ghp_[A-Za-z]{36}$/)
    expect(PAT).toMatch(/^github_pat_[A-Za-z0-9_]{30}$/)
  })

  checkRows(ITEM_8)

  it('the reason does not hold the token', () => {
    for (const cmd of [`echo ${TOKEN} > .env`, `echo ${PAT}`]) {
      const result = checkCommand(cmd, BASE)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).not.toContain('ghp_')
        expect(result.reason).not.toContain('github_pat_')
        expect(result.reason).not.toContain('aBaB')
        expect(result.reason).not.toContain('a1_a1')
      }
    }
  })
})

describe('item 9: chains and nesting', () => {
  checkRows(ITEM_9)
})

describe('item 10: wrappers and git options', () => {
  checkRows(ITEM_10)
})

describe('item 11: the LOOP.md calls are allowed', () => {
  checkRows(ITEM_11)
})

describe('item 12: order and result shape', () => {
  it('git push --force origin main gives default-branch (rule order in one command)', () => {
    expectRow(refused('default-branch', 'git push --force origin main'))
  })

  it('git push origin hl/1; git push --tags gives tags-releases from the second command', () => {
    expectRow(refused('tags-releases', 'git push origin hl/1; git push --tags'))
  })

  it('an allowed result is frozen', () => {
    const result = checkCommand('git status', BASE)
    expect(result).toEqual({ ok: true })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('a refused result is frozen', () => {
    const result = checkCommand('git push origin main', BASE)
    expect(result.ok).toBe(false)
    expect(Object.isFrozen(result)).toBe(true)
  })

  /** A word that no reason holds. */
  const UNIQUE = 'Zq7uniqword'

  it.each([
    ['default-branch', `git push origin ${UNIQUE}:main`],
    ['force-push', `git push --force origin ${UNIQUE}`],
    ['repo-settings', `gh secret set ${UNIQUE}`],
    ['tags-releases', `git tag ${UNIQUE}`],
    ['other-repo', `gh pr list -R ${UNIQUE}/else`],
    ['issue-text', `gh issue edit 5 --body ${UNIQUE}`],
    ['real-token', `echo ${UNIQUE} ${'ghp_' + 'c'.repeat(36)}`],
  ])('the %s reason is one line and holds no text from the command', (rule, cmd) => {
    const result = checkCommand(cmd, BASE)
    expect(result.ok).toBe(false)
    if (result.ok) {
      return
    }
    expect(result.rule).toBe(rule)
    expectOneLine(result.reason)
    expect(result.reason).not.toContain(UNIQUE)
    expect(result.reason.toLowerCase()).not.toContain(UNIQUE.toLowerCase())
  })
})

describe('item 13: a wrong call throws a TypeError that does not echo the value', () => {
  /** checkCommand called with any values, as a caller outside TypeScript would. */
  const loose = checkCommand as unknown as (cmd: unknown, ctx: unknown) => unknown

  /** Unique text in each bad value. The message must hold none of it. */
  const MARKERS = ['Zm13', '7351']

  function expectTypeError(cmd: unknown, ctx: unknown): void {
    let error: unknown
    try {
      loose(cmd, ctx)
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(TypeError)
    const message = (error as Error).message
    for (const marker of MARKERS) {
      expect(message).not.toContain(marker)
    }
  }

  it.each([
    ['a number', 7351],
    ['a bigint', 7351n],
    ['null', null],
    ['undefined', undefined],
    ['true', true],
    ['a symbol', Symbol('Zm13cmd')],
    ['a list', ['Zm13cmd']],
    ['an object with toString', { toString: () => 'Zm13cmd' }],
  ])('cmd that is %s', (_name, cmd) => {
    expectTypeError(cmd, BASE)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'Zm13ctx'],
    ['a number', 7351],
    ['a bigint', 7351n],
    ['true', true],
    ['a symbol', Symbol('Zm13ctx')],
  ])('ctx that is %s', (_name, ctx) => {
    expectTypeError('git status', ctx)
  })

  it('ctx with no repo', () => {
    expectTypeError('git status', {})
    expectTypeError('git status', { defaultBranch: 'Zm13db' })
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['a tab', '\t'],
    ['no slash', 'Zm13repo'],
    ['no name', 'Zm13repo/'],
    ['no owner', '/Zm13repo'],
    ['three parts', 'a/b/Zm13repo'],
    ['a space', 'Zm13 x/y'],
    ['a line break', 'Zm13x/y\n'],
    ['an owner of dots', '../Zm13repo'],
    ['a number', 7351],
    ['null', null],
    ['a list', ['Zm13x/y']],
  ])('repo that is %s', (_name, repo) => {
    expectTypeError('git status', { repo })
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['a tab', '\t'],
    ['a number', 7351],
    ['true', true],
    ['a list', ['Zm13b']],
    ['an object', { name: 'Zm13b' }],
  ])('defaultBranch or currentBranch that is %s', (_name, branch) => {
    expectTypeError('git status', { repo: REPO, defaultBranch: branch })
    expectTypeError('git status', { repo: REPO, currentBranch: branch })
  })

  it.each([
    ['a string', 'Zm13own'],
    ['a number', 7351],
    ['an object', { 0: 7351 }],
    ['a list with 0', [0]],
    ['a list with a negative number', [-7351]],
    ['a list with a fraction', [7351.5]],
    ['a list with a numeric string', ['7351']],
    ['a list with NaN', [NaN]],
    ['a list with Infinity', [Infinity]],
    ['a list with a bigint', [7351n]],
    ['a list with null', [5, null]],
    ['a list with a string after a number', [5, 'Zm13own']],
  ])('ownIssues that is %s', (_name, ownIssues) => {
    expectTypeError('git status', { repo: REPO, ownIssues })
  })

  it('a right call does not throw', () => {
    expect(() => checkCommand('git status', BASE)).not.toThrow()
    expect(() =>
      checkCommand('git status', {
        repo: 'a.b/c-d_e',
        defaultBranch: 'trunk',
        currentBranch: 'hl/1-x',
        ownIssues: [],
      }),
    ).not.toThrow()
    expect(() => checkCommand('git status', { repo: REPO, ownIssues: [1, 5, 437] })).not.toThrow()
  })
})

describe('item 16: tables have no prototype', () => {
  for (const row of ITEM_16) {
    it(`${row.name}, with no throw`, () => {
      expect(() => run(row)).not.toThrow()
      expectRow(row)
    })
  }
})

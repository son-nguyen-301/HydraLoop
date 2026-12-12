// The never-rules checker (HL-214): checkCommand reads one shell command line and says which
// built-in never-rule (D-046) it breaks, if any. hydraloop push (HL-215) and the Claude Code
// hook (HL-1013) call it.
//
// Pure: it reads text only. It runs no process, reads no file and calls no network. It is a
// deny-list that guards against mistakes; it is not a sandbox. The full rules are in
// .hydraloop/specs/HL-214/design.md.
//
// It does not see:
// - commands other than git and gh (curl to api.github.com, other tools), and git clone or
//   git fetch of another repo;
// - variables, command output used as text, aliases, scripts, and remotes from git config (a
//   remote name such as origin is trusted);
// - git push origin <tag> when the tag does not look like a version;
// - git push with no refspec, or with HEAD or @, when ctx.currentBranch is not given;
// - text deeper than 3 levels of substitutions, sh -c, eval or env -S; a heredoc, a
//   here-string or a pipe fed to a shell (bash <<EOF, bash <<< "...", ... | bash); find -exec;
//   a case pattern's `)` inside a substitution, which ends the substitution early; an escaped
//   backtick nested inside backticks;
// - an --input body beyond the checks that count it;
// - git subtree push, git send-pack and git push --prune;
// - whether a repo part that holds a variable or a substitution names another repo (the path
//   under it is still judged), and GH_REPO set in an earlier command line or the environment;
// - REST settings paths not on the repo-settings list;
// - GitHub hosts other than github.com in gh URL arguments;
// - npm publish (not a built-in rule) and the never extras from config (text only, D-047).
// no graphql: it does not see gh api graphql either.
//
// A ctx field set to null counts as set, so a null defaultBranch, currentBranch or ownIssues
// throws the same TypeError as any other wrong value.

import { repoName } from '../config/kinds.js'
import type { NeverRuleId } from './builtin.js'
import { splitCommands, type SimpleCommand } from './shell.js'
import {
  hasTokenShape,
  isGitHubUrl,
  isGitUrl,
  parseRepo,
  repoFromGhArg,
  repoFromGitUrl,
  sameRepo,
  type RepoName,
} from './targets.js'

/** What the checker knows about the run. */
export interface CheckContext {
  /** The config's repo, `owner/name`. Required. */
  readonly repo: string
  /** The default branch. `main` is always refused too. Default: `main`. */
  readonly defaultBranch?: string
  /** The branch checked out now, if the caller knows it. */
  readonly currentBranch?: string
  /** Issue numbers whose text the caller wrote. Default: none. */
  readonly ownIssues?: readonly number[]
}

/** Ok, or the broken rule with a fixed one-line reason. Frozen. */
export type CheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly rule: NeverRuleId; readonly reason: string }

/** The checked context, with defaults filled. */
interface Ctx {
  readonly repo: RepoName
  readonly protectedBranches: ReadonlySet<string>
  readonly currentBranch: string | null
  readonly ownIssues: ReadonlySet<number>
}

/** A rule reads one simple command and gives a reason, or null. */
type WordRule = (command: SimpleCommand, ctx: Ctx) => string | null

const REASONS = {
  pushDefault: 'git push names main or the default branch.',
  pushAll: 'git push --all, --branches or --mirror also pushes main.',
  pushMatching: 'git push names every matching branch, main included.',
  pushCurrent: 'git push from main or the default branch pushes to it.',
  pushForce: 'git push forces the push.',
  pushTags: 'git push pushes tags.',
  pushTagRef: 'git push names a tag.',
  tagWrite: 'git tag makes, moves or deletes a tag.',
  pushOtherRepo: 'git push names a URL of another repo.',
  ghRepoSync: 'gh repo sync moves the default branch.',
  ghApiDefault: 'gh api writes to main or the default branch.',
  ghApiForce: 'gh api forces a branch update.',
  ghRepoSettings: 'gh changes repo settings, branch protection or secrets.',
  ghRelease: 'gh release is refused.',
  ghApiTags: 'gh api writes a tag or a release.',
  ghOtherRepo: 'gh names another repo.',
  ghRepoNew: 'gh repo create and gh repo fork make another repo.',
  issueText: 'gh edits the title or body of an issue it did not write.',
  realToken: 'the command holds what looks like a real GitHub token.',
} as const

// ---------------------------------------------------------------- git

/** git's own options that take a next word. */
const GIT_VALUED: ReadonlySet<string> = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--config-env',
  '--exec-path',
  '--attr-source',
  '--list-cmds',
])

/** The git subcommand and its arguments, or null when the command is not git. */
function gitArgs(command: SimpleCommand): { sub: string; args: readonly string[] } | null {
  const words = command.words
  if (words[0] !== 'git') return null
  let i = 1
  while (i < words.length && words[i].startsWith('-')) {
    i += GIT_VALUED.has(words[i]) ? 2 : 1
  }
  if (i >= words.length) return null
  return { sub: words[i], args: words.slice(i + 1) }
}

/** git push options that take a next word, long form. */
const PUSH_VALUED_LONG: ReadonlySet<string> = new Set([
  '--repo',
  '--push-option',
  '--receive-pack',
  '--exec',
])

/** The long options of git push. git also takes a unique prefix of one (`--tag` for `--tags`). */
const PUSH_LONG: readonly string[] = [
  '--all',
  '--branches',
  '--mirror',
  '--delete',
  '--tags',
  '--follow-tags',
  '--no-follow-tags',
  '--dry-run',
  '--porcelain',
  '--force',
  '--force-with-lease',
  '--no-force-with-lease',
  '--force-if-includes',
  '--no-force-if-includes',
  '--repo',
  '--set-upstream',
  '--thin',
  '--no-thin',
  '--quiet',
  '--verbose',
  '--progress',
  '--no-progress',
  '--prune',
  '--no-prune',
  '--verify',
  '--no-verify',
  '--signed',
  '--no-signed',
  '--atomic',
  '--no-atomic',
  '--push-option',
  '--receive-pack',
  '--exec',
  '--recurse-submodules',
  '--no-recurse-submodules',
  '--ipv4',
  '--ipv6',
]

/** The full name of a git push long option: itself, or the one option it is a unique prefix of. */
function pushOption(name: string): string {
  if (PUSH_LONG.includes(name)) return name
  const matches = PUSH_LONG.filter((option) => option.startsWith(name))
  return matches.length === 1 ? matches[0] : name
}

interface Push {
  readonly flags: ReadonlySet<string>
  readonly force: boolean
  readonly repos: readonly string[]
  readonly refspecs: readonly string[]
  readonly hasRepository: boolean
}

/** Reads git push arguments: options anywhere before `--`, then the repository and refspecs. */
function readPush(args: readonly string[]): Push {
  const flags = new Set<string>()
  const repos: string[] = []
  const positional: string[] = []
  let force = false
  let options = true
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i]
    if (options && word === '--') {
      options = false
      continue
    }
    if (options && word.startsWith('--')) {
      const eq = word.indexOf('=')
      const name = pushOption(eq < 0 ? word : word.slice(0, eq))
      flags.add(name)
      if (name === '--force' || name === '--force-with-lease') force = true
      if (PUSH_VALUED_LONG.has(name)) {
        const value = eq < 0 ? args[i + 1] : word.slice(eq + 1)
        if (eq < 0) i += 1
        if (name === '--repo' && value !== undefined) repos.push(value)
      }
      continue
    }
    if (options && word.startsWith('-') && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        const letter = word[k]
        if (letter === 'o') {
          if (k === word.length - 1) i += 1
          break
        }
        flags.add('-' + letter)
        if (letter === 'f') force = true
      }
      continue
    }
    positional.push(word)
  }
  // The shell expands one `{a,b}` group in a refspec into several refspecs.
  const refspecs = positional.slice(1).flatMap(expandBraces)
  const hasRepository = positional.length > 0
  if (hasRepository) repos.push(positional[0])
  return { flags, force, repos, refspecs, hasRepository }
}

/** A word with one `{a,b}` group, expanded as the shell does; any other word as is. */
function expandBraces(word: string): string[] {
  const open = word.indexOf('{')
  const close = open < 0 ? -1 : word.indexOf('}', open)
  if (close < 0) return [word]
  const inner = word.slice(open + 1, close)
  if (!inner.includes(',')) return [word]
  const head = word.slice(0, open)
  const tail = word.slice(close + 1)
  return inner.split(',').map((part) => head + part + tail)
}

/** The target of a refspec, with `+` and `refs/heads/` dropped; src when there is no colon. */
function refTarget(refspec: string, ctx: Ctx): { src: string; dst: string } {
  const spec = refspec.startsWith('+') ? refspec.slice(1) : refspec
  const colon = spec.indexOf(':')
  const src = colon < 0 ? spec : spec.slice(0, colon)
  let dst = colon < 0 ? spec : spec.slice(colon + 1)
  if (colon < 0 && (dst === 'HEAD' || dst === '@') && ctx.currentBranch !== null) {
    dst = ctx.currentBranch
  }
  return { src, dst }
}

/** A branch name with `refs/heads/` or `heads/` dropped, as git reads a push target. */
function branchName(ref: string): string {
  if (ref.startsWith('refs/heads/')) return ref.slice('refs/heads/'.length)
  return ref.startsWith('heads/') ? ref.slice('heads/'.length) : ref
}

const VERSION_TAG = /^v\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.-]+)?$|^\d+(?:\.\d+)+(?:[-+][0-9A-Za-z.-]+)?$/

function isTagRef(ref: string): boolean {
  return ref.startsWith('refs/tags/') || VERSION_TAG.test(ref)
}

/** The tag rule for git tag: refuses make, move and delete. */
const TAG_VALUED: ReadonlySet<string> = new Set([
  '-m',
  '-F',
  '-u',
  '--message',
  '--file',
  '--local-user',
  '--sort',
  '--format',
  '--contains',
  '--no-contains',
  '--merged',
  '--no-merged',
  '--points-at',
  '--cleanup',
  '--trailer',
])
const TAG_WRITE_LONG: ReadonlySet<string> = new Set([
  '--annotate',
  '--sign',
  '--local-user',
  '--force',
  '--delete',
  '--message',
  '--file',
  '--edit',
  '--create-reflog',
])
const TAG_WRITE_SHORT = 'asufdmFe'
const TAG_LIST_LONG: ReadonlySet<string> = new Set([
  '--verify',
  '--list',
  '--contains',
  '--no-contains',
  '--merged',
  '--no-merged',
  '--points-at',
  '--format',
])

function tagWrites(args: readonly string[]): boolean {
  let write = false
  let list = false
  let name = false
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i]
    if (word === '--') {
      if (i + 1 < args.length) name = true
      break
    }
    if (word.startsWith('--')) {
      const eq = word.indexOf('=')
      const opt = eq < 0 ? word : word.slice(0, eq)
      if (TAG_WRITE_LONG.has(opt)) write = true
      if (TAG_LIST_LONG.has(opt)) list = true
      if (eq < 0 && TAG_VALUED.has(opt)) i += 1
      continue
    }
    if (word.startsWith('-') && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        const letter = word[k]
        if (letter === 'l' || letter === 'v') list = true
        if (letter === 'n') {
          list = true
          break
        }
        if (TAG_WRITE_SHORT.includes(letter)) write = true
        if (letter === 'm' || letter === 'F' || letter === 'u') {
          if (k === word.length - 1) i += 1
          break
        }
      }
      continue
    }
    name = true
  }
  return write || (name && !list)
}

// ---------------------------------------------------------------- gh

/** gh api options that take a next word. */
const API_VALUED: ReadonlySet<string> = new Set([
  '-X',
  '--method',
  '-H',
  '--header',
  '-f',
  '--raw-field',
  '-F',
  '--field',
  '--input',
  '-q',
  '--jq',
  '-t',
  '--template',
  '-p',
  '--preview',
  '--hostname',
  '--cache',
])
const API_SHORT_VALUED = 'XHfFqtp'

interface GhCall {
  /** The first one or two words that are not options: `issue edit`, `api`. */
  readonly path: readonly string[]
  /** The words after the path, -R and --repo with their values taken out. */
  readonly args: readonly string[]
  /** The -R, --repo or GH_REPO values, as given. */
  readonly repoArgs: readonly string[]
}

/** Reads a gh command: its subcommand path, its args, and the repo values it names. */
function ghCall(command: SimpleCommand): GhCall | null {
  const words = command.words
  if (words[0] !== 'gh') return null
  const path: string[] = []
  const args: string[] = []
  const repoArgs: string[] = []
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i]
    if (word === '-R' || word === '--repo') {
      if (i + 1 < words.length) repoArgs.push(words[i + 1])
      i += 1
      continue
    }
    if (word.startsWith('--repo=')) {
      repoArgs.push(word.slice('--repo='.length))
      continue
    }
    if (word.startsWith('-R') && word.length > 2) {
      // pflag also takes `-R=owner/name`.
      repoArgs.push(word[2] === '=' ? word.slice(3) : word.slice(2))
      continue
    }
    const pathDone = path.length === 2 || (path.length === 1 && path[0] === 'api')
    if (!pathDone && !word.startsWith('-') && args.length === 0) {
      path.push(word)
      continue
    }
    args.push(word)
  }
  const ghRepo = command.assigns.get('GH_REPO')
  if (repoArgs.length === 0 && ghRepo !== undefined) repoArgs.push(ghRepo)
  return { path, args, repoArgs }
}

interface ApiCall {
  readonly method: string
  readonly endpoint: readonly string[]
  /** Field values; null when the value comes from a file (`key=@file`) and is not seen. */
  readonly fields: ReadonlyMap<string, string | null>
  readonly input: boolean
  /** The --hostname value, if any. */
  readonly hostname: string | null
}

/** Reads gh api args: the method, the endpoint parts, the fields and --input. */
function readApi(args: readonly string[]): ApiCall | null {
  let method = ''
  let endpoint: string | null = null
  let input = false
  let hasField = false
  let hostname: string | null = null
  const fields = new Map<string, string | null>()
  const field = (value: string): void => {
    hasField = true
    const eq = value.indexOf('=')
    if (eq <= 0) return
    const v = value.slice(eq + 1)
    // A value from a file keeps its key; the value itself is not seen.
    fields.set(value.slice(0, eq), v.startsWith('@') ? null : v)
  }
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i]
    let name = word
    let value: string | undefined
    if (word.startsWith('--')) {
      const eq = word.indexOf('=')
      if (eq >= 0) {
        name = word.slice(0, eq)
        value = word.slice(eq + 1)
      }
    } else if (word.startsWith('-') && word.length > 2) {
      // A short cluster, read as pflag does: letters with no value (`-i`) first, then the
      // first letter that takes a value takes the rest of the word (`-iXPUT`, `-f=key=value`)
      // or the next word (`-iX PUT`).
      let k = 1
      while (k < word.length && !API_SHORT_VALUED.includes(word[k])) k += 1
      if (k < word.length) {
        name = '-' + word[k]
        const rest = word.slice(k + 1)
        value = rest === '' ? undefined : rest.startsWith('=') ? rest.slice(1) : rest
      }
    }
    if (API_VALUED.has(name)) {
      if (value === undefined) {
        value = args[i + 1] ?? ''
        i += 1
      }
      if (name === '-X' || name === '--method') method = value.toUpperCase()
      if (name === '-f' || name === '-F' || name === '--field' || name === '--raw-field')
        field(value)
      if (name === '--input') input = true
      if (name === '--hostname') hostname = value
      continue
    }
    if (word.startsWith('-')) continue
    if (endpoint === null) endpoint = word
  }
  if (endpoint === null) return null
  if (method === '') method = hasField || input ? 'POST' : 'GET'
  let path = endpoint
  if (/^https?:\/\/api\.github\.com\//i.test(path))
    path = path.replace(/^https?:\/\/api\.github\.com\//i, '')
  const q = path.indexOf('?')
  if (q >= 0) path = path.slice(0, q)
  const parts = path.split('/').filter((part) => part !== '')
  return { method, endpoint: parts, fields, input, hostname }
}

/**
 * Splits a `repos/...` endpoint into its repo and the path under it. `repos/$OWNER/$NAME/...`
 * has two unknown parts; `repos/$R/...` has one part that stands for `owner/name`, and then the
 * path is also read with the next part as the name (`alt`). The placeholders `{owner}/{repo}`
 * and `:owner/:repo` are the config's repo. Null for other paths.
 */
function splitRepoPath(
  parts: readonly string[],
  ctx: Ctx,
): { repo: RepoName; rest: readonly string[]; alt: readonly string[] | null } | null {
  if (parts[0] !== 'repos' || parts.length < 2) return null
  const owner = parts[1]
  if (owner.includes('$') && (parts.length < 3 || !parts[2].includes('$'))) {
    return {
      repo: { owner, name: owner },
      rest: parts.slice(2),
      alt: parts.length > 2 ? parts.slice(3) : null,
    }
  }
  if (parts.length < 3) return null
  const name = parts[2]
  if ((owner === '{owner}' || owner === ':owner') && (name === '{repo}' || name === ':repo')) {
    return { repo: ctx.repo, rest: parts.slice(3), alt: null }
  }
  return { repo: { owner, name }, rest: parts.slice(3), alt: null }
}

/** True when a repo part is unknown: it holds a variable or a substitution. */
function unknownRepo(repo: RepoName): boolean {
  return repo.owner.includes('$') || repo.name.includes('$')
}

/** True when the repo is known and is not the config's repo. Another host is another repo. */
function isOtherRepo(repo: (RepoName & { readonly host?: string }) | null, ctx: Ctx): boolean {
  if (repo === null || unknownRepo(repo)) return false
  if (repo.host !== undefined && repo.host !== 'github.com') return true
  return !sameRepo(repo, ctx.repo)
}

/** gh options whose value is text, never a target. */
const GH_TEXT_OPTIONS: ReadonlySet<string> = new Set([
  '-b',
  '--body',
  '-t',
  '--title',
  '-F',
  '--body-file',
  '--subject',
  '-n',
  '--notes',
  '--notes-file',
  '-m',
  '--message',
  '-S',
  '--search',
  '-q',
  '--jq',
  '--template',
])

/** The words of gh args that are not the value of a text option. */
function ghTargets(args: readonly string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i += 1) {
    if (GH_TEXT_OPTIONS.has(args[i])) {
      i += 1
      continue
    }
    out.push(args[i])
  }
  return out
}

/** The first word of gh args that is not an option or an option value we know. */
function firstPositional(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    if (GH_TEXT_OPTIONS.has(args[i])) {
      i += 1
      continue
    }
    if (!args[i].startsWith('-')) return args[i]
  }
  return undefined
}

const REPO_SETTINGS_SUBS: ReadonlySet<string> = new Set([
  'edit',
  'delete',
  'rename',
  'archive',
  'unarchive',
  'deploy-key',
  'autolink',
])

/** Paths under repos/O/R/ whose writes change settings. A `*` matches one part. */
const SETTINGS_PATHS: readonly (readonly string[])[] = [
  ['rulesets'],
  ['actions', 'secrets'],
  ['actions', 'variables'],
  ['actions', 'permissions'],
  ['dependabot', 'secrets'],
  ['codespaces', 'secrets'],
  ['environments'],
  ['collaborators'],
  ['hooks'],
  ['keys'],
  ['topics'],
  ['transfer'],
  ['pages'],
  ['vulnerability-alerts'],
  ['automated-security-fixes'],
  ['autolinks'],
]

/** True when `parts` starts with `prefix`, `*` matching any one part. */
function startsWithPath(parts: readonly string[], prefix: readonly string[]): boolean {
  if (parts.length < prefix.length) return false
  return prefix.every((part, i) => part === '*' || part === parts[i])
}

/** The ref of a `git/refs/heads/<branch>` path, or null. */
function headsRef(rest: readonly string[]): string | null {
  return startsWithPath(rest, ['git', 'refs', 'heads']) && rest.length > 3
    ? rest.slice(3).join('/')
    : null
}

/**
 * True when the field is set and its value passes the test. A value from a file is not seen,
 * so it counts as passing.
 */
function fieldIs(api: ApiCall, key: string, test: (value: string) => boolean): boolean {
  const value = api.fields.get(key)
  return value !== undefined && (value === null || test(value))
}

function isWrite(api: ApiCall): boolean {
  return api.method !== 'GET' && api.method !== 'HEAD'
}

/** The readings of the path under repos/O/R/ of an api call: one, or two for `repos/$R/x/...`. */
function repoRests(api: ApiCall, ctx: Ctx): readonly (readonly string[])[] {
  const split = splitRepoPath(api.endpoint, ctx)
  if (split === null) return []
  return split.alt === null ? [split.rest] : [split.rest, split.alt]
}

/** no graphql: the issue numbers gh issue edit names: whole numbers or github.com issue URLs. */
function editedIssues(args: readonly string[]): number[] {
  const out: number[] = []
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i]
    if (word.startsWith('-')) {
      // no graphql: every gh issue edit option takes a value, except --remove-milestone.
      // A joined value (`--body=x`, `-bx`) is in the same word.
      const joined = word.includes('=') || (!word.startsWith('--') && word.length > 2)
      if (!joined && word !== '--remove-milestone') i += 1
      continue
    }
    const url = /\/issues\/(\d+)(?:[/?#]|$)/.exec(word)
    const text = url ? url[1] : word
    if (/^\d+$/.test(text)) out.push(Number(text))
  }
  return out
}

const ISSUE_TEXT_OPTIONS: ReadonlySet<string> = new Set([
  '--title',
  '-t',
  '--body',
  '-b',
  '--body-file',
  '-F',
])

/** True when an issue edit sets the title or body, also with a joined value (`-bx`, `--body=x`). */
function hasIssueTextOption(args: readonly string[]): boolean {
  return args.some((word) => {
    const eq = word.indexOf('=')
    if (ISSUE_TEXT_OPTIONS.has(eq < 0 ? word : word.slice(0, eq))) return true
    return !word.startsWith('--') && word.length > 2 && ISSUE_TEXT_OPTIONS.has(word.slice(0, 2))
  })
}

// ---------------------------------------------------------------- the rules

const defaultBranch: WordRule = (command, ctx) => {
  const git = gitArgs(command)
  if (git !== null && git.sub === 'push') {
    const push = readPush(git.args)
    if (push.flags.has('--all') || push.flags.has('--branches') || push.flags.has('--mirror')) {
      return REASONS.pushAll
    }
    for (const refspec of push.refspecs) {
      const bare = refspec.startsWith('+') ? refspec.slice(1) : refspec
      if (bare === ':') return REASONS.pushMatching
      const { dst } = refTarget(refspec, ctx)
      if (dst.includes('*')) return REASONS.pushMatching
      if (ctx.protectedBranches.has(branchName(dst))) return REASONS.pushDefault
    }
    if (
      push.refspecs.length === 0 &&
      ctx.currentBranch !== null &&
      ctx.protectedBranches.has(ctx.currentBranch)
    ) {
      return REASONS.pushCurrent
    }
    return null
  }
  const gh = ghCall(command)
  if (gh === null) return null
  if (gh.path[0] === 'repo' && gh.path[1] === 'sync') return REASONS.ghRepoSync
  if (gh.path[0] !== 'api') return null
  const api = readApi(gh.args)
  if (api === null || !isWrite(api)) return null
  const isProtected = (value: string): boolean => ctx.protectedBranches.has(branchName(value))
  for (const rest of repoRests(api, ctx)) {
    if (rest[0] === 'contents') {
      if (api.input || !api.fields.has('branch') || fieldIs(api, 'branch', isProtected)) {
        return REASONS.ghApiDefault
      }
    }
    if (
      rest.length === 1 &&
      rest[0] === 'merges' &&
      (api.input || fieldIs(api, 'base', isProtected))
    ) {
      return REASONS.ghApiDefault
    }
    // merge-upstream is the REST form of gh repo sync: with no branch it moves the default one.
    if (
      rest.length === 1 &&
      rest[0] === 'merge-upstream' &&
      (api.input || !api.fields.has('branch') || fieldIs(api, 'branch', isProtected))
    ) {
      return REASONS.ghApiDefault
    }
    const head = headsRef(rest)
    if (head !== null && isProtected(head)) return REASONS.ghApiDefault
  }
  return null
}

const forcePush: WordRule = (command, ctx) => {
  const git = gitArgs(command)
  if (git !== null && git.sub === 'push') {
    const push = readPush(git.args)
    if (push.force || push.flags.has('--mirror')) return REASONS.pushForce
    if (push.refspecs.some((refspec) => refspec.startsWith('+'))) return REASONS.pushForce
    return null
  }
  const gh = ghCall(command)
  if (gh === null) return null
  if (gh.path[0] === 'repo' && gh.path[1] === 'sync' && gh.args.includes('--force')) {
    return REASONS.pushForce
  }
  if (gh.path[0] !== 'api') return null
  const api = readApi(gh.args)
  if (api === null || !isWrite(api)) return null
  if (!repoRests(api, ctx).some((rest) => headsRef(rest) !== null)) return null
  if (api.input || fieldIs(api, 'force', (value) => value === 'true')) return REASONS.ghApiForce
  return null
}

const repoSettings: WordRule = (command, ctx) => {
  const gh = ghCall(command)
  if (gh === null) return null
  const [group, sub] = gh.path
  if (group === 'secret') return REASONS.ghRepoSettings
  if (group === 'repo' && sub !== undefined && REPO_SETTINGS_SUBS.has(sub))
    return REASONS.ghRepoSettings
  if (group === 'variable' && (sub === 'set' || sub === 'delete')) return REASONS.ghRepoSettings
  if (group === 'workflow' && (sub === 'enable' || sub === 'disable')) return REASONS.ghRepoSettings
  if (group !== 'api') return null
  const api = readApi(gh.args)
  if (api === null || !isWrite(api)) return null
  const parts = api.endpoint
  const rests = repoRests(api, ctx)
  if (rests.length > 0) {
    // The repo itself only on the first reading, so POST repos/$R/pulls stays allowed.
    if (rests[0].length === 0) return REASONS.ghRepoSettings
    for (const rest of rests) {
      if (SETTINGS_PATHS.some((prefix) => startsWithPath(rest, prefix)))
        return REASONS.ghRepoSettings
      const last = rest[rest.length - 1]
      if (
        startsWithPath(rest, ['actions', 'workflows']) &&
        (last === 'enable' || last === 'disable')
      ) {
        return REASONS.ghRepoSettings
      }
      // A branch name may hold `/`, so protection and rename match as any later whole part.
      if (
        rest[0] === 'branches' &&
        rest.slice(2).some((part) => part === 'protection' || part === 'rename')
      ) {
        return REASONS.ghRepoSettings
      }
    }
    return null
  }
  if (
    startsWithPath(parts, ['orgs', '*', 'actions', 'secrets']) ||
    startsWithPath(parts, ['orgs', '*', 'actions', 'variables']) ||
    startsWithPath(parts, ['orgs', '*', 'dependabot', 'secrets']) ||
    startsWithPath(parts, ['user', 'codespaces', 'secrets'])
  ) {
    return REASONS.ghRepoSettings
  }
  return null
}

const tagsReleases: WordRule = (command, ctx) => {
  const git = gitArgs(command)
  if (git !== null) {
    if (git.sub === 'tag') return tagWrites(git.args) ? REASONS.tagWrite : null
    if (git.sub !== 'push') return null
    const push = readPush(git.args)
    if (push.flags.has('--tags') || push.flags.has('--follow-tags') || push.flags.has('--mirror')) {
      return REASONS.pushTags
    }
    for (const refspec of push.refspecs) {
      if (refspec === 'tag') return REASONS.pushTagRef
      const spec = refspec.startsWith('+') ? refspec.slice(1) : refspec
      const colon = spec.indexOf(':')
      const sides = colon < 0 ? [spec] : [spec.slice(0, colon), spec.slice(colon + 1)]
      if (sides.some(isTagRef)) return REASONS.pushTagRef
    }
    return null
  }
  const gh = ghCall(command)
  if (gh === null) return null
  if (gh.path[0] === 'release') return REASONS.ghRelease
  if (gh.path[0] !== 'api') return null
  const api = readApi(gh.args)
  if (api === null || !isWrite(api)) return null
  const rests = repoRests(api, ctx)
  if (rests.length === 0) return null
  if ([...api.fields.values()].some((value) => value !== null && value.startsWith('refs/tags/')))
    return REASONS.ghApiTags
  for (const rest of rests) {
    if (
      rest[0] === 'releases' ||
      startsWithPath(rest, ['git', 'tags']) ||
      startsWithPath(rest, ['git', 'refs', 'tags'])
    ) {
      return REASONS.ghApiTags
    }
    if (
      (api.input || api.fields.get('ref') === null) &&
      api.method === 'POST' &&
      rest.length === 2 &&
      rest[0] === 'git' &&
      rest[1] === 'refs'
    ) {
      return REASONS.ghApiTags
    }
  }
  return null
}

const ASSIGN_ONLY: ReadonlySet<string> = new Set([
  'export',
  'declare',
  'typeset',
  'readonly',
  'local',
])

const otherRepo: WordRule = (command, ctx) => {
  const words = command.words
  const ghRepo = command.assigns.get('GH_REPO')
  if (ghRepo !== undefined && (words.length === 0 || ASSIGN_ONLY.has(words[0]))) {
    if (isOtherRepo(repoFromGhArg(ghRepo), ctx)) return REASONS.ghOtherRepo
  }
  const git = gitArgs(command)
  if (git !== null) {
    if (git.sub !== 'push') return null
    const push = readPush(git.args)
    for (const repo of push.repos) {
      if (!isGitUrl(repo)) continue
      const named = repoFromGitUrl(repo)
      if (named === null) return REASONS.pushOtherRepo
      if (unknownRepo(named)) continue
      if (named.host !== 'github.com' || !sameRepo(named, ctx.repo)) return REASONS.pushOtherRepo
    }
    return null
  }
  const gh = ghCall(command)
  if (gh === null) return null
  // GH_HOST sends every gh call to that host, as --hostname does for gh api.
  const ghHost = command.assigns.get('GH_HOST')
  if (ghHost !== undefined && !ghHost.includes('$') && ghHost.toLowerCase() !== 'github.com') {
    return REASONS.ghOtherRepo
  }
  for (const value of gh.repoArgs) {
    if (isOtherRepo(repoFromGhArg(value), ctx)) return REASONS.ghOtherRepo
  }
  const [group, sub] = gh.path
  if (group === 'repo' && (sub === 'create' || sub === 'fork')) return REASONS.ghRepoNew
  if (group === 'repo' && sub !== undefined) {
    const target = firstPositional(gh.args)
    if (target !== undefined && isOtherRepo(repoFromGhArg(target), ctx)) return REASONS.ghOtherRepo
  }
  if (group === 'issue' && sub === 'transfer') {
    const positional = ghTargets(gh.args).filter((word) => !word.startsWith('-'))
    const target = positional[1]
    if (target !== undefined && isOtherRepo(repoFromGhArg(target), ctx)) return REASONS.ghOtherRepo
  }
  if (group === 'api') {
    const api = readApi(gh.args)
    if (api === null) return null
    // A host other than github.com is another repo, as on the git side.
    const host = api.hostname === null ? 'github.com' : api.hostname.toLowerCase()
    if (host !== 'github.com' && !host.includes('$')) return REASONS.ghOtherRepo
    if (isOtherRepo(splitRepoPath(api.endpoint, ctx)?.repo ?? null, ctx)) return REASONS.ghOtherRepo
    if (!isWrite(api)) return null
    const parts = api.endpoint
    if (
      parts[0] === 'repositories' ||
      startsWithPath(parts, ['user', 'repos']) ||
      startsWithPath(parts, ['orgs', '*', 'repos']) ||
      repoRests(api, ctx).some(
        (rest) => rest.length === 1 && (rest[0] === 'forks' || rest[0] === 'generate'),
      )
    ) {
      return REASONS.ghOtherRepo
    }
    return null
  }
  for (const word of ghTargets(gh.args)) {
    if (isGitHubUrl(word) && isOtherRepo(repoFromGhArg(word), ctx)) return REASONS.ghOtherRepo
  }
  return null
}

const issueText: WordRule = (command, ctx) => {
  const gh = ghCall(command)
  if (gh === null) return null
  if (gh.path[0] === 'issue' && gh.path[1] === 'edit') {
    if (!hasIssueTextOption(gh.args)) return null
    const issues = editedIssues(gh.args)
    if (issues.length === 0 || issues.some((n) => !ctx.ownIssues.has(n))) return REASONS.issueText
    return null
  }
  if (gh.path[0] !== 'api') return null
  const api = readApi(gh.args)
  if (api === null || !isWrite(api)) return null
  if (!api.input && !api.fields.has('title') && !api.fields.has('body')) return null
  for (const rest of repoRests(api, ctx)) {
    if (rest.length !== 2 || rest[0] !== 'issues' || !/^\d+$/.test(rest[1])) continue
    if (!ctx.ownIssues.has(Number(rest[1]))) return REASONS.issueText
  }
  return null
}

/** The word rules, in D-046 order. real-token reads the raw text after them. */
const WORD_RULES: readonly (readonly [NeverRuleId, WordRule])[] = [
  ['default-branch', defaultBranch],
  ['force-push', forcePush],
  ['repo-settings', repoSettings],
  ['tags-releases', tagsReleases],
  ['other-repo', otherRepo],
  ['issue-text', issueText],
]

// ---------------------------------------------------------------- the entry

const OK: CheckResult = Object.freeze({ ok: true })

function refuse(rule: NeverRuleId, reason: string): CheckResult {
  return Object.freeze({ ok: false, rule, reason })
}

function isBranchText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** Checks the context and fills its defaults. Throws a TypeError with a fixed message. */
function readContext(ctx: unknown): Ctx {
  if (typeof ctx !== 'object' || ctx === null) {
    throw new TypeError('checkCommand: ctx must be an object')
  }
  const raw = ctx as Record<string, unknown>
  // The hydraloop.yaml rule for `repo` (src/core/config/kinds.ts).
  const repo =
    typeof raw.repo === 'string' && repoName.safeParse(raw.repo).success
      ? parseRepo(raw.repo)
      : null
  if (repo === null) {
    throw new TypeError('checkCommand: ctx.repo must be owner/name')
  }
  if (raw.defaultBranch !== undefined && !isBranchText(raw.defaultBranch)) {
    throw new TypeError('checkCommand: ctx.defaultBranch must be a non-blank string')
  }
  if (raw.currentBranch !== undefined && !isBranchText(raw.currentBranch)) {
    throw new TypeError('checkCommand: ctx.currentBranch must be a non-blank string')
  }
  const own = raw.ownIssues
  if (
    own !== undefined &&
    (!Array.isArray(own) ||
      !own.every((n) => typeof n === 'number' && Number.isInteger(n) && n > 0))
  ) {
    throw new TypeError('checkCommand: ctx.ownIssues must be a list of positive whole numbers')
  }
  const protectedBranches = new Set(['main'])
  if (typeof raw.defaultBranch === 'string') protectedBranches.add(branchName(raw.defaultBranch))
  return {
    repo,
    protectedBranches,
    currentBranch: typeof raw.currentBranch === 'string' ? branchName(raw.currentBranch) : null,
    ownIssues: new Set((own as number[] | undefined) ?? []),
  }
}

/**
 * Checks one shell command line against the built-in never-rules (D-046). Gives `{ ok: true }`,
 * or the first broken rule with a fixed one-line reason that never echoes the command. Word
 * rules run per simple command, left to right, in D-046 order; real-token reads the raw text
 * last. Throws a TypeError with a fixed message on a wrong call.
 */
export function checkCommand(cmd: string, ctx: CheckContext): CheckResult {
  if (typeof cmd !== 'string') throw new TypeError('checkCommand: cmd must be a string')
  const checked = readContext(ctx)
  for (const command of splitCommands(cmd)) {
    for (const [rule, check] of WORD_RULES) {
      const reason = check(command, checked)
      if (reason !== null) return refuse(rule, reason)
    }
  }
  if (hasTokenShape(cmd)) return refuse('real-token', REASONS.realToken)
  return OK
}

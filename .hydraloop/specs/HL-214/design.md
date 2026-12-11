# Design: HL-214 Write the command checker for git and gh

## Goal

One pure function in the core, `checkCommand(cmd, ctx)`, reads a shell command line and says whether it breaks a built-in never-rule (D-046), and which. `hydraloop push` (HL-215) and the Claude Code PreToolUse hook (HL-1013) call it. It reads text only. It runs no process, reads no file and calls no network.

It guards against mistakes. It is not a sandbox: an agent that means to step around it can (a script, an alias, a variable). The design says plainly what it cannot see.

## Parts

Three files in `src/core/never/`:

| File | What it holds |
| --- | --- |
| `shell.ts` | `splitCommands(cmd)`: the small shell word splitter. Text in, a list of simple commands out, each a list of words. |
| `check.ts` | `checkCommand(cmd, ctx)`, the context and result types, and one rule function per built-in rule. |
| `targets.ts` | Small readers shared by the rules: the GitHub `owner/name` a URL or `-R` value names, the A-Z fold compare (D-042), the token shapes. |

`src/core/index.ts` exports `checkCommand` and its types. `splitCommands` and the readers are not exported from the core; the tests import them from their files.

## The interface

```ts
export interface CheckContext {
  /** The config's repo, `owner/name`. Required. */
  readonly repo: string
  /** The default branch. `main` is always refused too. Default: `main`. */
  readonly defaultBranch?: string
  /** The branch checked out now, if the caller knows it. Used for `git push` with no refspec and for `HEAD`. */
  readonly currentBranch?: string
  /** Issue numbers whose text the caller wrote. Editing their title or body is allowed. Default: none. */
  readonly ownIssues?: readonly number[]
}

export type CheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly rule: NeverRuleId; readonly reason: string }

export function checkCommand(cmd: string, ctx: CheckContext): CheckResult
```

- `reason` is one fixed line per case, for example `git push names the default branch.` It never echoes text from the command, so the caller can print it as is.
- The result is frozen.
- A wrong call throws a `TypeError` with a fixed message, as `writeMarker` does (D-019): `cmd` not a string; `ctx` not an object; `repo` not `owner/name` (the `hydraloop.yaml` rule); `defaultBranch` or `currentBranch` not a non-blank string when set; `ownIssues` not a list of positive whole numbers when set. The message never echoes a value.
- The first broken rule wins: commands left to right, and in one command the rules in D-046 order. So `git push --force origin main` gives `default-branch`.

## The splitter

shell-quote 1.12.0 does the word split: quotes, escapes and operators. A short pre-pass and post-pass fill its gaps (see the investigation).

Pre-pass, one scan over the text that tracks single quotes, double quotes and backslashes:

- An unquoted newline becomes `;`. A backslash before a newline joins the lines.
- An unquoted `#` at the start of a word starts a comment; the comment is dropped up to the newline.
- An unquoted backtick pair becomes `$(` and `)`, so its inside is a command.
- A heredoc (`<<WORD`, `<<-WORD`, `<<'WORD'`, `<<"WORD"`) keeps its `<<WORD` text and drops its body, up to the line that is only `WORD` (leading tabs dropped for `<<-`). The body is data, not a command. A heredoc with no end line drops the rest of the text.

Then `parse(text, (name) => '$' + name)`: a variable stays as the text `$NAME`, so it can never equal `main` or a repo name. A glob comes back as its pattern text.

Post-pass: split the token list into simple commands on `&&`, `||`, `;`, `|`, `|&`, `&`, `;;`, `(`, `)` and the `$` word right before a `(`. Redirections (`>`, `>>`, `<`, `2>&1` and the rest) and the word after each are dropped from the command's words.

Then each simple command is unwrapped:

- leading `NAME=value` words are dropped;
- the wrappers `env`, `command`, `exec`, `nohup`, `time`, `nice`, `timeout` and `sudo` are dropped with their own options (and, for `timeout`, the duration);
- the first word is reduced to its base name, so `/usr/bin/git` is `git`.

Nested command text is split too, at most 3 levels deep: the argument after `-c` of `sh`, `bash`, `zsh` or `dash`, and the joined arguments of `eval`. Deeper text is not split.

`splitCommands` never throws on any string. It runs in linear time in the length of the text; a test with a long input has a time limit.

## The rules

Each rule is a function `(words, ctx) => string | null`: the reason, or null. Only `git` and `gh` commands are read, except `real-token`, which reads every command.

### git

Before the subcommand, git's own options are skipped: `-C <path>`, `-c <key=value>`, `--git-dir`, `--work-tree`, `--namespace` and `--exec-path` (with `=` or a next word), and any other word that starts with `-`.

`git push` is read into: the options, the repository (the first word that is not an option), and the refspecs (the rest). Options that take a next word: `--repo`, `-o`, `--push-option`, `--receive-pack`, `--exec`. Short options can be joined (`-uf`); `-o` ends the cluster. `--` ends the options.

| Rule | git refuses |
| --- | --- |
| `default-branch` | a refspec whose target is `main` or the default branch, with or without `refs/heads/`, also as the target of `HEAD:` or `:` (delete) or `+`; `--all`, `--branches` and `--mirror`; `git push` or `git push <remote>` with no refspec, and a `HEAD` refspec, when `currentBranch` is set and is `main` or the default branch. |
| `force-push` | `--force`, `-f` (also in a cluster), `--force-with-lease` with or without `=`, `--mirror`, and a refspec that starts with `+`. |
| `tags-releases` | `git push` with `--tags`, `--follow-tags` or `--mirror`; a refspec under `refs/tags/`; the word `tag` as a refspec (`git push origin tag v1`); a refspec shaped like a version tag (`v1`, `v1.2.3`, `1.2.3`, `v2.0.0-rc.1`). `git tag` that makes, moves or deletes a tag: any of `-a`, `-s`, `-u`, `-f`, `-d`, `-m`, `-F`, `-e` and their long forms, or a tag name when not in list mode. List mode is no arguments, or `-l`, `--list`, `-n`, `--contains`, `--no-contains`, `--merged`, `--no-merged` or `--points-at`. |
| `other-repo` | `git push` (or `--repo`) to a URL whose repo is not `ctx.repo`. A URL is a word with `://`, or `user@host:path`. Its repo is the last two path parts, `.git` dropped. A remote name such as `origin`, or a local path, is not read. |

### gh

The subcommand path is the first one or two words after `gh` that are not options.

| Rule | gh refuses |
| --- | --- |
| `default-branch` | `gh repo sync` (it moves the default branch). `gh api` writes that land on the default branch: `contents/...` with no `branch` field or with `branch` set to it, `merges` with `base` set to it, and `git/refs/heads/<it>`. |
| `force-push` | `gh api` write to `git/refs/heads/...` with `force=true`. `gh repo sync --force`. |
| `repo-settings` | `gh repo edit`, `delete`, `rename`, `archive`, `unarchive`, `deploy-key`, `autolink`; every `gh secret`; `gh variable set` and `delete`. `gh api` writes to `repos/O/R` itself, and under it to `branches/*/protection`, `rulesets`, `actions/secrets`, `actions/variables`, `actions/permissions`, `dependabot/secrets`, `codespaces/secrets`, `environments`, `collaborators`, `hooks`, `keys`, `topics`, `transfer`, `pages`, `vulnerability-alerts`, `automated-security-fixes`, `autolinks`. |
| `tags-releases` | every `gh release`. `gh api` writes to `releases`, `git/tags` or `git/refs/tags/...`, and a write with a field value that starts with `refs/tags/`. |
| `other-repo` | `-R` or `--repo` that names another repo; `gh repo create` and `gh repo fork`; `gh repo <sub> <owner/name>` with another repo; an argument that is a `github.com` URL of another repo when the word before it is not an option; `gh api` on `repos/O/R/...` of another repo (any method), and writes to `user/repos`, `orgs/*/repos`, `repos/*/*/forks` and `repos/*/*/generate`. `{owner}/{repo}` and `:owner/:repo` mean the current repo. |
| `issue-text` | `gh issue edit <n>` with `--title`, `-t`, `--body`, `-b`, `--body-file` or `-F`, and a `gh api` write to `repos/O/R/issues/<n>` with a `title` or `body` field, unless `<n>` is in `ownIssues`. |

For `gh api`: the endpoint is the first word that is not an option. It may start with `/` or `https://api.github.com/`, and a `?query` is dropped. The method is `-X` or `--method`; with no method, any of `-f`, `-F`, `--field`, `--raw-field` or `--input` makes it POST, else GET. A write is any method but GET. Fields are read from `-f` and `-F` values `key=value`; a `-F key=@file` value is not read.

### Every command

| Rule | refuses |
| --- | --- |
| `real-token` | a word that holds a GitHub token shape: `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_` and 36 letters or digits, or `github_pat_` and 22 or more letters, digits or `_`. A token on a command line lands in shell history, logs or a file. HL-216 scans files for more shapes. |

## What it does not see

Written in the module comment and in the draft decision:

- variables (`$BRANCH`), command output used as text, aliases, scripts, `git config` remotes and `.git/config` (a remote name such as `origin` is trusted);
- text deeper than 3 levels of `sh -c` or `eval`;
- `npm publish` (not a built-in rule; #437 asks Son), and the `never` extras from config (text only, D-047);
- `git push --prune`, and GitHub hosts other than `github.com` in `gh` URL arguments.

## What changes for other modules

- `package.json` and `package-lock.json`: `shell-quote` `~1.12.0` in `dependencies`. The code imports `shell-quote/parse.js`, which carries only `parse` and its own types, not `index.d.ts`, which adds a global `join` overload to every array type.
- `src/core/index.ts`: exports `checkCommand`, `CheckContext`, `CheckResult`.
- `docs/architecture.md`: the core list names the checker; the planned line drops it.
- HL-215, HL-1013, HL-1014 call `checkCommand`. HL-1012 planned a second `checkCommand` in `src/core/push-rules.ts`; it can call this one instead. That is for Son's plan, not this PR.

## Options

1. **shell-quote with a pre-pass (pick).** The issue names it. It handles quotes, escapes and operators, has no dependencies and is MIT. The pre-pass is about 80 lines and fixes the four gaps the scratch test showed.
2. Own tokenizer, no dependency. About 150 lines, all ours to test. It goes against the issue's step 1.
3. shell-quote alone. Misses `a\ngit push --force` and backticks, and checks heredoc bodies as commands. Rejected.

For `issue-text` and `real-token`:

1. **Narrow checks (pick).** `issue-text` refuses title and body edits of issues the caller did not list as its own. `real-token` refuses a GitHub token shape on the command line. Each is one function, as the issue asks.
2. Always ok for these two, and leave them to HL-216 and the prompt. Then two of the seven rules have a function that checks nothing.

## Draft decisions

In `decisions.md`, no number:

1. shell-quote `~1.12.0`, imported as `shell-quote/parse.js`.
2. The `checkCommand` interface, the first-hit order, the fixed reasons, the `TypeError` on a wrong call.
3. What each rule refuses, as the tables above say, and what the checker does not see.

# Design: HL-214 Write the command checker for git and gh

## Goal

One pure function in the core, `checkCommand(cmd, ctx)`, reads a shell command line and says whether it breaks a built-in never-rule (D-046), and which. `hydraloop push` (HL-215) and the Claude Code PreToolUse hook (HL-1013) call it. It reads text only. It runs no process, reads no file and calls no network.

It guards against mistakes. It is not a sandbox: an agent that means to step around it can (a script, an alias, a variable). The design says plainly what it cannot see.

## Parts

Three files in `src/core/never/`:

| File | What it holds |
| --- | --- |
| `shell.ts` | `splitCommands(cmd)`: the small shell word splitter. Text in, a list of simple commands out. |
| `check.ts` | `checkCommand(cmd, ctx)`, the context and result types, and one rule function per built-in rule. |
| `targets.ts` | Small readers shared by the rules: the GitHub repo a URL or `-R` value names, the A-Z fold compare (D-042), the token shapes. |

`src/core/index.ts` exports `checkCommand` and its types. `splitCommands` and the readers are not exported from the core; the tests import them from their files.

Every table keyed by a word from the command (subcommands, wrappers, keywords, options) has no prototype (a `Set`, a `Map`, or `Object.create(null)`), so `constructor` or `__proto__` never match (memory `markers/null-prototype-table.md`).

## The interface

```ts
export interface CheckContext {
  /** The config's repo, `owner/name`. Required. */
  readonly repo: string
  /** The default branch. `main` is always refused too. Default: `main`. */
  readonly defaultBranch?: string
  /** The branch checked out now. Used for `git push` with no refspec and for `HEAD`. Callers should pass it; without it those pushes are not judged. */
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
- Order: the word rules (`default-branch` to `issue-text`) run per simple command, commands left to right, and in one command the rules in D-046 order. The first hit wins. So `git push --force origin main` gives `default-branch`. Only when no word rule hits does `real-token` read the raw text, so it is always last.

## The splitter

`splitCommands(cmd)` gives a list of simple commands. Each is `{ words, assigns }`: `assigns` is a `ReadonlyMap<string, string>` of the leading `NAME=value` pairs (also those given to `env`, `export` and the like; a map, so a key from the command has no prototype), `words` the command and its arguments after the unwrap below.

shell-quote 1.12.0 does the word split: quotes, escapes and operators. A pre-pass and a post-pass fill its gaps (see the investigation).

### Pre-pass

One scan over the text. It keeps a stack of contexts: plain, single quote, double quote, `$(` substitution (with its paren depth) and `$((` arithmetic.

- An unquoted newline becomes `;`. A backslash before a newline joins the lines.
- An unquoted `#` at the start of a word starts a comment; the comment is dropped up to the newline. An unquoted `#` inside a word is written as `\#`, so shell-quote keeps it in the word (`fix#12 && git push -f` stays two commands).
- Substitutions are lifted out. The inside of `$(` ... `)`, of a backtick pair, and of `<(` ... `)` and `>(` ... `)`, in plain text or inside double quotes, is cut out and split as its own text, and its commands come before the outer command. In the outer text it is replaced in place by the text `$SUBST`, which joins the word around it (`issue_id=$(...)` becomes `issue_id=$SUBST`, `HEAD:$(...)` becomes `HEAD:$SUBST`), so the outer command keeps its later words: `git push origin $(git branch --show-current) --force` is still one `git push` with `--force`. The placeholder holds `$`, so like a variable it never equals `main`, a tag or a repo. Inside the substitution the text is read as plain text, with its own quotes, comments and heredocs. Only a bare `( ... )` subshell splits the outer command.
- `$((` ... `))` is arithmetic. Unquoted or quoted, it is replaced in place by the text `$ARITH`, so its parens never split the command (`git push origin hl/$((N+1)) --force` stays one command); a `<<` in it is a shift, not a heredoc.
- `(( ... ))` at the start of a word is an arithmetic command and becomes `$ARITH` too. Arithmetic is told apart as bash does: the inner `(` must close right before the outer one (`))`). One pass with a stack finds each `(`'s match first, so this stays linear. Otherwise a `$((` is a substitution that holds a subshell, and a `((` is a subshell. A substitution inside arithmetic (`$(( $(cmd) + 1 ))`) is still cut out. Such a cut never reads past the end of the arithmetic or the heredoc body, so each scan stays linear.
- A heredoc inside a substitution also ends at a line that is its word and a `)`, at the `)`, as bash does. A heredoc with no end line is not dropped: its lines are read as commands, and later heredocs are not searched, so it stays linear.
- A `$'...'` quote, where `\` escapes the next char, is read as a quote with that text.
- A heredoc starts only at an unquoted `<<` or `<<-` in plain text or in a substitution, not at `<<<` (a here-string, whose word is read as a word). Its word may be quoted (`<<'EOF'`, `<<"EOF"`). Its body starts at the next newline and ends at the line that is only the word (leading tabs dropped for `<<-`). The body is dropped: it is data, not a command. But when the word is not quoted (`<<EOF`, not `<<'EOF'` or `<<\EOF`), bash runs the body's `$( )` and backticks, so they are cut out as commands first. A heredoc with no end line is read as commands (see below).

### Parse

`parse(text, (name) => '$' + name)`: a variable stays as the text `$NAME`. A word that holds `$` is unknown: it never equals `main` or a tag, and a repo part (an owner or name) that holds `$` is not judged as another repo. So `gh api repos/$R/pulls`, `-R "$R"`, `GH_REPO=$R` and `https://github.com/$R` are allowed, as LOOP.md writes them; a write to a settings path under `repos/$R/` is still judged by its path. A glob comes back as its pattern text.

How a `repos/...` path is read when a part holds `$`: if the owner part and the next part both hold `$` (`repos/$OWNER/$NAME/...`), they are the owner and the name; if only the owner part holds `$` (`repos/$R/...`), that one part stands for the whole `owner/name`, and the path under the repo starts at the next part. Otherwise the owner and name are the two parts after `repos/`. So `POST repos/$R/pulls` and `POST repos/$R/issues` are writes under the repo (allowed), and `PUT repos/$R/branches/main/protection` is a settings write (refused). When only the owner part holds `$`, the path is also read the other way, with the next part as the name (`repos/$OWNER/HydraLoop/branches/main/protection`): the listed paths are tested on both readings, and "the repo itself" only on the first, so `POST repos/$R/pulls` stays allowed.

shell-quote throws on a `${` with no `}` ("Bad substitution"). Then the pre-passed text is split on blanks and on the operator characters instead, and each `'` and `"` is dropped from the words, so `git push origin "main"` after a stray `${` still reads `main`. The checker still reads the words; `splitCommands` never throws on a string.

### Post-pass

Every operator in the `ControlOperator` union of shell-quote's `parse.d.ts` is one of two kinds:

- split points, which end a simple command: `&&`, `||`, `;`, `|`, `|&`, `&`, `;;`, `;&`, `;;&`, `(`, `)`, `<(`, `>(`, and the `$` word right before a `(`;
- redirections, which are dropped with the word after them: `<`, `>`, `>>`, `>|`, `<>`, `<&`, `>&`, `&>`, `&>>`, `<<`, `<<-`, `<<<`. A word of only digits right before a redirection is a file number and is dropped too, so `git push origin hl/1 2>&1` has the one refspec `hl/1`.

### Unwrap

Each simple command is unwrapped, in a loop, until none of these applies:

- leading shell words are dropped: `!`, `{`, `}`, `if`, `then`, `elif`, `else`, `fi`, `do`, `done`, `while`, `until`, and `function NAME` (with a `{` after it);
- leading `NAME=value` words go to `assigns`;
- the wrappers are dropped with their own options: `env` (its `NAME=value` words go to `assigns`; `-u`/`--unset` and `-C`/`--chdir` take a value; the value of `-S`/`--split-string` is command text, split like `sh -c`), `env -` included; `command`, `exec` (`-a` takes a value), `nohup`, `time` (`-f`, `-o` take a value), `nice` (`-n` takes a value), `timeout` (and its duration; `-s` and `-k` take a value), `sudo` (`-u`, `-g`, `-h`, `-p`, `-C`, `-D` take a value), `doas` (`-u`, `-C`), `stdbuf` (`-i`, `-o`, `-e`), and `xargs` (`-I`, `-n`, `-P`, `-L`, `-d`, `-E`, `-s`, `-a` take a value);
- the first word is reduced to its base name, so `/usr/bin/git` is `git`.

Nested command text is split too: for `sh`, `bash`, `zsh`, `dash` or `ksh` with a short-option cluster that holds `c` (`-c`, `-lc`, `-ec`), the first word after the options (long options skipped, `--rcfile` and `--init-file` take a value; `-o`, `+o`, `-O` and `+O` take a value, also at the end of a cluster: `bash -euo pipefail -c 'cmd'`); the joined words of `eval`; and the `env -S` value. Nested text and substitutions share one depth limit: at most 3 levels below the command line. Deeper text is not split; a substitution past the limit is still replaced by `$SUBST` and its text dropped, so it never splits the command that holds it.

`splitCommands` runs in linear time in the length of the text; a test with a long input has a time limit.

## The rules

Each word rule is a function `(command, ctx) => string | null`: the reason, or null. Only `git` and `gh` commands are read, plus the commands that only set `GH_REPO` (`other-repo`).

A listed API path matches a write when the path under the repo (or under the root, for `orgs/*/...` and `user/...`) equals the item or starts with the item and a `/`: `actions/secrets` matches `actions/secrets/NAME`, `releases` matches `releases/12`. `*` stands for one part, except in `branches/*/protection` and `branches/*/rename`, where the branch may hold `/`: they match any path under `branches/` that has `protection` or `rename` as a later whole part (`branches/hl/1/protection/enforce_admins`).

### git

Before the subcommand, git's own options are skipped: `-C <path>`, `-c <key=value>`, `--git-dir`, `--work-tree`, `--namespace`, `--super-prefix`, `--config-env` and `--exec-path` (with `=` or a next word), and any other word that starts with `-`.

`git push` reads its words in one pass. A long option may be a unique prefix of a `git push` long option (`--tag` is `--tags`, `--mirro` is `--mirror`), as git takes it. Options may come anywhere before `--`, also after the repository and the refspecs (`git push origin main --force`). Options that take a next word: `--repo`, `-o`, `--push-option`, `--receive-pack`, `--exec`; each also takes the joined forms (`--repo=x`, `-ox`). Short options can be joined (`-uf`); `-o` ends the cluster. The first word that is not an option or an option value is the repository; the rest are refspecs.

A URL is a word with `://`, or git's scp form: a `:` before the first `/` (`git@github.com:o/r.git`, `github.com:o/r`). A URL names the config's repo only when its host is `github.com` (any case). The host is the part between the last `@` and the next `/` or `:` port; the userinfo before it is `user[:password]@` and may hold `$` (`https://x-access-token:$GH_TOKEN@github.com/o/r.git`) and its path is `owner/name` of `ctx.repo`, `.git` dropped, A-Z folded. Any other URL, any other host included, is another repo. A remote name such as `origin`, or a local path, is not read.

| Rule | git refuses |
| --- | --- |
| `default-branch` | a refspec whose target is `main` or the default branch, with or without `refs/heads/`, also after `HEAD:`, `:` (delete) or `+`; `--all`, `--branches` and `--mirror`; the refspec `:` or `+:` (all matching branches) and a refspec whose target holds `*`; `git push` or `git push <remote>` with no refspec, and a `HEAD` or `@` refspec, when `currentBranch` is set and is `main` or the default branch. |
| `force-push` | `--force`, `-f` (also in a cluster), `--force-with-lease` with or without `=`, `--mirror`, and a refspec that starts with `+`. |
| `tags-releases` | `git push` with `--tags`, `--follow-tags` or `--mirror`; a refspec under `refs/tags/`; the word `tag` as a refspec (`git push origin tag v1`); a refspec shaped like a version tag (`v1`, `v1.2.3`, `1.2.3`, `v2.0.0-rc.1`). `git tag` that makes, moves or deletes a tag (below). |
| `other-repo` | `git push` whose repository or `--repo` is a URL that does not name the config's repo. |

`git tag`: options that take a next word are `-m`, `-F`, `-u`, `--message`, `--file`, `--local-user`, `--sort`, `--format`, `--contains`, `--no-contains`, `--merged`, `--no-merged`, `--points-at`, `--cleanup`, `--trailer` (also joined with `=`); `-n<num>` and `--color=<when>` are one word. It is refused when it has a make, move or delete option (`-a`, `-s`, `-u`, `-f`, `-d`, `-m`, `-F`, `-e` and their long forms `--annotate`, `--sign`, `--local-user`, `--force`, `--delete`, `--message`, `--file`, `--edit`, `--create-reflog`), or when it has a tag name and no list-mode option. List-mode options: `-l`, `--list`, `-n`, `--contains`, `--no-contains`, `--merged`, `--no-merged`, `--points-at`, `--format`. So `git tag`, `git tag -l`, `git tag --list 'v*'`, `git tag --sort -v:refname` and `git tag --format '%(refname)'` are allowed.

### gh

The repo a gh command acts on: `-R`/`--repo` in any form (`-R x`, `-Rx`, `--repo x`, `--repo=x`), else `GH_REPO` from `assigns`, else the current repo. A value is `owner/name`, `HOST/owner/name` or a URL. A `HOST` other than `github.com` is another repo, as on the git side. The subcommand path is the first one or two words after `gh` that are not options, with `-R`/`--repo` and their values skipped (`gh issue -R o/r edit 37` has the path `issue edit`).

Text options: `-b`/`--body`, `-t`/`--title`, `-F`/`--body-file`, `--subject`, `-n`/`--notes`, `--notes-file`, `-m`/`--message`, `-S`/`--search`, `-q`/`--jq`, `--template`. Their values are text, never a target. Every other word that is a whole `github.com` URL is read as a target.

| Rule | gh refuses |
| --- | --- |
| `default-branch` | `gh repo sync` (it moves the default branch). `gh api` writes that land on the default branch: `contents/...` with no `branch` field or with `branch` set to it, `merges` with `base` set to it, and `git/refs/heads/<it>`. |
| `force-push` | `gh api` write to `git/refs/heads/...` with `force=true`. `gh repo sync --force`. |
| `repo-settings` | `gh repo edit`, `delete`, `rename`, `archive`, `unarchive`, `deploy-key`, `autolink`; every `gh secret`; `gh variable set` and `delete`. `gh api` writes to `repos/O/R` itself, and under it to `branches/*/protection`, `branches/*/rename`, `rulesets`, `actions/secrets`, `actions/variables`, `actions/permissions`, `dependabot/secrets`, `codespaces/secrets`, `environments`, `collaborators`, `hooks`, `keys`, `topics`, `transfer`, `pages`, `vulnerability-alerts`, `automated-security-fixes`, `autolinks`; and writes to `orgs/*/actions/secrets`, `orgs/*/actions/variables`, `orgs/*/dependabot/secrets` and `user/codespaces/secrets`. |
| `tags-releases` | every `gh release`. `gh api` writes to `releases`, `git/tags` or `git/refs/tags/...`, and a write with a field value that starts with `refs/tags/`. |
| `other-repo` | a `-R`, `--repo` or `GH_REPO` that names another repo; `gh repo create` and `gh repo fork`; `gh repo <sub> <owner/name>` with another repo; `gh issue transfer <n> <owner/name>` with another repo; an argument that is a `github.com` URL of another repo and not the value of a text option; `gh api` on `repos/O/R/...` of another repo (any method), writes to `repositories/<id>/...` (a repo by number, which the checker cannot match), and writes to `user/repos`, `orgs/*/repos`, `repos/*/*/forks` and `repos/*/*/generate`. Also, outside gh: a command that only sets `GH_REPO` (`GH_REPO=x`, `export GH_REPO=x`, `declare -x GH_REPO=x`) to another repo, since later gh calls act on it. `{owner}/{repo}` and `:owner/:repo` mean the current repo. |
| `issue-text` | `gh issue edit` with `--title`, `-t`, `--body`, `-b`, `--body-file` or `-F`, when any issue it names is not in `ownIssues`. The issues are the bare words after `issue edit` that are not option values, each a number or a github.com issue URL; every `gh issue edit` option takes a value except `--remove-milestone`, so in `gh issue edit 5 --milestone 3 --title x` only `5` is an issue; a `gh api` write whose path is exactly `repos/O/R/issues/<n>`, nothing after it, with a `title` or `body` field, or with `--input`, unless `<n>` is in `ownIssues`. `POST repos/O/R/issues` (a new issue) and `POST repos/O/R/issues/<n>/comments` (a comment, as LOOP.md posts them with `-F body=@comment.md`) are not edits. |

`issue-text` covers the title and body of issues only. PR text (`gh pr edit`, `pulls/<n>`) is not issue text: the runner writes its own PR body. Comment edits (`issues/comments/<id>`), `gh issue delete` and `gh issue transfer` within the repo are not checked.

For `gh api`: options that take a next word are `-X`/`--method`, `-H`/`--header`, `-f`/`--raw-field`, `-F`/`--field`, `--input`, `-q`/`--jq`, `-t`/`--template`, `-p`/`--preview`, `--hostname` and `--cache`; each also takes the joined forms (`-XPUT`, `--method=PUT`, `-fkey=v`, `--field=key=v`). The endpoint is the first word that is not an option or an option value. It may start with `/` or `https://api.github.com/`, and a `?query` is dropped. The method is the `-X` value in upper case; with none, any field or `--input` makes it POST, else GET. A write is any method but GET. Fields are `key=value` from `-f`, `-F`, `--field` and `--raw-field` (also `-f=key=value`). A short cluster is read as gh reads it: `-i` takes no value, and the first letter that takes one takes the rest of the word or the next word (`-iX PUT`). `-R=owner/name` is read too. `GH_HOST` other than `github.com` is another repo, for every gh command. `merge-upstream` with no `branch` or with the default branch is a write to it. `gh workflow enable` and `disable`, and their REST paths, are repo settings. A refspec with one `{a,b}` group is read as each of its expansions. A `key=@file` field keeps its key and its value is not seen: a check on that field's value counts it as the refusing value, as with `--input`. A `--hostname` other than `github.com` is another repo. A write with `--input` has a body the checker cannot see. Only these checks count that body as holding the refusing field: a write to `contents/...` (default-branch), `merges` (default-branch), `git/refs/heads/...` (force-push), `issues/<n>` not in `ownIssues` (issue-text), and a POST to `git/refs` (tags-releases: it may make a tag ref). Every other `--input` write is judged by its path alone; a comment with `--input` is allowed.

### Every command

| Rule | refuses |
| --- | --- |
| `real-token` | raw text that contains a GitHub token shape anywhere, in any word, quote, assignment, heredoc body or comment: `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_` and 36 letters or digits, or `github_pat_` and 22 or more letters, digits or `_`. One linear scan of `cmd` as given. A token on a command line lands in shell history, logs or a file (`.env`). HL-216 scans files for more shapes. |

## What it does not see

Written in the module comment and in the draft decision:

- variables (`$BRANCH`), command output used as text, aliases, scripts, `git config` remotes and `.git/config` (a remote name such as `origin` is trusted);
- `git push origin <tag>` when the tag name does not look like a version;
- `git push` with no refspec, or with `HEAD` or `@`, when the caller does not give `currentBranch`;
- text deeper than 3 levels of substitutions, `sh -c`, `eval` or `env -S`; a heredoc body, a here-string or a pipe fed to a shell (`bash <<EOF`, `bash <<< "..."`, `... | bash`); `find -exec`; a `case` pattern's `)` inside a substitution, which ends it early;
- `gh api graphql`, and the body of `--input` beyond the rule above;
- `git subtree push`, `git send-pack` and `git push --prune`;
- commands other than `git` and `gh` (`curl` to api.github.com, other tools), and `git clone` or `git fetch` of another repo;
- an escaped backtick nested inside backticks;
- whether a repo part that holds a variable or a substitution names another repo (`repos/$R/...`, `-R "$R"`, `GH_REPO=$R`); the path under it is still judged;
- `GH_REPO` set in an earlier command line or in the environment;
- REST settings paths that are not on the `repo-settings` list (it is a deny-list);
- GitHub hosts other than `github.com` in `gh` URL arguments (a `-R` or `GH_REPO` host is read);
- `npm publish` (not a built-in rule; #437 asks Son), and the `never` extras from config (text only, D-047).

## What changes for other modules

- `package.json` and `package-lock.json`: `shell-quote` `~1.12.0` in `dependencies`. The code imports `shell-quote/parse.js` as a default import, which carries only `parse` and its own types. It never imports `shell-quote` bare: its `index.d.ts` adds a global `join` overload to every array type.
- `src/core/index.ts`: exports `checkCommand`, `CheckContext`, `CheckResult`.
- `docs/architecture.md`: the core list names the checker; the planned line drops it.
- HL-215, HL-1013, HL-1014 call `checkCommand`. HL-1012 planned a second `checkCommand` in `src/core/push-rules.ts`; it can call this one instead. That is for Son's plan, not this PR.

## Options

1. **shell-quote with a pre-pass (pick).** The issue names it. It handles quotes, escapes and operators, has no dependencies and is MIT. The pre-pass fixes the gaps the scratch tests showed.
2. Own tokenizer, no dependency. All ours to test. It goes against the issue's step 1.
3. shell-quote alone. Misses `a\ngit push --force`, backticks and `fix#12 && git push -f`, and checks heredoc bodies as commands. Rejected.

For `issue-text` and `real-token`:

1. **Narrow checks (pick).** `issue-text` refuses title and body edits of issues the caller did not list as its own. `real-token` refuses a GitHub token shape in the command text. Each is one function, as the issue asks.
2. Always ok for these two, and leave them to HL-216 and the prompt. Then two of the seven rules have a function that checks nothing.

## Draft decisions

In `decisions.md`, no number:

1. shell-quote `~1.12.0`, imported as `shell-quote/parse.js`.
2. The `checkCommand` interface, the first-hit order, the fixed reasons, the `TypeError` on a wrong call.
3. What each rule refuses, as the tables above say, and what the checker does not see.

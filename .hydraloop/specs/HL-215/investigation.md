# Investigation: HL-215 Add hydraloop push that refuses broken never-rules

Issue #38. Story 2.3 (#35), epic E2 (#19), Sprint 2. Labels `size:small`, `P1`, `area:config`.

## What exists today

- `src/core/never/check.ts`: `checkCommand(cmd, ctx)` (HL-214, D-049, D-050). It reads one shell command line and gives `{ ok: true }` or `{ ok: false, rule, reason }`. `ctx` is `{ repo, defaultBranch?, currentBranch?, ownIssues? }`; `main` is always refused. It trusts a remote name such as `origin`. It is pure: no process, no file, no network.
- `src/core/never/builtin.ts`: the 7 built-in rule IDs (D-046).
- `src/cli/commands/config.ts`: `config check` and `config show`. They load the config with `loadConfig(dir, { env, log, home?, userHome? })` from `src/core/config/index.ts`, with `ConfigDeps` (`cwd`, `env`, `home`, `userHome`) so tests run without the real process.
- `src/cli/commands.ts`: `defaultRegistry(deps)` registers `version`, then the config group. `CommandDeps = ConfigDeps`.
- `src/cli/registry.ts`: a `Command` has `name`, `summary`, `options` (commander flags) and a `handler` that returns `{ ok, text, data }` or throws a `HydraError`.
- `src/cli/run.ts`: `runCli` prints the result, or one error line `hydraloop: <CODE>: <message>`, and exits with the code from `src/core/errors.ts` (D-008, D-009).
- `src/core/errors.ts`: codes `USAGE` (23) and `GITHUB_ERROR` (21) exist. D-059 and D-065 already use `USAGE` for a guard that refuses a call. `test/core/errors.test.ts` pins the table, so a new code would change an approved test.
- `src/core/config/schema.ts`: `branch` is optional, one lower-case word; `id` is 2 to 5 capitals; `base` is an optional line (this repo sets `default-branch`, which means "read it from GitHub").
- `src/core/github/request.ts`: retries with 2, 4, 8 and 16 second waits and an injected `sleep` (D-053). The push retries follow the same waits.
- Tests: `test/cli/*.test.ts` run `runCli` with `defaultRegistry(deps)` and a fake `CliIo`. `test/cli/errors-run.test.ts` and `test/cli/groups.test.ts` walk every command in the default registry (help text lower case).
- `docs/architecture.md` lines 51 and 62 name `hydraloop push` as a planned caller and list today's commands.

## What the issue asks

`hydraloop push [--branch <name>]` pushes the current task branch to `origin` with `-u`. It refuses `main`, a branch outside the config's branch prefix, tags and force, and runs `checkCommand` on the git command it builds. It retries network errors up to 4 times with backoff. Proof: `test/cli/push.test.ts` checks `main` is refused and a task branch builds the right git command.

## Depth

small. The `size:small` label sets it. One area (`src/cli/`), one new command file, no new module in the core, no file format, no decision change. Two draft decisions record the command's rules.

## Choices made here (draft decisions)

- Refusal exit code: `USAGE` (23), as D-059 does for a refused guard. No new code, so the pinned error table stays.
- A failed `git push`: `GITHUB_ERROR` (21). The push goes to the repo's origin on GitHub.
- Branch prefix: `config.branch`, or `config.id` in lower case when `branch` is not set (story 2.5: id `HR`, branch `hr`). HL-218 builds branch names later.
- Default branch: `main` always, plus `config.base` when it is set and is not `default-branch`. The command does not call GitHub.
- git runs through an injected runner with no shell (`execFile`), so tests use a fake, and one test uses real git with a local bare remote. No test calls GitHub.

## Open questions

None that block. `--repo` (the global option) is not used by `push`; origin is trusted, as in `checkCommand`.

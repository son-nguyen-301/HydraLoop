# Contributing to HydraLoop

This page says how to set up, which scripts to run, how to add a command and its test, and the rules for a PR. [CLAUDE.md](CLAUDE.md) holds the hard rules. When this page and CLAUDE.md differ, CLAUDE.md wins.

## Set up

You need git, npm, and Node 20.19 or newer. `.nvmrc` holds `20`, so `nvm install` gets the newest Node 20. Check that `node -v` is 20.19 or newer.

```sh
git clone https://github.com/son-nguyen-301/HydraLoop.git
cd HydraLoop
npm ci
```

Install with `npm ci`, not `npm install`. It installs exactly what `package-lock.json` says.

To add or change a dependency, use npm 11, for example `npx -y npm@11 install <pkg> --save`. npm 10.9 crashes on an install of Vitest, and it drops fields from the lockfile. Then check the lockfile diff adds only what you meant, and that a plain `npm ci` still works. A new dependency is a decision: add a draft decision for it (see PR rules).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run lint` | ESLint on `src/`, `test/` and the config files. |
| `npm run typecheck` | `tsc` with `tsconfig.test.json`: `src/`, `test/` and `vitest.config.ts`, no output. |
| `npm test` | Vitest, once. Same as `npm run test`. |
| `npm run test:watch` | Vitest in watch mode. |
| `npm run build` | `tsc` with `tsconfig.json`: `src/` only, into `dist/`. Then `scripts/build-schema.mjs` writes `schema/hydraloop.schema.json` from the built config schema. Commit that file when it changes. |
| `npm run pack:check` | Packs the package into a temp folder, checks that it holds only `dist/`, `runbook/`, `schema/`, `package.json`, `README.md` and `LICENSE`, installs the tarball in an empty project there and runs `hydraloop --version`. Prints the version. Needs the npm registry when the npm cache is cold. |
| `npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]` | Runs every read call of the GitHub client against that repo, one line per call (`ok`, `fail` or `skip`), then a count line. It makes no write call. `--issue` and `--pull` choose the issue and PR it reads. `--record` saves six answers to `test/fixtures/github/`, with logins, emails and repo names replaced; run it with `--issue 67 --pull 483` and commit the diff to refresh the fixtures. Exit 0 when no call and no record failed. Runs `scripts/smoke-github.ts` with `tsx`. In a Claude Code cloud session, set `NODE_USE_ENV_PROXY=1` (Node 22.21 or newer): Node's fetch does not read `HTTPS_PROXY`. |
| `prepack` | Runs on `npm pack` and `npm publish`: `npm run clean`, then `npm run build`, so the package never holds a stale `dist/`. |
| `npm run format` | Prettier, writes the files in place. |
| `npm run clean` | Removes `dist/`. |

CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck, test and build on every PR, on Node 20 and Node 22. Run the same four before you push.

The plan in `planning/` has its own package and check. Run it when you touch the plan (only Son does):

```sh
cd planning && npm ci && npm run check
```

## Add a command

A command is one object: a name, a summary, its options, and a handler that returns `{ ok, text, data }`. The CLI prints `text`, or with `--json` the whole result as one JSON line. The steps below add an example command, `hello`.

Keep the handler thin. A fixed step with one right answer goes in `src/core/`, and the command only calls it. The core never calls a model.

Write the command in `src/cli/hello.ts`:

```ts
// The hello command: greets a name.
import { HydraError } from '../core/errors.js'
import type { Command } from './registry.js'

export const helloCommand: Command = {
  name: 'hello',
  summary: 'say hello',
  options: [{ flags: '--name <name>', description: 'who to greet', default: 'world' }],
  handler: (ctx) => {
    const name = typeof ctx.options.name === 'string' ? ctx.options.name.trim() : ''
    if (name === '') {
      throw new HydraError('USAGE', '--name is blank')
    }
    return { ok: true, text: `hello ${name}`, data: { name } }
  },
}
```

Three rules for the command:

- The summary and option descriptions are lower case, like commander's own help lines.
- For an expected stop or a bad input, throw a `HydraError` with a code from the table in `src/core/errors.ts`. The CLI prints one line on stderr, `hydraloop: <CODE>: <message>`, or with `--json` one JSON line, and exits with that code's number. Never print a failure on stdout.
- A new exit code takes the next free number in its range. A number never changes.

Register it in `src/cli/commands.ts`. Add the import and one `.register` call at the end of the chain, and keep the rest: `deps` reaches the commands that read the process, and `registerConfigCommands` adds the `config` group.

```ts
// The built-in commands.
import { registerConfigCommands } from './commands/config.js'
import { pushCommand, type PushDeps } from './commands/push.js'
import { helloCommand } from './hello.js'
import { Registry } from './registry.js'
import { versionCommand } from './version.js'

/** What the built-in commands read. Each one defaults to the real process. */
export type CommandDeps = PushDeps

/** A new registry with every built-in command. */
export function defaultRegistry(deps: CommandDeps = {}): Registry {
  return registerConfigCommands(new Registry().register(versionCommand), deps)
    .register(pushCommand(deps))
    .register(helloCommand)
}
```

A command name is one word or two (D-036). A two-word name, such as `config check`, puts the command in a group named by its first word. `Registry.group` sets the group's help summary from a name and a summary; a group name is one word. `hydraloop <group>` alone prints the group's help and exits with `USAGE`. `registerConfigCommands` in `src/cli/commands/config.ts` is the example to follow.

Some names and flags are reserved, and `Registry.register` throws on them: the command word `help`, and the flags `--json`, `--repo`, `--verbose`, `--version`, `--help`, `-V` and `-h`, with the `--no-` form of each long one. Commander or the global options own them. A handler that needs the version reads `ctx.version`, the version `runCli` was given.

Test it through `runCli` with a fake stdout and stderr, in `test/cli/hello.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'

interface FakeIo extends CliIo {
  out: string
  err: string
}

function fakeIo(): FakeIo {
  const io: FakeIo = {
    out: '',
    err: '',
    stdout(text: string) {
      io.out += text
    },
    stderr(text: string) {
      io.err += text
    },
  }
  return io
}

async function hello(argv: string[]): Promise<{ code: number; io: FakeIo }> {
  const io = fakeIo()
  const code = await runCli(['hello', ...argv], {
    registry: defaultRegistry(),
    version: '0.0.0',
    io,
  })
  return { code, io }
}

describe('hello', () => {
  it('greets the name it is given', async () => {
    const { code, io } = await hello(['--name', 'Son'])
    expect(code).toBe(0)
    expect(io.out).toBe('hello Son\n')
    expect(io.err).toBe('')
  })

  it('prints one JSON line with --json', async () => {
    const { code, io } = await hello(['--json'])
    expect(code).toBe(0)
    expect(JSON.parse(io.out) as unknown).toEqual({
      ok: true,
      text: 'hello world',
      data: { name: 'world' },
    })
  })

  it('stops with USAGE on a blank name', async () => {
    const { code, io } = await hello(['--name', ' '])
    expect(code).toBe(23)
    expect(io.out).toBe('')
    expect(io.err).toBe('hydraloop: USAGE: --name is blank\n')
  })
})
```

Format, then run the checks and the test:

```sh
npm run format
npm run lint
npm run typecheck
npm test
npm run build
```

Run the built command:

```sh
node dist/cli/main.js hello --name Son
```

```text
hello Son
```

It is also listed in `node dist/cli/main.js --help`.

## Tests

- Tests live in `test/`, in the same folders as `src/`: a test for `src/cli/run.ts` goes in `test/cli/`. Vitest picks up every `test/**/*.test.ts` file.
- Every change to code in `src/` has tests. A change with no `src/` code (tooling, config, docs) proves itself with commands or runs instead.
- Test what the code does, not how. For a command, drive `runCli` and check stdout, stderr and the exit code, as in `test/cli/registry.test.ts`.
- Tests never call a real outside service: GitHub, npm or a model. Pass in a fake instead, as the fake stdout above. For GitHub, use `FakeGitHub` from `test/support/fake-github.ts`, and never a real token.
- Test inputs that must stay byte for byte go in `test/fixtures/`. Prettier and ESLint skip that folder.
- A task's acceptance tests are written before the code and must fail first. Once approved, they do not change without a reason in the PR and the code reviewer's OK.

## Code style

- TypeScript in strict mode, ES modules, Node 20 or newer. Imports end in `.js`, as above.
- Prettier formats the code: single quotes, no semicolons, width 100. Run `npm run format` and `npm run lint` before each commit.
- Lint uses the typescript-eslint type-checked rules. To turn a rule off, do it on one line only, with a reason: `// eslint-disable-next-line <rule> -- <reason>`.
- Prettier and ESLint skip Markdown, `planning/`, `.hydraloop/` and `.github/`. Write those by hand.
- Write in Son's style everywhere: docs, comments, commit messages, PR text and issue text. Short sentences, plain words, the main point first, no filler, no emoji.

## PR rules

- Never push to the default branch (`main`) and never force-push. Work on a branch `hl/<task number>-<slug>`, for example `hl/101-package-scaffold`, and merge through a PR.
- Title the PR `HL-<task number>: <title>`. Start the body with `Closes #<issue>`.
- CI must be green: `check (node 20)` and `check (node 22)`.
- Son merges. The HydraLoop task runner may merge its own task PRs, as `.hydraloop/LOOP.md` says. Every other contributor opens a PR and stops there.
- Do not touch Son's paths in a task PR: `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md`, `.hydraloop/ROUTINE.md`, `.github/hydraloop/`, and the planning and sweep workflows. Son changes them in his own PR.
- A new choice or convention is a decision. Write it as a draft in `.hydraloop/specs/<ID>/decisions.md`, with no number. It gets the next D-number in `.hydraloop/DECISIONS.md` when the task lands. Never edit `.hydraloop/DECISIONS.md` in the PR itself.
- GitHub calls in `src/` use the REST API only, never GraphQL.
- Never change repo settings, branch protection, secrets or the project board. Never push tags, publish a release or publish to npm. Never touch another repo. Never edit issue text you did not write. Never put a real token in any file.

# HL-315 plan

## Files

- `scripts/smoke-github.ts` (new). Exports:
  - `SMOKE_USAGE`, the usage line.
  - `interface SmokeIo { out(line: string): void; err(line: string): void }`
  - `interface SmokeDeps { io: SmokeIo; env: Env; makeClient(repo: string): GitHubClient }`
  - `interface SmokeCounts { ok: number; failed: number; skipped: number }`
  - `runSmoke(client: GitHubClient, out: (line: string) => void): Promise<SmokeCounts>`: the 12 calls, lines and count line.
  - `main(argv: readonly string[], deps: SmokeDeps): Promise<number>`: parse, proxy note, make the client, `runSmoke`, the exit code. Catches every throw.
  - At the bottom: when the file is the entry (`process.argv[1]` resolves to this file's URL), run `main(process.argv.slice(2), { io: stdout/stderr writers, env: process.env, makeClient: (repo) => createClient({ repo }) })` and set `process.exitCode`.
  - Imports from `../src/core/...js`: `createClient`, `GitHubClient`, `Env`, `toHydraError`, `oneLine` (`src/core/one-line.ts`).
- `test/scripts/smoke-github.test.ts` (new, by the tester). Uses `FakeGitHub` from `test/support/fake-github.ts`, wrapped where a call must reject. Never the real client, never the network.
- `package.json`: script `smoke:github`, dev dependency `tsx`.
- `package-lock.json`: from `npx -y npm@11 install tsx@~4.23.15 --save-dev`.
- `CONTRIBUTING.md`: one row in the Scripts table.

## Steps

1. Add `tsx` with npm 11. Check the lockfile diff and a plain `npm ci`.
2. Tester writes `tests.md` and the test file; the tests fail (no script yet).
3. Write the script. Format, lint, typecheck, test, build.
4. Add the CONTRIBUTING row.
5. Run the proofs; save evidence.

## Tests to add

`test/scripts/smoke-github.test.ts`: acceptance items 1 to 6.

## Risks

- typescript-eslint must accept the script as part of the `tsconfig.test.json` program through the test's import. Check `npm run lint` early. If it does not, stop and rethink (a change to D-006 or D-020 needs Son).
- `NODE_OPTIONS` in the cloud env and the tsx loader: check the run proof early.
- `listPullRequests({ state: 'all' })` reads every page; on this repo about 5 pages. Fine for a smoke run.

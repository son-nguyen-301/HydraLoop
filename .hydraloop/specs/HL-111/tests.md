# Tests: HL-111

The tests are in `test/package.test.ts`, one `describe` per test item (2, 3 and 4). They read `package.json`, `LICENSE` and `tsconfig.json` from the repo root with `readFileSync`, resolved from `import.meta.url`. They never run npm. No network, no model.

When `LICENSE` is missing, the test "exists at the repo root" fails with `LICENSE does not exist at the repo root`, and each other LICENSE test throws `LICENSE does not exist at the repo root (<path>)`.

The grant and warranty checks join every run of white space into one space first, so a line break inside the phrase does not matter. The copyright check needs a whole line, exactly `Copyright (c) 2026 Nguyen Hai Son` (a CRLF line end is allowed).

14 tests in all.

## Which test proves which item

| Item | Tests | Input | Expected |
| --- | --- | --- | --- |
| 2 | `item 2: package.json` (6): lists the published files exactly, in order; has a prepack script that cleans and then builds; has a pack:check script that runs scripts/pack-check.sh; has no private field; keeps the MIT license field; keeps the hydraloop bin at dist/cli/main.js | `package.json` | `files` equals `["dist/", "runbook/", "schema/", "README.md", "LICENSE"]` in that order. `scripts.prepack` is `npm run clean && npm run build`. `scripts["pack:check"]` is `sh scripts/pack-check.sh`. No `private` key at all (not even `false`). `license` is `MIT`. `bin` equals `{ "hydraloop": "dist/cli/main.js" }`. |
| 3 | `item 3: LICENSE` (5): exists at the repo root; starts with MIT License; holds the copyright line; holds the MIT grant; holds the warranty text | `LICENSE` | The file exists. Its text starts with `MIT License`. One line is exactly `Copyright (c) 2026 Nguyen Hai Son`. It holds `Permission is hereby granted, free of charge` and `THE SOFTWARE IS PROVIDED "AS IS"`. |
| 4 | `item 4: tsconfig.json` (3): sets inlineSources to true; still sets sourceMap to true; still sets declaration to true | `tsconfig.json` | `compilerOptions.inlineSources`, `sourceMap` and `declaration` are each the boolean `true`. |

Items 1 and 5 to 12 are command proofs, not tests. `proofs.sh` runs them at Prove. The commands are below.

## Command proofs

Run each from the worktree root (`root=$(git rev-parse --show-toplevel)`) unless it says otherwise. `tmp` is a fresh `mktemp -d` folder; remove it at the end.

### Item 1: `npm run pack:check`

~~~sh
git status --porcelain > "$tmp/status-before"
npm run pack:check > "$tmp/out" 2> "$tmp/err"; echo "exit=$?"
tail -n 1 "$tmp/out"
node -p 'require("./package.json").version'
git status --porcelain > "$tmp/status-after"
diff "$tmp/status-before" "$tmp/status-after"; echo "status-diff=$?"
ls hydraloop-*.tgz 2>/dev/null | wc -l
~~~

Expected: `exit=0`. The last line of `out` equals the version (`0.0.0` today). `status-diff=0` (no new or changed path; `dist/` is ignored and `prepack` writes `schema/hydraloop.schema.json` with the same bytes). The tarball count is `0`.

Take the status snapshot before `proofs.sh` writes `evidence/` for this item, or leave `evidence/` out of both snapshots, so the proof's own files do not count as new files.

### Item 5: every source map holds its sources

~~~sh
npm run build > /dev/null
node -e '
const fs = require("node:fs"), path = require("node:path")
const maps = fs.readdirSync("dist", { recursive: true }).filter((f) => f.endsWith(".js.map"))
const bad = maps.filter((f) => {
  const m = JSON.parse(fs.readFileSync(path.join("dist", f), "utf8"))
  return !Array.isArray(m.sourcesContent) || m.sourcesContent.length !== m.sources.length ||
    !m.sourcesContent.every((s) => typeof s === "string" && s.length > 0)
})
bad.forEach((f) => console.log("bad: dist/" + f))
console.log(maps.length + " maps, " + bad.length + " bad")
process.exit(maps.length === 0 || bad.length > 0 ? 1 : 0)'; echo "exit=$?"
~~~

Expected: `N maps, 0 bad` with N above 0 (42 in a scratch build today), then `exit=0`. Without `inlineSources` every map fails (checked: `dist/cli/main.js.map` has no `sourcesContent`).

### Item 6: the packed file list

~~~sh
npm pack --dry-run --json 2> /dev/null > "$tmp/pack.json"
node -e '
const files = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))[0].files.map((f) => f.path)
const ok = (p) => ["package.json", "README.md", "LICENSE"].includes(p) || p.startsWith("dist/") || p.startsWith("schema/")
const outside = files.filter((p) => !ok(p))
const missing = ["LICENSE", "dist/cli/main.js", "schema/hydraloop.schema.json"].filter((p) => !files.includes(p))
outside.forEach((p) => console.log("outside: " + p))
missing.forEach((p) => console.log("missing: " + p))
console.log(files.length + " files, " + outside.length + " outside, " + missing.length + " missing")
process.exit(outside.length + missing.length > 0 ? 1 : 0)' "$tmp/pack.json"; echo "exit=$?"
~~~

Expected: `N files, 0 outside, 0 missing`, then `exit=0`. A path under `src/`, `test/`, `planning/`, `.hydraloop/` or `scripts/` shows as `outside:`. `npm pack --dry-run` runs `prepack` (npm 10.9.9, checked), so this rebuilds `dist/` and `schema/` in the worktree; both stay clean in git.

### Item 7: bad case, a file outside the allowed list

Work in a temp copy. The worktree's tracked files never change. A wrapper `npm` first on `PATH` logs every npm call, so the proof can show no install ran.

~~~sh
tmp=$(mktemp -d)
mkdir "$tmp/repo" "$tmp/bin"
git -C "$root" ls-files -z --cached --others --exclude-standard | (cd "$root" && xargs -0 cp --parents -t "$tmp/repo")
ln -s "$root/node_modules" "$tmp/repo/node_modules"
node -e '
const fs = require("node:fs"), f = process.argv[1]
const p = JSON.parse(fs.readFileSync(f, "utf8"))
p.files.push("scripts/")
fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n")' "$tmp/repo/package.json"
real=$(command -v npm)
printf '#!/bin/sh\necho "$*" >> "%s/npm-calls.log"\nexec "%s" "$@"\n' "$tmp" "$real" > "$tmp/bin/npm"
chmod +x "$tmp/bin/npm"
(cd "$tmp/repo" && PATH="$tmp/bin:$PATH" sh scripts/pack-check.sh > "$tmp/out" 2> "$tmp/err"); echo "exit=$?"
grep -cx 'pack:check: files outside the allowed list:' "$tmp/err"
grep -cx 'scripts/pack-check.sh' "$tmp/err"
cat "$tmp/npm-calls.log"
grep -c '^install' "$tmp/npm-calls.log"
rm -rf "$tmp"
~~~

Expected: `exit=` a number other than 0. Both `grep -cx` counts are `1` (stderr also lists `scripts/build-schema.mjs`). `npm-calls.log` holds `pack ...` and the `run clean` and `run build` that `prepack` makes, and no line that starts with `install`, so the last count is `0`. `git status --porcelain` in the worktree is the same before and after.

### Item 8: bad case, a stale file in `dist/`

Work in a temp copy, as in item 7, with the `files` list unchanged.

~~~sh
tmp=$(mktemp -d)
mkdir "$tmp/repo"
git -C "$root" ls-files -z --cached --others --exclude-standard | (cd "$root" && xargs -0 cp --parents -t "$tmp/repo")
ln -s "$root/node_modules" "$tmp/repo/node_modules"
cd "$tmp/repo"
npm run build > /dev/null
echo 'stale' > dist/stale-hl111.js
npm pack --dry-run --json 2> /dev/null > "$tmp/pack.json"
node -e '
const files = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))[0].files.map((f) => f.path)
console.log("stale in list: " + files.includes("dist/stale-hl111.js"))
console.log("main in list: " + files.includes("dist/cli/main.js"))' "$tmp/pack.json"
test -e dist/stale-hl111.js; echo "stale-on-disk=$?"
cd "$root"; rm -rf "$tmp"
~~~

Expected: `stale in list: false`, `main in list: true`, `stale-on-disk=1` (the clean removed it). Checked in a scratch copy with the planned `prepack`: the stale file was gone. Without the `prepack` clean, the stale file is in the list.

### Item 9: nothing runs `npm publish`

~~~sh
grep -rn "npm publish" package.json scripts/; echo "exit=$?"
~~~

Expected: no output, `exit=1`.

### Item 10: the CONTRIBUTING rows

~~~sh
grep -c '^| `npm run pack:check` |' CONTRIBUTING.md
grep -cE '^\| [^|]*prepack[^|]*\|' CONTRIBUTING.md
~~~

Expected: `1` and `1`. Both rows sit in the "Scripts" table (check with `sed -n '/^## Scripts/,/^## /p' CONTRIBUTING.md | grep -c ...` for each pattern, same counts).

### Item 11: the checks

~~~sh
npm run lint && npm run typecheck && npm test && npm run build; echo "exit=$?"
(cd planning && npm ci && npm run check); echo "exit=$?"
~~~

Expected: `exit=0` twice. `npm test` includes the 14 tests in `test/package.test.ts`, all passing.

### Item 12: diff scope

~~~sh
git fetch origin main
git diff --name-status origin/main...HEAD
git diff --name-only origin/main...HEAD | grep -vE '^(package\.json|LICENSE|scripts/pack-check\.sh|tsconfig\.json|CONTRIBUTING\.md|test/.+|\.hydraloop/specs/HL-111/.+|\.hydraloop/memory/.+)$'; echo "outside=$?"
git diff --name-only origin/main...HEAD | grep '^\.hydraloop/memory/archive/'; echo "archive=$?"
git diff --name-status origin/main...HEAD | awk '$2 ~ /^test\// && $1 != "A"'
git diff --quiet origin/main...HEAD -- package-lock.json; echo "lock=$?"
git status --porcelain
~~~

Expected: `outside=1` and `archive=1` (no match), the `awk` line prints nothing (every `test/` path is new), `lock=0`, and `git status --porcelain` is empty, so nothing is left out of the commits.

## Before the build

Run on the worktree at `de31335`, before any product change.

~~~
$ node_modules/.bin/vitest run test/package.test.ts
 ❯ test/package.test.ts (14 tests | 9 failed)
     × lists the published files exactly, in order
     × has a prepack script that cleans and then builds
     × has a pack:check script that runs scripts/pack-check.sh
     × exists at the repo root
     × starts with MIT License
     × holds the copyright line
     × holds the MIT grant
     × holds the warranty text
     × sets inlineSources to true

 FAIL  item 2 > lists the published files exactly, in order
AssertionError: expected [ 'dist/', 'schema/' ] to deeply equal [ Array(5) ]
 FAIL  item 2 > has a prepack script that cleans and then builds
AssertionError: expected undefined to be 'npm run clean && npm run build' // Object.is equality
 FAIL  item 2 > has a pack:check script that runs scripts/pack-check.sh
AssertionError: expected undefined to be 'sh scripts/pack-check.sh' // Object.is equality
 FAIL  item 3 > exists at the repo root
AssertionError: LICENSE does not exist at the repo root: expected false to be true // Object.is equality
 FAIL  item 3 > starts with MIT License (and the other three LICENSE tests)
Error: LICENSE does not exist at the repo root (/home/user/HydraLoop.worktrees/hl-111-package-files/LICENSE)
 FAIL  item 4 > sets inlineSources to true
AssertionError: expected undefined to be true // Object.is equality

 Test Files  1 failed (1)
      Tests  9 failed | 5 passed (14)
~~~

The 5 that pass already hold today and must keep holding: no `private` field, `license` is `MIT`, the `bin`, `sourceMap` and `declaration`.

`npm run lint` and `npm run typecheck` are clean with the test file in place.

## Check against a scratch build

In a copy of the worktree outside the repo, with `package.json`, `tsconfig.json` and an MIT `LICENSE` set as spec.md says, all 14 tests pass. Each of these changes made a test fail:

- `"private": false` added: "has no private field".
- `files` in another order (`schema/` before `runbook/`): "lists the published files exactly, in order".
- Copyright year 2025: "holds the copyright line".

The item 5, 6 and 8 commands above ran in the same copy and gave the expected results.

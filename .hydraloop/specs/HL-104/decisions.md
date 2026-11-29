# Draft decisions: HL-104

No numbers. Land gives each one the next D-number.

| Date | Decision | Why | Replaces |
| --- | --- | --- | --- |
| 2026-11-29 | CI is `.github/workflows/ci.yml`, workflow `CI`. It runs on every pull request and on push to `main`, with `contents: read` only. One job, `check`, runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` as separate steps on Node 20 and 22 (`fail-fast: false`). Its check names are `check (node 20)` and `check (node 22)`. A name change, a new matrix entry or a new step is a new row. | `hydraloop land` waits for these checks when `merge.wait_for_ci` is true, and a required-check setting would match them by name. Node 20 is the floor in `package.json`; the bare major gives the latest 20.x, which Vitest needs (D-005). From HL-104 (PR #409). | — |

# Plan: HL-104 Write the CI workflow

## Files

- New: `.github/workflows/ci.yml`.
- New: `.hydraloop/specs/HL-104/` (investigation, rules pack, spec, plan, tests, proofs script, evidence).

## Steps

1. The tester writes `tests.md` and `.hydraloop/specs/HL-104/proofs.sh`. The script runs items 3 to 5 locally, and reads the check runs for items 1 and 2 with `gh api` REST when it is given the commit SHAs. Before the build, item 3 fails: there is no `ci.yml`.
2. Write `.github/workflows/ci.yml` as the spec says. Push. If the push of a workflow file is refused, ask Son (LOOP.md section 20).
3. Wait for the check runs of the head commit (`gh api repos/$R/commits/<sha>/check-runs`), polling every 60 seconds. Item 1.
4. Push one commit that adds a lint error in a probe file `src/hl104-lint-probe.ts` (a floating promise). Wait for both checks to fail. Push a commit that removes the file. Wait for both checks to pass. Item 2. The squash merge keeps the probe off `main`.
5. Run the proofs script for every item, save the evidence, post the table.

## Tests to add

No `src/` code, so no unit tests (hard rule 4). The proofs are `run` and `command` items in `proofs.sh`.

## Risks

- A push of `.github/workflows/` may need the `workflow` token permission. Then the run asks Son.
- The check runs can be slow to start. Poll at most 30 minutes per commit.
- The probe file must fail lint on both Node versions and break nothing else first: lint runs before typecheck, test and build, so the job stops at lint. Typecheck would pass on a floating promise, so the failure is lint's alone.
- The new YAML is not formatted or linted by a tool (D-021). Item 3 checks its shape.

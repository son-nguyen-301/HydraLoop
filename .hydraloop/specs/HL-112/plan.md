# Plan: HL-112 Write CHANGELOG and the release steps

## Files

- `CHANGELOG.md` (new).
- `docs/releasing.md` (new).
- `.hydraloop/specs/HL-112/`: `investigation.md`, `rules-pack.md`, `spec.md`, `plan.md`, `decisions.md`, `tests.md`, `proofs.sh` and a checker script (the tester names it), `evidence/`.

## Steps

1. The tester writes `tests.md`, `proofs.sh` and the checker for items 2 to 8, and the reader brief for item 1. They fail first: neither doc exists.
2. Write `CHANGELOG.md`. The Added lines come from the spec folders and `git log` on `main`: the CLI shell and `version` (HL-101 to HL-106), the logger and run ID (HL-107), the docs (HL-108 to HL-110), packaging (HL-111), the config loader, `config check` and `config show` and the JSON Schema (HL-201 to HL-208), the never-rules and `hydraloop push` (HL-213 to HL-215), task IDs and names (HL-217 to HL-219), the GitHub REST layer (HL-301 to HL-314), `FakeGitHub` and the scene builder (HL-316, HL-317). Check each line against the code before it goes in.
3. Write `docs/releasing.md` with the sections and steps in the spec. Every command in it is one a reader can type. Check each command in a temp clone.
4. Run `proofs.sh` items 2 to 8. Fix until they pass.
5. After the last doc change, run the reader (item 1) with a fresh agent and save its report.

## Tests to add

No `src/` code, so no unit tests (hard rule 4). The proofs are command and run proofs in `proofs.sh`.

## Risks

- A CHANGELOG line says more than the code does. Check each one against the spec folder and the code (memory `docs/draft-decisions-from-plan.md`).
- A line in the doc reads as a rule nobody decided (memory `docs/rule-needs-a-decision.md`). The release steps are a draft decision.
- `npm version` makes a commit and a tag unless `--no-git-tag-version` is given. The doc and item 4 pin the flag.
- The reader run can push or publish by mistake. Its brief forbids it, it works in a clone whose `origin` is a local bare repo, and the tokens are unset.

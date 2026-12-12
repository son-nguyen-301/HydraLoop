# Changelog

All notable changes to HydraLoop are in this file. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and HydraLoop follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html). [docs/releasing.md](docs/releasing.md) says how a release is cut.

## [Unreleased]

### Added

- The `hydraloop` package: TypeScript in strict mode, ES modules, built to `dist/`, tested with Vitest (HL-101, HL-102).
- ESLint, Prettier and the CI workflow that runs lint, typecheck, test and build on Node 20 and 22 (HL-103, HL-104).
- The CLI shell: a command registry, `--json` output, one exit code table, and the `version` command (HL-105, HL-106).
- A logger that writes one line per call on stderr, and one run ID per process (HL-107).
- README, CONTRIBUTING, `docs/architecture.md`, and the seeded `.hydraloop/DECISIONS.md`, `CLAUDE.md` and `AGENTS.md` (HL-108, HL-109, HL-110).
- Package files, the `prepack` build, `npm run pack:check` and the MIT LICENSE (HL-111).
- The config: a zod schema for `hydraloop.yaml`, the loader, the owner's global file and its merge, cloud and local runs, and the list of repos a person runs HydraLoop on (HL-201, HL-202, HL-205, HL-206, HL-207, HL-208).
- The `config check` and `config show` commands, and a JSON Schema for editors (HL-203, HL-204).
- The marker format: the kind table, write and parse, the old runner markers, and the latest marker of a kind (HL-209, HL-210, HL-211, HL-212).
- The built-in never-rules, the command checker for git and gh, and the `push` command that refuses a broken never-rule (HL-213, HL-214, HL-215).
- Task IDs: parse and format, branch names, spec paths and PR titles, and the next free ID (HL-217, HL-218, HL-219).
- The GitHub REST layer: the token, requests with retries and rate-limit waits, pagination, and calls for issues, labels, PRs, comments, CI state, blocked-by links and milestones. A test bans GraphQL (HL-301 to HL-314).
- `FakeGitHub` and a scene builder for tests (HL-316, HL-317).

[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/commits/main

---
type: pattern
scope: [package.json, docs/releasing.md, npm publish, release]
anchor: [package.json]
captured: 2026-12-12
source: run 20261212-0742-5d9d, PR #478
---
# Check the npm name with npm view before a doc or a proof relies on it
HL-112 wrote the release steps for `hydraloop`, and only a late `npm view hydraloop` showed the name is another person's package (a water recycling SDK, maintainer gr2m). Before a step publishes, installs or runs `npx <name>`, run `npm view <name> name maintainers` and check the owner. Never run `npx <name>` in a proof while the name is not ours: it runs a stranger's code. #479 asks Son for the name.

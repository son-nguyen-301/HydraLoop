# Draft decisions: HL-301

| Decision | Why |
| --- | --- |
| `getToken()` in `src/core/github/token.ts` finds the GitHub token in this order: `GITHUB_TOKEN`, `GH_TOKEN`, then the stdout of `gh auth token` (run with no shell and a 5 second timeout that sends SIGKILL; any failure gives no token). A value is trimmed; an empty or blank one is skipped. `getToken` and `findToken` are async (`Promise<string>`). The first token found is cached for the life of the process, and a cached token ignores the options of later calls; a failed lookup is not cached. With no token it throws `GITHUB_ERROR` with the line `No GitHub token found. Set GITHUB_TOKEN or GH_TOKEN, or run gh auth login.` The module never prints the token and no error holds it. | Story 3.1 and HL-301 ask for this order, the timeout and the cache. Not caching a failure lets a later call find a token set after it. From HL-301. |

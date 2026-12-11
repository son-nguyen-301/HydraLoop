# Draft decisions: HL-303

| Decision | Why |
| --- | --- |
| `paginate(path, params?, options?)` in `src/core/github/request.ts` reads a whole GitHub list. It sets `per_page` to 100 (replacing a caller's), sets each param on the path's query, calls `request('GET', ...)` for each page with only `fetch`, `sleep`, `now`, `token` and `log`, and follows the `next` URL of the `Link` header (read by `parseLinkHeader`, a `Map` from rel to URL) until there is none or `limit` items are read. A page body that is not a JSON array, a next link `request` would refuse, or a next link to a page already read throws `GitHubApiError` with the page's status and path and `tries: 0`, and never holds the link. | HL-303 asks for `per_page=100`, the next link and a limit. The next link comes from GitHub, so it gets the same host and path rule as any call, and a loop of links cannot run for ever. Lists wrapped in an object (search, check runs) wait for a caller that needs them. From HL-303. |

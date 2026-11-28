// A small GitHub client: REST for the repo, GraphQL only for Projects.
// It waits on rate limits and spaces out writes so a big first sync
// stays under GitHub's limits for content-creating requests.

const API = process.env.GITHUB_API_URL || 'https://api.github.com'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export class GitHub {
  constructor({ token, log = console.log, dryRun = false }) {
    if (!token) throw new Error('no token: set GITHUB_TOKEN or PLANNING_TOKEN')
    this.token = token
    this.log = log
    this.dryRun = dryRun
    this.writes = [] // times of recent writes, for pacing
    this.writeCount = 0
    this.minGapMs = Number(process.env.PLANNING_WRITE_GAP_MS || 1000)
    this.perHour = Number(process.env.PLANNING_WRITES_PER_HOUR || 450)
    this.perMinute = Number(process.env.PLANNING_WRITES_PER_MINUTE || 60)
  }

  async pace() {
    for (;;) {
      const now = Date.now()
      this.writes = this.writes.filter((t) => now - t < 3600_000)
      const lastMinute = this.writes.filter((t) => now - t < 60_000)
      const last = this.writes[this.writes.length - 1] || 0
      let wait = 0
      if (now - last < this.minGapMs) wait = this.minGapMs - (now - last)
      if (lastMinute.length >= this.perMinute) wait = Math.max(wait, 60_000 - (now - lastMinute[0]) + 500)
      if (this.writes.length >= this.perHour) {
        const w = 3600_000 - (now - this.writes[0]) + 1000
        this.log(`  pacing: ${this.writes.length} writes in the last hour, waiting ${Math.ceil(w / 60000)} min`)
        wait = Math.max(wait, w)
      }
      if (!wait) break
      await sleep(wait)
    }
    this.writes.push(Date.now())
    this.writeCount++
  }

  async request(method, path, body, { allow = [] } = {}) {
    const write = method !== 'GET'
    if (write && this.dryRun) {
      this.log(`  [dry-run] ${method} ${path}`)
      return { status: 200, data: {} }
    }
    if (write) await this.pace()
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'hydraloop-planning-sync',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      const txt = await res.text()
      let data = null
      try {
        data = txt ? JSON.parse(txt) : null
      } catch {
        data = txt
      }
      if (res.ok || allow.includes(res.status)) return { status: res.status, data, headers: res.headers }

      const limited =
        res.status === 429 ||
        (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(txt)))
      if ((limited || res.status >= 500) && attempt <= 8) {
        let wait = 2 ** attempt * 1000
        const ra = res.headers.get('retry-after')
        const reset = res.headers.get('x-ratelimit-reset')
        if (ra) wait = Number(ra) * 1000 + 1000
        else if (res.headers.get('x-ratelimit-remaining') === '0' && reset) wait = Number(reset) * 1000 - Date.now() + 2000
        else if (limited) wait = Math.max(wait, 60_000)
        this.log(`  ${res.status} on ${method} ${path}, retry ${attempt} in ${Math.ceil(wait / 1000)}s`)
        await sleep(wait)
        continue
      }
      const e = new Error(`${method} ${path} -> ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`)
      e.status = res.status
      e.data = data
      throw e
    }
  }

  get(path, opts) {
    return this.request('GET', path, null, opts).then((r) => r.data)
  }
  post(path, body, opts) {
    return this.request('POST', path, body, opts).then((r) => r.data)
  }
  patch(path, body, opts) {
    return this.request('PATCH', path, body, opts).then((r) => r.data)
  }

  async paginate(path) {
    const out = []
    const sep = path.includes('?') ? '&' : '?'
    for (let page = 1; ; page++) {
      const data = await this.get(`${path}${sep}per_page=100&page=${page}`)
      const rows = Array.isArray(data) ? data : data.items || []
      out.push(...rows)
      if (rows.length < 100) return out
    }
  }

  async graphql(query, variables = {}) {
    const write = /^\s*mutation/.test(query)
    if (write && this.dryRun) {
      this.log(`  [dry-run] graphql mutation`)
      return {}
    }
    // GitHub sometimes answers 200 with a temporary error ("Something went
    // wrong", a timeout, or a secondary rate limit). Wait and try again.
    // Every mutation here is safe to repeat.
    const TEMPORARY = /something went wrong|timeout|timed out|secondary rate limit|submitted too quickly|abuse|try again/i
    for (let attempt = 1; ; attempt++) {
      const { data } = await this.request('POST', '/graphql', { query, variables })
      if (!data.errors?.length) return data.data
      const msg = data.errors.map((x) => x.message).join('; ')
      if (attempt <= 6 && TEMPORARY.test(msg)) {
        const wait = Math.min(5000 * 2 ** (attempt - 1), 120_000)
        this.log(`  graphql error, retry ${attempt} in ${wait / 1000}s: ${msg}`)
        await sleep(wait)
        continue
      }
      const e = new Error(`graphql: ${msg}`)
      e.errors = data.errors
      throw e
    }
  }
}

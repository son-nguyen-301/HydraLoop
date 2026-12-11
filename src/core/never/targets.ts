// Small readers the never-rules checker (HL-214) shares: which GitHub repo a word names, the
// repo name compare, and the GitHub token shapes. Pure: text in, text out.

/** An `owner/name` pair. */
export interface RepoName {
  readonly owner: string
  readonly name: string
}

/** The text with only A-Z made lower case (D-042). */
function foldAscii(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    out += code >= 0x41 && code <= 0x5a ? String.fromCharCode(code + 0x20) : text[i]
  }
  return out
}

/** True when two repos are the same, with only A-Z folded and a `.git` end dropped. */
export function sameRepo(a: RepoName, b: RepoName): boolean {
  return (
    foldAscii(a.owner) === foldAscii(b.owner) &&
    foldAscii(stripGit(a.name)) === foldAscii(stripGit(b.name))
  )
}

function stripGit(name: string): string {
  return name.endsWith('.git') ? name.slice(0, -4) : name
}

/** `owner/name` split in two, or null. Each part is one or more chars with no `/`. */
export function parseRepo(text: string): RepoName | null {
  const parts = text.split('/')
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') return null
  return { owner: parts[0], name: stripGit(parts[1]) }
}

/** True for a word git reads as a URL: one with `://`, or the scp form, a `:` before any `/`. */
export function isGitUrl(word: string): boolean {
  if (word.includes('://')) return true
  const colon = word.indexOf(':')
  const slash = word.indexOf('/')
  return colon > 0 && (slash < 0 || colon < slash)
}

/** A repo named by a git URL, with the URL's host in lower case (A-Z only). */
export interface UrlRepo extends RepoName {
  readonly host: string
}

/**
 * The host and repo a git URL names: the host with any `user[:password]@` and `:port` dropped,
 * and the path, which must be exactly `owner/name` (`.git` dropped). Null when the word is not
 * a URL or its path is anything else, so it can never be read as the config's repo.
 */
export function repoFromGitUrl(word: string): UrlRepo | null {
  if (!isGitUrl(word)) return null
  let authority: string
  let path: string
  const scheme = word.indexOf('://')
  if (scheme >= 0) {
    const rest = word.slice(scheme + 3)
    const slash = rest.indexOf('/')
    authority = slash < 0 ? rest : rest.slice(0, slash)
    path = slash < 0 ? '' : rest.slice(slash + 1)
  } else {
    const colon = word.indexOf(':')
    authority = word.slice(0, colon)
    path = word.slice(colon + 1)
  }
  const at = authority.lastIndexOf('@')
  let host = at < 0 ? authority : authority.slice(at + 1)
  const port = host.indexOf(':')
  if (port >= 0) host = host.slice(0, port)
  const cut = path.search(/[?#]/)
  if (cut >= 0) path = path.slice(0, cut)
  if (path.endsWith('/')) path = path.slice(0, -1)
  const parts = path.split('/')
  if (parts.length === 1 && parts[0].includes('$')) {
    // `https://github.com/$R`: one unknown part that stands for owner/name.
    return { host: foldAscii(host), owner: parts[0], name: parts[0] }
  }
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') return null
  return { host: foldAscii(host), owner: parts[0], name: stripGit(parts[1]) }
}

/**
 * The host and repo a gh value names: `owner/name` (github.com), `HOST/owner/name`, or a URL
 * (its first two path parts). The host is in lower case (A-Z only). Null for anything else.
 */
export function repoFromGhArg(word: string): UrlRepo | null {
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com[/:]([^/\s]+)\/([^/\s?#]+)/i.exec(word)
  if (url) return { host: 'github.com', owner: url[1], name: stripGit(url[2]) }
  const scheme = word.indexOf('://')
  if (scheme >= 0) {
    const rest = word.slice(scheme + 3)
    const parts = rest.split('/')
    if (parts.length < 3 || parts[1] === '' || parts[2] === '') return null
    const at = parts[0].lastIndexOf('@')
    let host = at < 0 ? parts[0] : parts[0].slice(at + 1)
    const port = host.indexOf(':')
    if (port >= 0) host = host.slice(0, port)
    return { host: foldAscii(host), owner: parts[1], name: stripGit(parts[2].split(/[?#]/)[0]) }
  }
  const parts = word.split('/')
  if (parts.length === 3 && parts.every((part) => part !== '')) {
    return { host: foldAscii(parts[0]), owner: parts[1], name: stripGit(parts[2]) }
  }
  const repo = parseRepo(word)
  return repo === null ? null : { host: 'github.com', ...repo }
}

/** True for a github.com URL that names a repo. */
export function isGitHubUrl(word: string): boolean {
  return /^(?:https?:\/\/)?(?:www\.)?github\.com\/[^/\s]+\/[^/\s?#]+/i.test(word)
}

const CLASSIC_PREFIXES = ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_']

function isAlnum(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a)
  )
}

/**
 * True when the word holds a GitHub token shape: `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_` and
 * 36 letters or digits, or `github_pat_` and 22 or more letters, digits or `_`. Linear time.
 */
export function hasTokenShape(word: string): boolean {
  for (let i = word.indexOf('g'); i >= 0; i = word.indexOf('g', i + 1)) {
    for (const prefix of CLASSIC_PREFIXES) {
      if (word.startsWith(prefix, i) && countRun(word, i + prefix.length, false) >= 36) return true
    }
    if (word.startsWith('github_pat_', i) && countRun(word, i + 11, true) >= 22) return true
  }
  return false
}

/** How many letters or digits (and `_` when asked) start at `from`, up to 64. */
function countRun(word: string, from: number, underscore: boolean): number {
  let count = 0
  for (let i = from; i < word.length && count < 64; i += 1) {
    const code = word.charCodeAt(i)
    if (isAlnum(code) || (underscore && code === 0x5f)) count += 1
    else break
  }
  return count
}

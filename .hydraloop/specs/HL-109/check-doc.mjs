#!/usr/bin/env node
// Checks for HL-109: docs/architecture.md, the README link and the diff scope.
// Node built-ins only. proofs.sh calls it once per item:
//   node check-doc.mjs item2 <architecture.md>
//   node check-doc.mjs item3 <architecture.md> <tracked file list>
//   node check-doc.mjs item4 <README.md> <git diff of README.md>
//   node check-doc.mjs item6 <changed path list>
// It prints what it checks, one BAD: line per fault, and exits 1 on any fault.
// tests.md gives the rules each item checks.
import fs from 'node:fs'
import path from 'node:path'

let faults = 0
function fault(msg) {
  faults++
  console.log(`BAD: ${msg}`)
}
function log(msg) {
  console.log(msg)
}
function read(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
}

// ---- Markdown, as far as the checks need it ----

const FENCE = /^ {0,3}(`{3,}|~{3,})/
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/

// parse(text): ATX headings, and prose lines outside fenced code blocks. Each prose line
// knows its heading index, and its paragraph (a run of non-blank prose lines).
// `all` holds every line outside fences, headings included.
function parse(text) {
  const lines = text.split('\n')
  const headings = []
  const prose = []
  const all = []
  let fence = null
  let para = 0
  let inPara = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const n = i + 1
    const f = FENCE.exec(line)
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null
      continue
    }
    if (f) {
      fence = f[1]
      inPara = false
      continue
    }
    const h = HEADING.exec(line)
    if (h) {
      headings.push({ level: h[1].length, title: h[2].trim(), line: n, index: headings.length })
      all.push({ text: line, line: n })
      inPara = false
      continue
    }
    if (line.trim() === '') {
      inPara = false
      continue
    }
    if (!inPara) {
      para++
      inPara = true
    }
    prose.push({ text: line, line: n, heading: headings.length - 1, para })
    all.push({ text: line, line: n })
  }
  return { lines, headings, prose, all }
}

// The headings a prose line sits under: its own heading and each parent heading.
function enclosing(doc, h) {
  const out = []
  let level = 7
  for (let k = h; k >= 0; k--) {
    if (doc.headings[k].level < level) {
      out.push(k)
      level = doc.headings[k].level
    }
  }
  return out
}

// The prose lines under heading k, subsections included.
function body(doc, k) {
  return doc.prose.filter((p) => p.heading >= 0 && enclosing(doc, p.heading).includes(k))
}

// Text without code-span backticks and emphasis marks, for wording checks.
function plain(text) {
  return text.replace(/`/g, '').replace(/\*\*|__/g, '').replace(/(^|\W)[*_](\S)/g, '$1$2')
}

function paragraphs(lines) {
  const out = new Map()
  for (const p of lines) out.set(p.para, [...(out.get(p.para) || []), p])
  return [...out.values()].map((ps) => ({ line: ps[0].line, text: ps.map((p) => plain(p.text)).join(' '), lines: ps }))
}

function sentences(text) {
  return text.split(/(?<=[.!?;])\s+/)
}

// Inline code spans (one or more backticks) and link targets on a prose line.
function spans(text) {
  return [...text.matchAll(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g)].map((m) => m[2].trim())
}
function links(text) {
  const noCode = text.replace(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, '')
  const out = []
  for (const m of noCode.matchAll(/\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)) out.push(m[1])
  const ref = /^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(noCode)
  if (ref) out.push(ref[1])
  for (const m of noCode.matchAll(/\b(?:href|src)\s*=\s*"([^"]*)"/gi)) out.push(m[1])
  return out
}

// ---- Item 2: the parts and what the doc says about them ----

const PARTS = [
  ['core', /\bcore\b/i],
  ['CLI', /\bCLI\b/i],
  ['MCP server', /\bMCP\b/i],
  ['adapters', /\badapters?\b/i],
  ['triggers', /\btriggers?\b/i],
  ['state model', /\bstate\b/i],
]
// Only these two parts may share one heading.
const MAY_SHARE = new Set(['CLI', 'MCP server'])

const NEVER_CALLS_MODEL =
  /\b(never|not|cannot|can't|doesn't|does not|won't|will not)\s+(call|calls|invoke|invokes|run|runs|use|uses|ask|asks|talk to|talks to)\s+(?:(?:a|an|any|the)\s+)?(?:AI\s+|language\s+)?(model|models|LLM|LLMs)\b/i

// Give each part its own heading (CLI and MCP server may share one). Each heading must
// have prose under it. Backtracking over a handful of headings.
function assignParts(doc) {
  const withBody = doc.headings.filter((h) => body(doc, h.index).length > 0)
  const options = PARTS.map(([, re]) => withBody.filter((h) => re.test(plain(h.title))))
  const pick = new Array(PARTS.length).fill(null)
  const used = new Map()
  const go = (i) => {
    if (i === PARTS.length) return true
    if (options[i].length === 0) return go(i + 1)
    for (const h of options[i]) {
      const owners = used.get(h.index) || []
      if (owners.some((o) => !(MAY_SHARE.has(o) && MAY_SHARE.has(PARTS[i][0])))) continue
      used.set(h.index, [...owners, PARTS[i][0]])
      pick[i] = h
      if (go(i + 1)) return true
      used.set(h.index, owners)
      pick[i] = null
    }
    return false
  }
  if (!go(0)) {
    // No full match: report each part that has a heading on its own.
    options.forEach((o, i) => (pick[i] = o[0] || null))
    return { pick, clash: true }
  }
  return { pick, clash: false }
}

function item2(file) {
  const doc = parse(read(file))
  log(`headings: ${doc.headings.map((h) => `${'#'.repeat(h.level)} ${h.title}`).join(' | ') || 'none'}`)
  const { pick, clash } = assignParts(doc)
  const part = {}
  PARTS.forEach(([name], i) => {
    part[name] = pick[i]
    if (!pick[i]) fault(`no heading with prose under it names the ${name} (heading must match ${PARTS[i][1]})`)
    else log(`${name}: "${pick[i].title}" (line ${pick[i].line})`)
  })
  if (clash) fault('the parts cannot each get their own heading; only CLI and MCP server may share one')

  // The three triggers, in the triggers section. claude-routine and github-actions are
  // plain names. The word local is common, so it counts only as a trigger name: in
  // backticks, as a list item's name (lower case, then a colon, bracket or dash), or in one
  // sentence with the other two.
  const trig = part['triggers'] ? body(doc, part['triggers'].index) : []
  const trigText = trig.map((p) => p.text).join('\n')
  for (const [name, re] of [
    ['claude-routine', /claude-routine/],
    ['github-actions', /github-actions/],
  ]) {
    if (!re.test(trigText)) fault(`the triggers section does not name the trigger ${name}`)
    else log(`triggers section names ${name}`)
  }
  const localNamed =
    /`local`/.test(trigText) ||
    trig.some((p) => /^\s*(?:[-*+]|\d+[.)])\s+(?:\*\*)?`?local`?(?:\*\*)?\s*[:(\u2014-]/.test(p.text)) ||
    trig.some((p) => sentences(plain(p.text)).some((x) => /claude-routine/.test(x) && /github-actions/.test(x) && /\blocal\b/.test(x)))
  if (!localNamed)
    fault('the triggers section does not name the trigger local (as `local`, as the name of a list item, or in one sentence with claude-routine and github-actions)')
  else log('triggers section names local')

  // The three kept things, in one paragraph or list of the state section that says keep or only.
  const state = part['state model'] ? body(doc, part['state model'].index) : []
  const kept = paragraphs(state).find(
    (p) => /DECISIONS\.md/.test(p.text) && /\bspecs?\b/i.test(p.text) && /\bmemory\b/i.test(p.text) && /\b(keeps?|kept|only)\b/i.test(p.text),
  )
  if (!kept) fault('no paragraph or list in the state section names DECISIONS.md, specs and memory as what the repo keeps (needs "keep", "kept" or "only")')
  else log(`kept things: line ${kept.line}`)

  // The core never calls a model.
  const coreHeading = part['core']
  let never = null
  for (const p of doc.prose) {
    for (const s of sentences(plain(p.text))) {
      if (!NEVER_CALLS_MODEL.test(s)) continue
      const inCore = coreHeading && p.heading >= 0 && enclosing(doc, p.heading).includes(coreHeading.index)
      if (/\bcore\b/i.test(s) || /\bcore\b/i.test(plain(p.text)) || inCore) never = never || { line: p.line, s }
    }
  }
  if (!never) fault('no sentence says the core never calls a model (in the core section, or naming the core)')
  else log(`core never calls a model: line ${never.line}: "${never.s}"`)

  // The CLI and the MCP server are two front doors to the same core.
  const doors = paragraphs(doc.prose).find(
    (p) => /\bCLI\b/.test(p.text) && /\bMCP\b/.test(p.text) && /front doors?/i.test(p.text) && /\bsame core\b/i.test(p.text) && /\b(two|both|second)\b/i.test(p.text),
  )
  if (!doors) fault('no paragraph or list says the CLI and the MCP server are two front doors to the same core')
  else log(`two front doors: line ${doors.line}`)
}

// ---- Item 3: links and paths exist; no emoji ----

function trackedSets(listFile) {
  const files = new Set(read(listFile).split('\n').filter(Boolean))
  const dirs = new Set()
  for (const f of files) {
    const parts = f.split('/')
    for (let k = 1; k < parts.length; k++) dirs.add(parts.slice(0, k).join('/'))
  }
  const names = new Set([...files, ...dirs].map((p) => p.split('/').pop()))
  return { files, dirs, names }
}

const EXT = 'md|json|ts|tsx|js|mjs|cjs|yaml|yml|txt|sh|toml|lock'
const FILE_NAME = new RegExp(`^[A-Za-z0-9_][A-Za-z0-9._-]*\\.(${EXT})$`)
const DOT_NAME = new RegExp(`^\\.(?!(${EXT})$)[A-Za-z0-9][A-Za-z0-9._-]*$`)
const BUILD_ROOTS = ['dist', 'node_modules', 'coverage']
const NOT_PATH_PREFIX = /^(origin|hl|refs|upstream)\//
const PLANNED = /planned|not built yet/i

// A backticked span is skipped when it is a placeholder, a command, a URL or a glob.
function skipSpan(s) {
  if (/[<>]/.test(s)) return 'placeholder'
  if (/\s/.test(s)) return 'command or phrase'
  if (/:\/\//.test(s) || /^[a-z][a-z0-9+.-]*:[^\s]/i.test(s)) return 'URL or scheme'
  if (/[*?[\]{}]/.test(s)) return 'glob'
  if (/^[-@#$]/.test(s)) return 'option, scope or anchor'
  if (s.startsWith('~/')) return 'home folder'
  if (NOT_PATH_PREFIX.test(s)) return 'git ref or branch'
  return ''
}

const EMOJI_RANGES = [
  [0x1f000, 0x1faff],
  [0x2600, 0x27bf],
  [0x2b05, 0x2b07],
  [0x2b1b, 0x2b1c],
  [0x2b50, 0x2b50],
  [0x2b55, 0x2b55],
  [0x231a, 0x231b],
  [0x23e9, 0x23f3],
  [0x23f8, 0x23fa],
  [0x3030, 0x3030],
  [0x303d, 0x303d],
  [0x3297, 0x3297],
  [0x3299, 0x3299],
  [0xfe0f, 0xfe0f],
  [0x20e3, 0x20e3],
  [0xe0020, 0xe007f],
]
const PICTO = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Regional_Indicator}]/u

function item3(file, listFile) {
  const { files, dirs, names } = trackedSets(listFile)
  const exists = (p) => p === '' || files.has(p) || dirs.has(p)
  const doc = parse(read(file))
  let nLinks = 0
  let nPaths = 0
  for (const p of doc.all) {
    for (const raw of links(p.text)) {
      const target = raw.replace(/^<|>$/g, '')
      if (raw.startsWith('<') && /[<>]/.test(target)) continue
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || target.startsWith('//')) continue
      if (/[<>]/.test(target)) continue
      nLinks++
      let rel
      try {
        rel = decodeURI(target.replace(/[#?].*$/, ''))
      } catch {
        rel = target.replace(/[#?].*$/, '')
      }
      const q = rel.startsWith('/') ? path.posix.normalize(rel.slice(1)) : path.posix.normalize(path.posix.join('docs', rel))
      const r = q.replace(/\/+$/, '').replace(/^\.$/, '')
      if (r.startsWith('..')) fault(`line ${p.line}: the link ${target} leaves the repo`)
      else if (!exists(r)) fault(`line ${p.line}: the link ${target} (repo path ${r || '.'}) is not in the tree at HEAD`)
      else log(`line ${p.line}: link ${target} -> ${r || '.'}: found`)
    }
    for (const s of spans(p.text)) {
      if (skipSpan(s)) continue
      const isSlash = s.includes('/')
      const isName = !isSlash && (FILE_NAME.test(s) || DOT_NAME.test(s))
      if (!isSlash && !isName) continue
      let q = s.replace(/^\.\//, '')
      if (q.startsWith('../')) q = path.posix.normalize(path.posix.join('docs', q))
      q = q.replace(/^\/+/, '').replace(/\/+$/, '')
      if (BUILD_ROOTS.includes(q.split('/')[0])) {
        log(`line ${p.line}: path ${s}: build output, skipped`)
        continue
      }
      nPaths++
      const ok = isSlash ? exists(q) : names.has(q)
      if (ok) log(`line ${p.line}: path ${s}: found`)
      else if (PLANNED.test(p.text)) log(`line ${p.line}: path ${s}: not in the tree, line says planned`)
      else fault(`line ${p.line}: the path \`${s}\` is not in the tree at HEAD and the line does not say "planned" or "not built yet"`)
    }
  }
  log(`${nLinks} relative links and ${nPaths} paths in backticks checked`)

  let lineNo = 1
  let col = 0
  let nEmoji = 0
  for (const ch of read(file)) {
    col++
    if (ch === '\n') {
      lineNo++
      col = 0
      continue
    }
    const cp = ch.codePointAt(0)
    if (PICTO.test(ch) || EMOJI_RANGES.some(([a, b]) => cp >= a && cp <= b)) {
      nEmoji++
      fault(`line ${lineNo} col ${col}: emoji U+${cp.toString(16).toUpperCase().padStart(4, '0')}`)
    }
  }
  log(`${nEmoji} emoji`)
}

// ---- Item 4: README links the doc and only adds lines ----

const DOC_PATH = 'docs/architecture.md'

function item4(readme, diffFile) {
  const doc = parse(read(readme))
  const isDocLink = (t) => path.posix.normalize(t.replace(/^<|>$/g, '').replace(/[#?].*$/, '').replace(/^\//, '')) === DOC_PATH
  const linkLines = doc.prose.filter((p) => links(p.text).some(isDocLink))
  if (linkLines.length === 0) fault(`README.md has no link to ${DOC_PATH}`)
  else log(`README.md links ${DOC_PATH} on line ${linkLines.map((p) => p.line).join(', ')}`)

  const added = []
  const removed = []
  let inHunk = false
  for (const line of read(diffFile).split('\n')) {
    if (line.startsWith('diff --git')) inHunk = false
    else if (line.startsWith('@@')) inHunk = true
    else if (!inHunk) continue
    else if (line.startsWith('+')) added.push(line.slice(1))
    else if (line.startsWith('-')) removed.push(line.slice(1))
  }
  log(`README.md diff: ${added.length} added, ${removed.length} removed`)
  for (const l of removed) fault(`README.md diff removes or changes a line: "${l}"`)
  // Exactly one non-blank added line, the link line, and at most one blank added line.
  const blank = added.filter((l) => l.trim() === '')
  const text = added.filter((l) => l.trim() !== '')
  const withLink = text.filter((l) => links(l).some(isDocLink))
  if (withLink.length === 0) fault(`no added README.md line holds the link to ${DOC_PATH}`)
  else log(`added line with the link: "${withLink[0]}"`)
  const first = text.findIndex((l) => links(l).some(isDocLink))
  for (const l of text.filter((_, k) => k !== first)) fault(`README.md diff adds a line other than the one link line: "${l}"`)
  if (blank.length > 1) fault(`README.md diff adds ${blank.length} blank lines; at most 1 is allowed`)
}

// ---- Item 6: the diff touches only the allowed paths ----

function allowed(p) {
  if (p === DOC_PATH || p === 'README.md') return true
  if (p.startsWith('.hydraloop/specs/HL-109/')) return true
  return p.startsWith('.hydraloop/memory/') && !p.startsWith('.hydraloop/memory/archive/')
}

function item6(listFile) {
  const paths = read(listFile).split('\n').filter(Boolean)
  log(`${paths.length} changed paths`)
  for (const p of paths) {
    if (allowed(p)) log(`ok: ${p}`)
    else fault(`the diff touches ${p}`)
  }
}

const items = { item2, item3, item4, item6 }
const [name, ...args] = process.argv.slice(2)
if (!items[name] || args.some((a) => !a || !fs.existsSync(a))) {
  console.error('usage: node check-doc.mjs item2|item3|item4|item6 <existing input files>')
  process.exit(2)
}
items[name](...args)
process.exit(faults ? 1 : 0)

#!/usr/bin/env node
// Checks for HL-112: CHANGELOG.md and docs/releasing.md, items 1 to 6 and 8 of spec.md.
// Node built-ins only. proofs.sh calls it once per item:
//   node check-docs.mjs item1 <reader report> <HEAD sha> <sha of HEAD's last commit of docs/releasing.md>
//   node check-docs.mjs item2 <CHANGELOG.md>
//   node check-docs.mjs item3 <CHANGELOG.md> <tracked file list>
//   node check-docs.mjs item4 <docs/releasing.md>
//   node check-docs.mjs item5 <docs/releasing.md>
//   node check-docs.mjs item6 <tracked file list> <package.json> <planning/package.json> <CHANGELOG.md> <docs/releasing.md>
//   node check-docs.mjs item8 <output of git diff --name-status origin/main...HEAD>
//   node check-docs.mjs bad <tracked file list> <package.json> <planning/package.json>
// A missing file is passed as an empty argument. It prints what it checks, one BAD: line
// per fault, and exits 1 on any fault. The bad mode writes a good copy of each doc and
// small bad copies into a temp folder, runs the items on them, and checks that the good
// copy passes and each bad copy fails with the fault it was made for.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

let nFaults = 0
function fault(msg) {
  nFaults++
  console.log(`BAD: ${msg}`)
}
function log(msg) {
  console.log(msg)
}
function read(file) {
  return fs.readFileSync(file, 'utf8')
}
function readOrNull(file, label, where = ' on the branch') {
  if (!file || !fs.existsSync(file)) {
    fault(`${label} not found${where}`)
    return null
  }
  return read(file)
}

// ---- Markdown, as far as the checks need it ----

const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})[ \t]*([^\s`~]*)[^`]*$/
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/
const LIST_ITEM = /^([ \t]*)(\d+[.)]|[-*+])[ \t]+(.*)$/
const SETEXT = /^ {0,3}(-{2,}|={2,})[ \t]*$/

// parse(text): one entry per line. kind is 'code' (inside a fence, fence lines too) or
// 'prose'. Prose lines get their heading, if any.
function parse(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out = []
  const issues = []
  let fence = null
  lines.forEach((line, i) => {
    const n = i + 1
    if (fence) {
      const t = line.trim()
      const closes = t.length >= fence.length && t[0] === fence[0] && /^(`+|~+)$/.test(t)
      if (closes) fence = null
      out.push({ n, text: line, kind: 'code', fenceLine: closes })
      return
    }
    const open = FENCE_OPEN.exec(line)
    if (open) {
      fence = open[2]
      out.push({ n, text: line, kind: 'code', fenceLine: true })
      return
    }
    const h = HEADING.exec(line)
    out.push({ n, text: line, kind: 'prose', heading: h ? { level: h[1].length, title: h[2] } : null })
  })
  if (fence) issues.push('a code fence is never closed')
  // A setext heading (a line of --- or === right under a text line) is a heading the
  // checks would not see, so it is a fault.
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1]
    const cur = out[i]
    if (cur.kind !== 'prose' || prev.kind !== 'prose' || !SETEXT.test(cur.text)) continue
    if (prev.text.trim() === '' || prev.heading || LIST_ITEM.test(prev.text)) continue
    issues.push(`line ${cur.n}: a setext heading; write headings with #`)
  }
  return { lines: out, issues }
}

// Inline code spans on a prose line, with their column.
function spans(text) {
  return [...text.matchAll(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g)].map((m) => ({ text: m[2].trim(), col: m.index }))
}
// Link targets on a prose line: [text](target), ![alt](target) and [label]: target.
function links(text) {
  const plain = text.replace(/`[^`]*`/g, (s) => ' '.repeat(s.length))
  const out = [...plain.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => ({ target: m[1], col: m.index }))
  const ref = /^ {0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)/.exec(plain)
  if (ref) out.push({ target: ref[1], col: 0 })
  return out
}
function proseLinks(doc) {
  const out = []
  for (const l of doc.lines) if (l.kind === 'prose') for (const k of links(l.text)) out.push({ ...k, line: l.n })
  return out
}

// Command parts in code: each line of a code block and each code span, split at &&, || and ;.
function codeParts(doc) {
  const out = []
  const split = (s, line, col) => {
    let at = 0
    for (const part of s.split(/(&&|\|\||;)/)) {
      if (part !== '&&' && part !== '||' && part !== ';') {
        const t = part.trim().replace(/^\$ /, '')
        if (t) out.push({ text: t, line, col: col + at })
      }
      at += part.length
    }
  }
  for (const l of doc.lines) {
    if (l.kind === 'code') {
      if (!l.fenceLine) split(l.text, l.n, 0)
    } else {
      for (const s of spans(l.text)) split(s.text, l.n, s.col)
    }
  }
  return out
}
function startsCommand(text, cmd) {
  if (!text.startsWith(cmd)) return false
  // A command name ends at a space or the end; a prefix that ends in "v" (git tag -a v)
  // goes on with the version.
  return cmd.endsWith(' v') || text.length === cmd.length || /\s/.test(text[cmd.length])
}
function before(a, b) {
  return a.line < b.line || (a.line === b.line && a.col < b.col)
}

// List items with their wrapped lines, from the prose lines.
function listItems(doc) {
  const items = []
  let cur = null
  for (const l of doc.lines) {
    if (l.kind !== 'prose') {
      cur = null
      continue
    }
    const m = LIST_ITEM.exec(l.text)
    if (m && !l.heading) {
      cur = { line: l.n, indent: m[1].length, numbered: /\d/.test(m[2]), text: m[3] }
      items.push(cur)
    } else if (cur && l.text.trim() !== '' && !l.heading && /^[ \t]+\S/.test(l.text) && !/^ {0,3}\[[^\]]+\]:/.test(l.text)) {
      cur.text += ' ' + l.text.trim()
    } else {
      cur = null
    }
  }
  return items
}

// Sentences of the prose, outside code blocks. A paragraph ends at a blank line, a
// heading, a code block or a new list item. A sentence ends at . ! or ? before a space.
function sentences(doc) {
  const paras = []
  let cur = null
  for (const l of doc.lines) {
    const blank = l.kind !== 'prose' || l.text.trim() === '' || l.heading
    if (blank) {
      cur = null
      continue
    }
    const m = LIST_ITEM.exec(l.text)
    if (m || !cur) {
      cur = { line: l.n, text: m ? m[3] : l.text.trim() }
      paras.push(cur)
    } else {
      cur.text += ' ' + l.text.trim()
    }
  }
  const out = []
  for (const p of paras) {
    for (const s of p.text.split(/(?<=[.!?])\s+/)) if (s.trim()) out.push({ line: p.line, text: s.trim() })
  }
  return out
}

// ---- Item 1: the reader report ----

function item1(report, headSha, docSha) {
  const text = readOrNull(report, 'the reader report evidence/1-run-reader.txt', '')
  if (text === null) return
  if (!docSha) fault('docs/releasing.md is not at HEAD, so no reader can have read it')
  const commits = [...text.matchAll(/^commit: ([0-9a-f]{40})[ \t]*$/gm)].map((m) => m[1])
  if (commits.length === 0) fault('the reader report has no "commit: <40-char sha>" line')
  else if (new Set(commits).size > 1) fault(`the reader report names more than one commit: ${[...new Set(commits)].join(' ')}`)
  else {
    const c = commits[0]
    log(`reader commit: ${c}; HEAD: ${headSha}; HEAD's last commit of docs/releasing.md: ${docSha || 'none'}`)
    if (c !== headSha && c !== docSha) fault(`the reader read ${c}, which is neither HEAD nor HEAD's last commit of docs/releasing.md; run the reader again`)
  }
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd())
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  const last = lines[lines.length - 1] ?? ''
  log(`last line: ${last}`)
  if (last !== 'Steps I could not follow: none') {
    const at = lines.findIndex((l) => l.startsWith('Steps I could not follow:'))
    if (at >= 0 && lines[at] !== 'Steps I could not follow: none') {
      fault(`the reader could not follow: ${lines.slice(at).join(' | ').slice(0, 300)}`)
    } else {
      fault('the reader report does not end with the line "Steps I could not follow: none"')
    }
  }
}

// ---- Item 2: CHANGELOG.md format ----

const KAC = 'https://keepachangelog.com/en/1.1.0/'
const SEMVER = 'https://semver.org/spec/v2.0.0.html'
const KINDS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']
const UNRELEASED_LINK = '[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/'

function item2(file) {
  const text = readOrNull(file, 'CHANGELOG.md')
  if (text === null) return
  const doc = parse(text)
  doc.issues.forEach((i) => fault(`CHANGELOG.md ${i}`))
  const first = text.replace(/^﻿/, '').split(/\r?\n/)[0]
  if (first !== '# Changelog') fault(`CHANGELOG.md line 1 is "${first}", not "# Changelog"`)
  const targets = proseLinks(doc).map((l) => l.target)
  for (const want of [KAC, SEMVER]) {
    if (targets.includes(want)) log(`link ${want}: found`)
    else fault(`CHANGELOG.md has no link to ${want}`)
  }
  const heads = doc.lines.filter((l) => l.heading)
  const h2 = heads.filter((l) => l.heading.level === 2)
  log(`level-2 headings: ${h2.map((l) => l.heading.title).join(', ') || 'none'}`)
  if (!h2.some((l) => l.heading.title === '[Unreleased]')) fault('CHANGELOG.md has no "## [Unreleased]" heading')
  for (const l of h2) if (l.heading.title !== '[Unreleased]') fault(`CHANGELOG.md line ${l.n}: "## ${l.heading.title}"; the only level-2 heading is "## [Unreleased]"`)
  if (h2.length > 1 && h2.every((l) => l.heading.title === '[Unreleased]')) fault(`CHANGELOG.md has "## [Unreleased]" ${h2.length} times`)
  const h3 = heads.filter((l) => l.heading.level === 3)
  log(`level-3 headings: ${h3.map((l) => l.heading.title).join(', ') || 'none'}`)
  for (const l of h3) if (!KINDS.includes(l.heading.title)) fault(`CHANGELOG.md line ${l.n}: "### ${l.heading.title}" is not a Keep a Changelog heading (${KINDS.join(', ')})`)
  const added = addedItems(doc)
  if (added === null) fault('CHANGELOG.md has no "### Added" heading')
  else if (added.length === 0) fault('CHANGELOG.md "### Added" has no list line')
  else log(`### Added: ${added.length} list lines`)
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd())
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  const last = lines[lines.length - 1] ?? ''
  log(`last line: ${last}`)
  if (!last.startsWith(UNRELEASED_LINK)) fault(`CHANGELOG.md does not end with a line that starts "${UNRELEASED_LINK}"`)
}

// The list items under the first ### Added, up to the next heading; null when there is none.
function addedItems(doc) {
  const at = doc.lines.find((l) => l.heading && l.heading.level === 3 && l.heading.title === 'Added')
  if (!at) return null
  const next = doc.lines.find((l) => l.n > at.n && l.heading)
  const end = next ? next.n : Infinity
  return listItems(doc).filter((i) => i.line > at.n && i.line < end && i.text.trim() !== '')
}

// ---- Item 3: task IDs in CHANGELOG.md ----

function trackedSets(listFile) {
  const files = new Set(read(listFile).split('\n').filter(Boolean))
  const dirs = new Set()
  for (const f of files) {
    const parts = f.split('/')
    for (let k = 1; k < parts.length; k++) dirs.add(parts.slice(0, k).join('/'))
  }
  return { files, dirs }
}

function item3(file, listFile) {
  const text = readOrNull(file, 'CHANGELOG.md')
  if (text === null) return
  const { dirs } = trackedSets(listFile)
  const ids = new Map()
  text.split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(/\bHL-(\d+)\b/g)) if (!ids.has(m[0])) ids.set(m[0], i + 1)
    // A range or list written with bare numbers hides task IDs from this check.
    for (const m of line.matchAll(/\bHL-\d+\s*(?:[-–—/,&]|\.\.|\bto\b|\bthrough\b|\band\b)\s*\d+\b/g)) {
      fault(`CHANGELOG.md line ${i + 1}: "${m[0]}" names a task by a bare number; write each ID as HL-<n>`)
    }
  })
  log(`task IDs: ${[...ids.keys()].join(' ') || 'none'}`)
  for (const [id, line] of ids) {
    if (dirs.has(`.hydraloop/specs/${id}`)) log(`${id}: .hydraloop/specs/${id}/ found`)
    else fault(`CHANGELOG.md line ${line}: ${id} has no spec folder .hydraloop/specs/${id}/ on the branch`)
  }
  const added = addedItems(parse(text))
  if (added === null) fault('CHANGELOG.md has no "### Added" heading')
  else if (added.length === 0) fault('CHANGELOG.md "### Added" has no list line')
  else {
    for (const it of added) {
      if (/\bHL-\d+\b/.test(it.text)) log(`line ${it.line}: names ${it.text.match(/\bHL-\d+\b/g).join(' ')}`)
      else fault(`CHANGELOG.md line ${it.line}: an Added line names no task ID ("${it.text.slice(0, 80)}")`)
    }
  }
}

// ---- Item 4: the release steps in order ----

function item4(file) {
  const text = readOrNull(file, 'docs/releasing.md')
  if (text === null) return
  const doc = parse(text)
  doc.issues.forEach((i) => fault(`docs/releasing.md ${i}`))

  // Every line that holds "npm version" holds --no-git-tag-version.
  const nv = doc.lines.filter((l) => /\bnpm version\b/.test(l.text))
  log(`lines with "npm version": ${nv.map((l) => l.n).join(', ') || 'none'}`)
  for (const l of nv) if (!l.text.includes('--no-git-tag-version')) fault(`docs/releasing.md line ${l.n}: "npm version" without --no-git-tag-version`)

  const parts = codeParts(doc)
  const cmd = (c) => parts.filter((p) => startsCommand(p.text, c))
  const bump = cmd('npm version').filter((p) => p.text.includes('--no-git-tag-version'))
  if (bump.length === 0) {
    fault('docs/releasing.md has no `npm version ... --no-git-tag-version` command in code')
    return
  }
  const anchor = bump[0]
  log(`1. npm version --no-git-tag-version: line ${anchor.line}`)

  // The next five, each in code: its first place after the bump.
  const changelog = [
    ...parts.filter((p) => /(^|[\s/])CHANGELOG\.md$/.test(p.text) || /(^|[\s/])CHANGELOG\.md(\s|$)/.test(p.text)),
    ...proseLinks(doc).filter((k) => /(^|\/)CHANGELOG\.md(#.*)?$/.test(k.target)),
  ]
  const want = [
    ['`CHANGELOG.md` (code span, code line or link)', changelog],
    ['`npm run pack:check`', cmd('npm run pack:check')],
    ['`git tag -a v`', cmd('git tag -a v')],
    ['`git push origin v`', cmd('git push origin v')],
    ['`npm publish`', cmd('npm publish')],
  ]
  // The release step: a list item that publishes the draft GitHub release, or
  // `gh release edit ... --draft=false` in code.
  const release = [
    ...listItems(doc)
      .filter((i) => /\bpublish/i.test(i.text) && /\bdraft\b/i.test(i.text) && /\bGitHub\b/.test(i.text) && /\breleases?\b/i.test(i.text))
      .map((i) => ({ line: i.line, col: 0, text: i.text })),
    ...cmd('gh release edit').filter((p) => p.text.includes('--draft=false')),
  ]
  want.push(['a step that publishes the draft GitHub release', release])
  let prev = anchor
  let prevName = '`npm version ... --no-git-tag-version`'
  want.forEach(([name, found], k) => {
    const after = found.filter((p) => before(anchor, p)).sort((a, b) => (before(a, b) ? -1 : 1))
    if (after.length === 0) {
      fault(`docs/releasing.md: ${name} not found after the \`npm version\` step`)
      return
    }
    const at = after[0]
    log(`${k + 2}. ${name}: line ${at.line}`)
    if (!before(prev, at)) fault(`docs/releasing.md line ${at.line}: ${name} comes before ${prevName} (line ${prev.line}); the order is npm version, CHANGELOG.md, npm run pack:check, git tag -a, git push origin v, npm publish, publish the draft release`)
    prev = at
    prevName = name
  })
}

// ---- Item 5: the never sentence and the two versions ----

function item5(file) {
  const text = readOrNull(file, 'docs/releasing.md')
  if (text === null) return
  const doc = parse(text)
  const ss = sentences(doc)
  const never = ss.filter(
    (s) =>
      /\bloop\b/i.test(s.text) &&
      /\bnever\b/i.test(s.text) &&
      /\bpush(es|ed|ing)?\b/i.test(s.text) &&
      /\btags?\b/i.test(s.text) &&
      /\bpublish(es|ed|ing)?\b/i.test(s.text) &&
      /\breleases?\b/i.test(s.text) &&
      /\bnpm\b/.test(s.text),
  )
  if (never.length === 0) fault('docs/releasing.md has no one sentence that says the loop never pushes tags, never publishes a release and never publishes to npm')
  else log(`never sentence, line ${never[0].line}: ${never[0].text}`)

  const hasSpan = (s, test) => spans(s.text).some((x) => test(x.text))
  const linksTo = (s, name) => links(s.text).some((k) => k.target.replace(/[#?].*$/, '').split('/').pop() === name)
  const runbook = ss.filter((s) => hasSpan(s, (t) => /^runbook:/.test(t)) && (hasSpan(s, (t) => t === 'hydraloop.yaml') || linksTo(s, 'hydraloop.yaml')))
  if (runbook.length === 0) fault('docs/releasing.md has no sentence that names `runbook:` in `hydraloop.yaml`')
  else log(`runbook sentence, line ${runbook[0].line}: ${runbook[0].text}`)
  const version = ss.filter((s) => hasSpan(s, (t) => t === 'version' || t === '"version"') && (hasSpan(s, (t) => t === 'package.json') || linksTo(s, 'package.json')))
  if (version.length === 0) fault('docs/releasing.md has no sentence that names the `version` in `package.json`')
  else log(`version sentence, line ${version[0].line}: ${version[0].text}`)
}

// ---- Item 6: paths, links, npm scripts, emoji ----

const EMOJI = [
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
]
const FILE_NAME = /^[A-Za-z0-9._-]+\.(md|json|ts|js|mjs|cjs|yaml|yml|txt|sh)$/
const DOT_NAME = /^\.[A-Za-z0-9._-]+$/
const BARE_EXT = /^\.(md|json|ts|tsx|js|mjs|cjs|yaml|yml|txt|sh)$/
const SKIP_ROOTS = ['dist', 'node_modules', 'coverage']
const planned = (p) => p === 'runbook' || p.startsWith('runbook/')

function item6(listFile, pkgFile, planningPkgFile, changelog, releasing) {
  const { files, dirs } = trackedSets(listFile)
  const roots = new Set([...files, ...dirs].map((p) => p.split('/')[0]))
  const names = new Set([...files, ...dirs].map((p) => p.split('/').pop()))
  const exists = (p) => p === '' || files.has(p) || dirs.has(p)
  const scripts = Object.keys(JSON.parse(read(pkgFile)).scripts ?? {})
  const planningScripts = planningPkgFile && fs.existsSync(planningPkgFile) ? Object.keys(JSON.parse(read(planningPkgFile)).scripts ?? {}) : []

  for (const [label, file] of [
    ['CHANGELOG.md', changelog],
    ['docs/releasing.md', releasing],
  ]) {
    const text = readOrNull(file, label)
    if (text === null) continue
    const dir = path.posix.dirname(label)
    const doc = parse(text)
    doc.issues.forEach((i) => fault(`${label} ${i}`))

    let nLinks = 0
    for (const { target, line } of proseLinks(doc)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || target.includes('<')) continue
      nLinks++
      let p = decodeURI(target.replace(/[#?].*$/, ''))
      p = p.startsWith('/') ? path.posix.normalize(p.slice(1)) : path.posix.normalize(path.posix.join(dir, p))
      p = p.replace(/\/+$/, '').replace(/^\.$/, '')
      if (p.startsWith('..')) fault(`${label} line ${line}: the link ${target} leaves the repo`)
      else if (planned(p)) log(`${label} line ${line}: link ${target}: planned (E5)`)
      else if (!exists(p)) fault(`${label} line ${line}: the link ${target} points to ${p}, which is not on the branch`)
      else log(`${label} line ${line}: link ${target}: ${p} found`)
    }

    let nPaths = 0
    for (const l of doc.lines) {
      if (l.kind !== 'prose') continue
      for (const { text: s } of spans(l.text)) {
        if (/\s|[<*]|:\/\//.test(s) || /^[-@#]/.test(s) || BARE_EXT.test(s)) continue
        let q = s
        if (q.startsWith('./') || q.startsWith('../')) q = path.posix.normalize(path.posix.join(dir, q))
        q = q.replace(/\/+$/, '')
        if (planned(q)) {
          log(`${label} line ${l.n}: path ${s}: planned (E5)`)
          continue
        }
        if (s.includes('/')) {
          const root = q.split('/')[0]
          // A path: its first part is a top-level name, it ends in a file name, or it
          // ends in "/". Refs like origin/main and hl/112-x are none of these.
          const looksPath = roots.has(root) || FILE_NAME.test(q.split('/').pop()) || s.endsWith('/')
          if (!looksPath || SKIP_ROOTS.includes(root)) continue
          nPaths++
          if (q.startsWith('..')) fault(`${label} line ${l.n}: the path \`${s}\` leaves the repo`)
          else if (!exists(q)) fault(`${label} line ${l.n}: the path \`${s}\` is not on the branch`)
          else log(`${label} line ${l.n}: path ${s}: found`)
        } else if (FILE_NAME.test(q) || DOT_NAME.test(q)) {
          nPaths++
          if (!names.has(q)) fault(`${label} line ${l.n}: no file or folder named \`${s}\` is on the branch`)
          else log(`${label} line ${l.n}: name ${s}: found`)
        }
      }
    }
    log(`${label}: ${nLinks} relative links, ${nPaths} paths in backticks checked`)

    let nRun = 0
    for (const l of doc.lines) {
      for (const m of l.text.matchAll(/\bnpm run(?:-script)?[ \t]+([^\s`'"&|;)<]+)/g)) {
        nRun++
        const name = m[1]
        if (scripts.includes(name)) log(`${label} line ${l.n}: npm run ${name}: in package.json`)
        else if (planningScripts.includes(name) && /\bcd planning\b/.test(l.text.slice(0, m.index))) log(`${label} line ${l.n}: npm run ${name}: in planning/package.json, after cd planning`)
        else fault(`${label} line ${l.n}: npm run ${name} is not a script in package.json`)
      }
    }
    log(`${label}: ${nRun} npm run commands checked`)

    let lineNo = 1
    let col = 0
    let nEmoji = 0
    for (const ch of text) {
      col++
      if (ch === '\n') {
        lineNo++
        col = 0
        continue
      }
      const cp = ch.codePointAt(0)
      if (EMOJI.some(([a, b]) => cp >= a && cp <= b)) {
        nEmoji++
        fault(`${label} line ${lineNo} col ${col}: emoji U+${cp.toString(16).toUpperCase().padStart(4, '0')}`)
      }
    }
    log(`${label}: ${nEmoji} emoji`)
  }
}

// ---- Item 8: the diff scope ----

function item8(file) {
  const rows = read(file).split('\n').filter(Boolean)
  const seen = new Map()
  for (const row of rows) {
    const [status, ...paths] = row.split('\t')
    for (const p of paths) {
      seen.set(p, status)
      if (p === 'CHANGELOG.md' || p === 'docs/releasing.md') {
        if (status !== 'A') fault(`${p} has status ${status}; it must be new (A)`)
        else log(`${status} ${p}: ok`)
      } else if (p.startsWith('.hydraloop/specs/HL-112/')) log(`${status} ${p}: ok (spec folder)`)
      else if (p.startsWith('.hydraloop/memory/archive/')) fault(`the diff touches ${p}; .hydraloop/memory/archive/ is not allowed`)
      else if (p.startsWith('.hydraloop/memory/')) log(`${status} ${p}: ok (memory)`)
      else fault(`the diff touches ${p} (${status}); only CHANGELOG.md, docs/releasing.md, .hydraloop/specs/HL-112/ and .hydraloop/memory/ are allowed`)
    }
  }
  for (const p of ['CHANGELOG.md', 'docs/releasing.md']) if (!seen.has(p)) fault(`the diff does not add ${p}`)
}

// ---- Bad cases ----

const GOOD_CHANGELOG = `# Changelog

All notable changes to HydraLoop are written here. The format is [Keep a Changelog](${KAC}), and the project uses [Semantic Versioning](${SEMVER}).

## [Unreleased]

### Added

- The CLI shell and the \`version\` command (HL-101 to HL-106).
- Packaging and \`npm run pack:check\`
  (HL-111).

### Fixed

- A doc fix (HL-108).

[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/commits/main
`

const GOOD_RELEASING = `# Releasing

Only Son releases, by hand. The loop never pushes tags, never publishes a GitHub release and never publishes to npm.

## Versions

The package version is the \`version\` in \`package.json\`. The runbook version is \`runbook:\` in \`hydraloop.yaml\`. The \`runbook/\` folder ships once E5 adds it (planned). See [the changelog](../CHANGELOG.md) and [the decisions](../.hydraloop/DECISIONS.md).

## Steps

1. Make a branch from \`origin/main\`.
2. Bump the version:

   \`\`\`sh
   npm version 0.1.0 --no-git-tag-version
   \`\`\`

3. Move the Unreleased lines in \`CHANGELOG.md\` to the new version.
4. Run \`npm ci\`, \`npm run lint\` and \`npm run pack:check\`, then \`cd planning && npm ci && npm run check\`.
5. Commit, push, open a PR, wait for CI and merge.
6. Tag the merge commit with \`git tag -a v<version> -m v<version>\`, then run \`git push origin v<version>\`.
7. Run \`npm publish\` from a clean checkout of the tag.
8. Publish the draft GitHub release for the version, with the changelog section as its notes.
`

const GOOD_REPORT = (sha) => `Reader report.
- git switch -c release-0.1.0 origin/main: exit 0
commit: ${sha}
Steps I could not follow: none
`

const GOOD_DIFF = `A\tCHANGELOG.md
A\tdocs/releasing.md
A\t.hydraloop/specs/HL-112/spec.md
A\t.hydraloop/memory/docs/new-entry.md
`

// [name, which file, item, edit of the good text, the fault text it must cause]
const CASES = [
  ['CHANGELOG with ### Misc', 'cl', 2, (t) => t.replace('### Fixed', '### Misc'), '"### Misc" is not a Keep a Changelog heading'],
  ['CHANGELOG with ### added (case)', 'cl', 2, (t) => t.replace('### Fixed', '### fixed'), '"### fixed" is not a Keep a Changelog heading'],
  ['CHANGELOG with a ## [0.1.0] section', 'cl', 2, (t) => t.replace('### Fixed', '## [0.1.0] - 2026-12-12\n\n### Fixed'), 'the only level-2 heading is'],
  ['CHANGELOG with a setext level-2 heading', 'cl', 2, (t) => t.replace('### Fixed', 'Old notes\n---------\n\n### Fixed'), 'setext heading'],
  ['CHANGELOG first line "# Change log"', 'cl', 2, (t) => t.replace('# Changelog', '# Change log'), 'not "# Changelog"'],
  ['CHANGELOG first line after a blank line', 'cl', 2, (t) => '\n' + t, 'not "# Changelog"'],
  ['CHANGELOG names Keep a Changelog only as a word', 'cl', 2, (t) => t.replace(`[Keep a Changelog](${KAC})`, 'Keep a Changelog 1.1.0'), `no link to ${KAC}`],
  ['CHANGELOG has the Keep a Changelog URL only in a code span', 'cl', 2, (t) => t.replace(`[Keep a Changelog](${KAC})`, `\`${KAC}\``), `no link to ${KAC}`],
  ['CHANGELOG links Semantic Versioning 1.0.0', 'cl', 2, (t) => t.replace('v2.0.0', 'v1.0.0'), `no link to ${SEMVER}`],
  ['CHANGELOG with no ### Added', 'cl', 2, (t) => t.replace('### Added', '### Changed'), 'no "### Added" heading'],
  ['CHANGELOG ### Added with no list line', 'cl', 2, (t) => t.replace(/### Added\n\n[\s\S]*?\n\n### Fixed/, '### Added\n\nNothing yet.\n\n### Fixed'), '"### Added" has no list line'],
  ['CHANGELOG with a line after the [Unreleased] link', 'cl', 2, (t) => t + '[0.0.0]: https://github.com/son-nguyen-301/HydraLoop/\n', 'does not end with a line that starts'],
  ['CHANGELOG [Unreleased] link to another repo', 'cl', 2, (t) => t.replace('son-nguyen-301/HydraLoop/commits', 'someone/HydraLoop/commits'), 'does not end with a line that starts'],
  ['CHANGELOG names HL-999 (no spec folder)', 'cl', 3, (t) => t.replace('(HL-108)', '(HL-999)'), 'HL-999 has no spec folder'],
  ['CHANGELOG Added line with no task ID', 'cl', 3, (t) => t.replace('(HL-101 to HL-106)', '(the first tasks)'), 'an Added line names no task ID'],
  ['CHANGELOG range with a bare number', 'cl', 3, (t) => t.replace('HL-101 to HL-106', 'HL-101 to 106'), 'names a task by a bare number'],
  ['releasing.md with npm version 0.1.0 and no --no-git-tag-version', 'rel', 4, (t) => t.replace('   npm version 0.1.0 --no-git-tag-version\n', '   npm version 0.1.0 --no-git-tag-version\n   npm version 0.1.0\n'), '"npm version" without --no-git-tag-version'],
  ['releasing.md with "npm version" in prose, no flag', 'rel', 4, (t) => t.replace('2. Bump the version:', '2. Bump the version with `npm version`:'), '"npm version" without --no-git-tag-version'],
  ['releasing.md with pack:check after the tag', 'rel', 4, (t) => t.replace(' and `npm run pack:check`, then', ', then').replace('7. Run `npm publish`', '7. Run `npm run pack:check`, then `npm publish`'), 'comes before'],
  ['releasing.md with npm publish before the tag push', 'rel', 4, (t) => t.replace('7. Run `npm publish`', '7. Run it').replace('6. Tag', '6. Run `npm publish`. Tag'), 'comes before'],
  ['releasing.md with the bump after the CHANGELOG step', 'rel', 4, (t) => t.replace('3. Move the Unreleased lines in `CHANGELOG.md`', '3. Move the Unreleased lines').replace('1. Make a branch', '1. Edit `CHANGELOG.md`. Make a branch'), '`CHANGELOG.md` (code span, code line or link) not found after'],
  ['releasing.md says git tag -a only in prose', 'rel', 4, (t) => t.replace('`git tag -a v<version> -m v<version>`', 'git tag -a v<version>'), '`git tag -a v` not found after'],
  ['releasing.md says git push origin v only in prose', 'rel', 4, (t) => t.replace('run `git push origin v<version>`', 'run git push origin v<version>'), '`git push origin v` not found after'],
  ['releasing.md with no npm publish', 'rel', 4, (t) => t.replace('7. Run `npm publish` from a clean checkout of the tag.', '7. Publish to npm from a clean checkout of the tag.'), '`npm publish` not found after'],
  ['releasing.md with no draft release step', 'rel', 4, (t) => t.replace('8. Publish the draft GitHub release for the version', '8. Tell the team about the version'), 'a step that publishes the draft GitHub release not found after'],
  ['releasing.md with no never sentence', 'rel', 5, (t) => t.replace(' The loop never pushes tags, never publishes a GitHub release and never publishes to npm.', ''), 'no one sentence'],
  ['releasing.md never sentence without npm', 'rel', 5, (t) => t.replace(' and never publishes to npm.', '.'), 'no one sentence'],
  ['releasing.md never sentence split in two', 'rel', 5, (t) => t.replace(' and never publishes to npm.', '. It never publishes to npm.'), 'no one sentence'],
  ['releasing.md says "HydraLoop never" not "the loop never"', 'rel', 5, (t) => t.replace('The loop never pushes', 'HydraLoop never pushes'), 'no one sentence'],
  ['releasing.md names runbook without runbook:', 'rel', 5, (t) => t.replace('`runbook:` in', 'the runbook line in'), 'names `runbook:` in `hydraloop.yaml`'],
  ['releasing.md names runbook: but not hydraloop.yaml', 'rel', 5, (t) => t.replace('`runbook:` in `hydraloop.yaml`', '`runbook:` in the config'), 'names `runbook:` in `hydraloop.yaml`'],
  ['releasing.md says version only as a word', 'rel', 5, (t) => t.replace('the `version` in `package.json`', 'the version in `package.json`'), 'names the `version` in `package.json`'],
  ['releasing.md with a broken relative link', 'rel', 6, (t) => t.replace('(../CHANGELOG.md)', '(../CHANGELOG.mdx)'), 'the link ../CHANGELOG.mdx points to'],
  ['releasing.md links CHANGELOG.md from docs/ as if at the root', 'rel', 6, (t) => t.replace('(../CHANGELOG.md)', '(CHANGELOG.md)'), 'points to docs/CHANGELOG.md'],
  ['releasing.md with a wrong backticked path', 'rel', 6, (t) => t.replace('`origin/main`', '`docs/release.md`'), 'the path `docs/release.md` is not on the branch'],
  ['releasing.md with a wrong backticked folder', 'rel', 6, (t) => t.replace('`origin/main`', '`scripts/release/`'), 'the path `scripts/release/` is not on the branch'],
  ['releasing.md with a wrong bare file name', 'rel', 6, (t) => t.replace('`hydraloop.yaml`', '`hydraloop.yml`'), 'no file or folder named `hydraloop.yml`'],
  ['releasing.md with npm run pack-check', 'rel', 6, (t) => t.replace('`npm run pack:check`', '`npm run pack-check`'), 'npm run pack-check is not a script'],
  ['releasing.md with npm run check outside planning', 'rel', 6, (t) => t.replace('`cd planning && npm ci && npm run check`', '`npm run check`'), 'npm run check is not a script'],
  ['releasing.md with an emoji', 'rel', 6, (t) => t.replace('# Releasing', '# Releasing ✅'), 'emoji U+2705'],
  ['CHANGELOG with an emoji', 'cl', 6, (t) => t.replace('## [Unreleased]', '## [Unreleased] \u{1F680}'), 'emoji U+1F680'],
]

const REPORT_CASES = [
  ['reader report missing', () => null, 'not found'],
  ['reader report with no commit line', (sha) => GOOD_REPORT(sha).replace(/^commit: .*\n/m, ''), 'no "commit: <40-char sha>" line'],
  ['reader report on another commit', () => GOOD_REPORT('0'.repeat(40)), 'neither HEAD nor'],
  ['reader report that could not follow a step', (sha) => GOOD_REPORT(sha).replace('Steps I could not follow: none', 'Steps I could not follow:\n- step 4: npm run pack:check printed 0.0.0'), 'the reader could not follow'],
  ['reader report with notes after the none line', (sha) => GOOD_REPORT(sha) + 'A note.\n', 'does not end with the line'],
]

const DIFF_CASES = [
  ['diff that changes src/', (t) => t + 'M\tsrc/cli/version.ts\n', 'the diff touches src/cli/version.ts'],
  ['diff that changes package.json', (t) => t + 'M\tpackage.json\n', 'the diff touches package.json'],
  ['diff with CHANGELOG.md modified, not new', (t) => t.replace('A\tCHANGELOG.md', 'M\tCHANGELOG.md'), 'CHANGELOG.md has status M'],
  ['diff with no docs/releasing.md', (t) => t.replace('A\tdocs/releasing.md\n', ''), 'does not add docs/releasing.md'],
  ['diff in .hydraloop/memory/archive/', (t) => t + 'A\t.hydraloop/memory/archive/old.md\n', '.hydraloop/memory/archive/ is not allowed'],
  ['diff in another spec folder', (t) => t + 'M\t.hydraloop/specs/HL-111/tests.md\n', 'the diff touches .hydraloop/specs/HL-111/tests.md'],
  ['diff that renames a file to docs/releasing.md', (t) => t.replace('A\tdocs/releasing.md', 'R100\tdocs/old.md\tdocs/releasing.md'), 'docs/releasing.md has status R100'],
]

function bad(listFile, pkgFile, planningPkgFile) {
  const self = fileURLToPath(import.meta.url)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl112-bad-'))
  try {
    // The tracked list as the PR will have it: the two docs are on the branch.
    const list = path.join(tmp, 'tracked.txt')
    const tracked = new Set(read(listFile).split('\n').filter(Boolean))
    tracked.add('CHANGELOG.md')
    tracked.add('docs/releasing.md')
    fs.writeFileSync(list, [...tracked].join('\n') + '\n')
    const write = (name, text) => {
      const f = path.join(tmp, name)
      if (text !== null) fs.writeFileSync(f, text)
      return text === null ? '' : f
    }
    const run = (item, cl, rel, extra = {}) => {
      const args = {
        1: [extra.report, extra.head, extra.doc],
        2: [cl],
        3: [cl, list],
        4: [rel],
        5: [rel],
        6: [list, pkgFile, planningPkgFile, cl, rel],
        8: [extra.diff],
      }[item]
      const r = spawnSync(process.execPath, [self, `item${item}`, ...args], { encoding: 'utf8' })
      return { code: r.status, bads: r.stdout.split('\n').filter((l) => l.startsWith('BAD: ')) }
    }

    const cl = write('CHANGELOG.good.md', GOOD_CHANGELOG)
    const rel = write('releasing.good.md', GOOD_RELEASING)
    const sha = 'a'.repeat(40)
    const doc = 'b'.repeat(40)
    const report = write('report.good.txt', GOOD_REPORT(sha))
    const diff = write('diff.good.txt', GOOD_DIFF)
    for (const item of [1, 2, 3, 4, 5, 6, 8]) {
      const r = run(item, cl, rel, { report, head: sha, doc, diff })
      if (r.code === 0) log(`good copy, item ${item}: passes`)
      else fault(`the good copy fails item ${item}: ${r.bads.join(' | ')}`)
    }
    // A report on the last commit of docs/releasing.md (not HEAD) passes too.
    const r2 = run(1, cl, rel, { report: write('report.doc.txt', GOOD_REPORT(doc)), head: sha, doc })
    if (r2.code === 0) log("good copy, item 1, report on HEAD's last commit of docs/releasing.md: passes")
    else fault(`a report on the doc's commit fails: ${r2.bads.join(' | ')}`)

    let k = 0
    const expect = (name, item, r, want) => {
      const hit = r.bads.find((b) => b.includes(want))
      if (r.code === 1 && hit) log(`bad case "${name}", item ${item}: fails as it must: ${hit.slice(5)}`)
      else if (r.code === 1) fault(`bad case "${name}", item ${item}: fails, but not with "${want}": ${r.bads.join(' | ')}`)
      else fault(`bad case "${name}", item ${item}: passes; it must fail with "${want}"`)
    }
    for (const [name, which, item, edit, want] of CASES) {
      k++
      const base = which === 'cl' ? GOOD_CHANGELOG : GOOD_RELEASING
      const text = edit(base)
      if (text === base) {
        fault(`bad case "${name}": the edit changed nothing`)
        continue
      }
      const f = write(`case-${k}.md`, text)
      expect(name, item, run(item, which === 'cl' ? f : cl, which === 'rel' ? f : rel), want)
    }
    // Both docs missing.
    expect('no CHANGELOG.md', 2, run(2, '', rel), 'CHANGELOG.md not found')
    expect('no docs/releasing.md', 4, run(4, cl, ''), 'docs/releasing.md not found')
    for (const [name, make, want] of REPORT_CASES) {
      k++
      const text = make(sha)
      expect(name, 1, run(1, cl, rel, { report: write(`report-${k}.txt`, text), head: sha, doc }), want)
    }
    expect('docs/releasing.md not at HEAD', 1, run(1, cl, rel, { report, head: sha, doc: '' }), 'not at HEAD')
    for (const [name, edit, want] of DIFF_CASES) {
      k++
      expect(name, 8, run(8, cl, rel, { diff: write(`diff-${k}.txt`, edit(GOOD_DIFF)) }), want)
    }
    log(`${CASES.length + 2 + REPORT_CASES.length + 1 + DIFF_CASES.length} bad cases run`)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---- Main ----

const [mode, ...args] = process.argv.slice(2)
const items = { item1, item2, item3, item4, item5, item6, item8, bad }
if (!items[mode]) {
  console.log(`BAD: unknown mode ${mode}`)
  process.exit(2)
}
items[mode](...args)
log(nFaults === 0 ? 'OK' : `${nFaults} faults`)
process.exit(nFaults === 0 ? 0 : 1)

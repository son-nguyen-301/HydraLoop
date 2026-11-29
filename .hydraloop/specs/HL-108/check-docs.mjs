#!/usr/bin/env node
// Checks for HL-108: README.md and CONTRIBUTING.md follow the conventions in tests.md.
// Node built-ins only. proofs.sh calls it once per item:
//   node check-docs.mjs item1 <README.md> <src repo> <temp dir>
//   node check-docs.mjs item2 <README.md> <README.md on main>
//   node check-docs.mjs item3 <CONTRIBUTING.md> <README.md> <package.json> <planning/package.json>
//   node check-docs.mjs item4 <tracked file list> <README.md> <CONTRIBUTING.md>
//   node check-docs.mjs item5 <CONTRIBUTING.md> <src repo> <temp dir> <tracked file list>
// It prints what it checks and runs, one BAD: line per fault, and exits 1 on any fault.
// Items 1 and 5 clone <src repo> into <temp dir> and run commands there, never in <src repo>.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const faults = []
function recordFault(msg) {
  faults.push(msg)
  console.log(`BAD: ${msg}`)
}
const fault = recordFault
function log(msg) {
  console.log(msg)
}
function read(file) {
  return fs.readFileSync(file, 'utf8')
}

// ---- Markdown, as far as the conventions need it ----

const FENCE_OPEN = /^(`{3,}|~{3,})[ \t]*([^\s`~]*)[ \t]*$/
const INDENTED_FENCE = /^[ \t]+(`{3,}|~{3,})/
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/

// parse(text): headings, fenced blocks and prose lines. Each block knows its level-2
// section and the nearest non-blank prose line before its fence (`before`).
function parse(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const headings = []
  const blocks = []
  const prose = []
  const issues = []
  let fence = null
  let section = null
  let before = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const n = i + 1
    if (fence) {
      if (line.trimEnd() === fence.marker) {
        blocks.push(fence.block)
        fence = null
        before = ''
      } else {
        fence.block.lines.push(line)
      }
      continue
    }
    const open = FENCE_OPEN.exec(line)
    if (open) {
      fence = { marker: open[1], block: { lang: open[2], lines: [], line: n, before, section } }
      continue
    }
    if (INDENTED_FENCE.test(line)) {
      issues.push(`line ${n}: a fence must start at column 0`)
    }
    const h = HEADING.exec(line)
    if (h) {
      const level = h[1].length
      headings.push({ level, title: h[2], line: n })
      if (level <= 2) section = level === 2 ? h[2].trim().toLowerCase() : null
    }
    prose.push({ text: line, line: n, section })
    if (line.trim() !== '') before = line
  }
  if (fence) issues.push(`line ${fence.block.line}: a fence is never closed`)
  return { lines, headings, blocks, prose, issues }
}

// The level-2 heading with this title (any case), or a fault when it is missing or twice.
function hasSection(doc, title, file) {
  const found = doc.headings.filter((h) => h.level === 2 && h.title.trim().toLowerCase() === title.toLowerCase())
  if (found.length === 0) {
    fault(`${file} has no "## ${title}" heading`)
    return false
  }
  if (found.length > 1) {
    fault(`${file} has "## ${title}" ${found.length} times`)
    return false
  }
  return true
}

function sectionBlocks(doc, title) {
  return doc.blocks.filter((b) => b.section === title.toLowerCase())
}

// The commands in an sh block: every non-blank line, one command each.
function commands(block, file, fault = recordFault) {
  const out = []
  block.lines.forEach((raw, k) => {
    const line = raw.trim()
    if (line === '') return
    const where = `${file} line ${block.line + 1 + k}`
    if (/^[$>] /.test(line)) fault(`${where}: no prompt in an sh block ("${line}")`)
    else if (line.startsWith('#')) fault(`${where}: no comment in an sh block ("${line}")`)
    else if (line.endsWith('\\')) fault(`${where}: no line continuation in an sh block`)
    out.push(line)
  })
  return out
}

// Inline code spans and links on prose lines.
function spans(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1])
}
function links(text) {
  const plain = text.replace(/`[^`]*`/g, '')
  const out = [...plain.matchAll(/\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1])
  const ref = /^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)/.exec(plain)
  if (ref) out.push(ref[1])
  return out
}
function docLinks(doc) {
  return doc.prose.flatMap((p) => links(p.text).map((target) => ({ target, line: p.line })))
}

// Lines compared the same way for every expected output: trailing space on each line and
// trailing blank lines do not count.
function normalize(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd())
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n')
}

// ---- Running commands ----

const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`

function cleanEnv() {
  const env = { ...process.env, NO_COLOR: '1' }
  for (const k of ['GITHUB_TOKEN', 'GH_TOKEN', 'PLANNING_TOKEN', 'NPM_TOKEN', 'NODE_AUTH_TOKEN', 'FORCE_COLOR']) {
    delete env[k]
  }
  return env
}

// runSequence(steps, cwd, dir): run each step's `run` text in one bash, in order, from cwd,
// the way a reader types them (a cd carries on). Stops at the first non-zero exit.
// Returns each step with code (null when not run), out and err.
function runSequence(steps, cwd, dir) {
  fs.mkdirSync(dir, { recursive: true })
  let script = `cd ${shq(cwd)} || exit 99\n`
  steps.forEach((s, k) => {
    const o = path.join(dir, String(k))
    script += `{ ${s.run}\n} >${shq(o + '.out')} 2>${shq(o + '.err')} </dev/null\n`
    script += `c=$?; echo $c >${shq(o + '.code')}; [ $c = 0 ] || exit 0\n`
  })
  const file = path.join(dir, 'steps.sh')
  fs.writeFileSync(file, script)
  const r = spawnSync('bash', [file], { env: cleanEnv(), timeout: 40 * 60 * 1000, encoding: 'utf8' })
  if (r.status === 99) fault(`could not cd to ${cwd}`)
  if (r.error) fault(`bash failed: ${r.error.message}`)
  return steps.map((s, k) => {
    const o = path.join(dir, String(k))
    const get = (ext) => (fs.existsSync(o + ext) ? read(o + ext) : '')
    const code = fs.existsSync(o + '.code') ? Number(read(o + '.code').trim()) : null
    return { ...s, code, out: get('.out'), err: get('.err') }
  })
}

// report(results, label): log each command and its output, and fault on a bad exit code or
// an output that differs from the expected one.
function report(results, label) {
  for (const r of results) {
    log(`$ ${r.cmd}`)
    if (r.run !== r.cmd) log(`  (ran as: ${r.run})`)
    if (r.code === null) {
      log('[not run: an earlier command failed]')
      continue
    }
    if (r.out) log(r.out.replace(/\n$/, ''))
    if (r.err) log(`[stderr]\n${r.err.replace(/\n$/, '')}`)
    log(`[exit ${r.code}]`)
    if (r.code !== 0) fault(`${label}: "${r.cmd}" exited ${r.code}`)
    if (r.expected !== undefined && r.code === 0) {
      if (normalize(r.out) === normalize(r.expected)) {
        log('[output matches the text block]')
      } else {
        log(`[output differs; the text block says]\n${r.expected}`)
        fault(`${label}: the output of "${r.cmd}" is not what the text block after it shows`)
      }
    }
  }
}

// run(cmd, args, cwd): one plain command, logged. Returns { code, out, err }.
function run(cmd, args, cwd) {
  log(`$ ${[cmd, ...args].join(' ')}   (in ${cwd})`)
  const r = spawnSync(cmd, args, { cwd, env: cleanEnv(), timeout: 30 * 60 * 1000, encoding: 'utf8' })
  const out = r.stdout ?? ''
  const err = r.stderr ?? ''
  if (out) log(out.replace(/\n$/, ''))
  if (err) log(`[stderr]\n${err.replace(/\n$/, '')}`)
  const code = r.status ?? 1
  log(`[exit ${code}${r.error ? `: ${r.error.message}` : ''}]`)
  return { code, out, err }
}

// ---- Item 1: README's Build and test and Quick start blocks run as written ----

const REPO_URLS = ['https://github.com/son-nguyen-301/HydraLoop.git', 'https://github.com/son-nguyen-301/HydraLoop']
const BUILD_NEEDS = ['npm ci', 'npm run lint', 'npm run typecheck', 'npm test', 'npm run build']
const QUICK_NEEDS = ['node dist/cli/main.js --help', 'node dist/cli/main.js --version', 'node dist/cli/main.js version --json']

function item1(readme, src, tmp) {
  const doc = parse(read(readme))
  doc.issues.forEach((i) => fault(`README.md ${i}`))
  const okBuild = hasSection(doc, 'Build and test', 'README.md')
  const okQuick = hasSection(doc, 'Quick start', 'README.md')
  if (!okBuild || !okQuick) return

  const build = []
  for (const b of sectionBlocks(doc, 'Build and test')) {
    if (b.lang !== 'sh') {
      fault(`README.md line ${b.line}: a "${b.lang || 'untagged'}" block in Build and test; it holds sh blocks only`)
      continue
    }
    build.push(...commands(b, 'README.md'))
  }
  if (build.length === 0) fault('Build and test has no command in an sh block')

  let dir = 'HydraLoop'
  const clone = /^git clone (\S+)(?: (\S+))?$/.exec(build[0] ?? '')
  if (!clone) {
    fault('the first Build and test command is not "git clone <url>"')
  } else {
    if (!REPO_URLS.includes(clone[1])) fault(`the git clone URL is ${clone[1]}, not ${REPO_URLS[0]}`)
    dir = clone[2] ?? path.basename(clone[1]).replace(/\.git$/, '')
    if (build[1] !== `cd ${dir}`) fault(`the second Build and test command is not "cd ${dir}"`)
  }
  const parts = build.flatMap((c) => c.split('&&').map((p) => p.trim()))
  for (const need of BUILD_NEEDS) {
    if (!parts.includes(need)) fault(`Build and test does not run "${need}"`)
  }
  const ci = parts.indexOf('npm ci')
  for (const need of BUILD_NEEDS.slice(1)) {
    const at = parts.indexOf(need)
    if (ci !== -1 && at !== -1 && at < ci) fault(`Build and test runs "${need}" before "npm ci"`)
  }

  const quick = []
  const qb = sectionBlocks(doc, 'Quick start')
  for (let i = 0; i < qb.length; i++) {
    const b = qb[i]
    if (b.lang === 'sh') {
      const cs = commands(b, 'README.md')
      const next = qb[i + 1]
      if (cs.length !== 1) fault(`README.md line ${b.line}: a Quick start sh block holds ${cs.length} commands, not one`)
      if (!next || next.lang !== 'text') {
        fault(`README.md line ${b.line}: the Quick start sh block is not followed by a text block`)
        continue
      }
      if (cs.length === 1) quick.push({ cmd: cs[0], expected: next.lines.join('\n') })
      i++
    } else if (b.lang === 'text') {
      fault(`README.md line ${b.line}: a text block in Quick start that does not follow an sh block`)
    } else {
      fault(`README.md line ${b.line}: a "${b.lang || 'untagged'}" block in Quick start; it holds sh and text blocks only`)
    }
  }
  for (const need of QUICK_NEEDS) {
    if (!quick.some((q) => q.cmd === need)) fault(`Quick start does not show "${need}"`)
  }
  if (faults.length) return

  log(`Build and test: ${build.length} commands. Quick start: ${quick.length} commands.`)
  const work = path.join(tmp, 'reader')
  fs.mkdirSync(work, { recursive: true })
  const steps = [
    ...build.map((cmd, k) =>
      k === 0 ? { cmd, run: `git clone -q ${shq(src)} ${shq(dir)}` } : { cmd, run: cmd },
    ),
    ...quick.map((q) => ({ cmd: q.cmd, run: q.cmd, expected: q.expected })),
  ]
  log(`Running in ${work} (empty). The git clone line clones ${src} at its HEAD.`)
  report(runSequence(steps, work, path.join(tmp, 'out1')), 'README')
}

// ---- Item 2: README sections and links ----

const DESIGN_URL = 'https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4'
const README_SECTIONS = ['The parts', 'Install', 'Build and test', 'Quick start', 'The loop']

function item2(readme, oldReadme) {
  const doc = parse(read(readme))
  const old = parse(read(oldReadme))
  doc.issues.forEach((i) => fault(`README.md ${i}`))
  log(`headings: ${doc.headings.map((h) => `${'#'.repeat(h.level)} ${h.title}`).join(' | ')}`)

  const firstLine = doc.lines.find((l) => l.trim() !== '')
  if (firstLine !== '# HydraLoop') fault(`the first line is "${firstLine}", not "# HydraLoop"`)
  const firstH2 = doc.headings.find((h) => h.level === 2)?.line ?? Infinity
  const intro = doc.prose.filter((p) => p.line < firstH2 && p.text.trim() !== '' && !HEADING.test(p.text))
  if (intro.length === 0) fault('README says nothing before its first "##" heading (what it is)')
  const oldIntro = old.prose.find((p) => p.text.trim() !== '' && !HEADING.test(p.text))
  if (oldIntro && !doc.prose.some((p) => p.text === oldIntro.text)) {
    fault(`Son's intro line is gone: "${oldIntro.text.slice(0, 60)}..."`)
  }
  for (const s of README_SECTIONS) hasSection(doc, s, 'README.md')

  const targets = new Set(docLinks(doc).map((l) => l.target))
  log(`links: ${[...targets].join(' ')}`)
  if (!targets.has(DESIGN_URL)) fault(`no link to the design doc ${DESIGN_URL}`)
  if (![...targets].some((t) => t.replace(/^\.\//, '').startsWith('planning/'))) fault('no link into planning/')
  if (!targets.has('CONTRIBUTING.md') && !targets.has('./CONTRIBUTING.md')) fault('no link to CONTRIBUTING.md')
  const oldTargets = [...new Set(docLinks(old).map((l) => l.target))]
  log(`links on main: ${oldTargets.length}`)
  for (const t of oldTargets) {
    if (!targets.has(t)) fault(`the link ${t} from the README on main is gone`)
  }
}

// ---- Item 3: CONTRIBUTING sections and npm scripts ----

const CONTRIB_SECTIONS = ['Set up', 'Scripts', 'Add a command', 'Tests', 'PR rules']

function item3(contrib, readme, pkgFile, planningPkgFile) {
  const doc = parse(read(contrib))
  doc.issues.forEach((i) => fault(`CONTRIBUTING.md ${i}`))
  log(`headings: ${doc.headings.map((h) => `${'#'.repeat(h.level)} ${h.title}`).join(' | ')}`)
  for (const s of CONTRIB_SECTIONS) hasSection(doc, s, 'CONTRIBUTING.md')

  const scripts = Object.keys(JSON.parse(read(pkgFile)).scripts ?? {})
  const planning = Object.keys(JSON.parse(read(planningPkgFile)).scripts ?? {})
  log(`package.json scripts: ${scripts.join(' ')}`)

  // What the Scripts section names: inline code spans and sh lines, split at &&.
  const named = new Set()
  const add = (s) => s.split('&&').forEach((p) => named.add(p.trim()))
  doc.prose.filter((p) => p.section === 'scripts').forEach((p) => spans(p.text).forEach(add))
  sectionBlocks(doc, 'Scripts').filter((b) => b.lang === 'sh').forEach((b) => b.lines.forEach(add))
  for (const key of scripts) {
    const ok = named.has(`npm run ${key}`) || (key === 'test' && named.has('npm test'))
    if (!ok) fault(`the Scripts section does not name \`npm run ${key}\`${key === 'test' ? ' or `npm test`' : ''}`)
  }
  const sectionText = [
    ...doc.prose.filter((p) => p.section === 'scripts').map((p) => p.text),
    ...sectionBlocks(doc, 'Scripts').flatMap((b) => b.lines),
  ].join('\n')
  if (!named.has('npm run check') || !sectionText.includes('planning')) {
    fault('the Scripts section does not give the planning check (`npm run check` in planning/)')
  }

  for (const [file, label] of [
    [contrib, 'CONTRIBUTING.md'],
    [readme, 'README.md'],
  ]) {
    const text = read(file)
    for (const m of text.matchAll(/\bnpm run ([^\s`'"&|;()<>,]+)/g)) {
      const x = m[1].replace(/[.,:;]+$/, '')
      const real = scripts.includes(x) || (x === 'check' && planning.includes('check'))
      log(`${label}: npm run ${x}: ${real ? 'a script' : 'NOT a script'}`)
      if (!real) fault(`${label} runs "npm run ${x}", which is not a script in package.json`)
    }
    for (const m of text.matchAll(/\bnpm (test|start|stop|restart)\b(?!:)/g)) {
      if (!scripts.includes(m[1])) fault(`${label} runs "npm ${m[1]}", which is not a script in package.json`)
    }
  }
}

// ---- The Add a command steps (items 4 and 5) ----

const PATH_LINE = /`([^`\s]+)`:\s*$/
const EXISTING_COMMANDS = ['version', 'help']

function addSteps(doc, fault = recordFault) {
  const steps = []
  const blocks = sectionBlocks(doc, 'Add a command')
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.lang === 'ts') {
      const m = PATH_LINE.exec(b.before)
      if (!m) {
        fault(`CONTRIBUTING.md line ${b.line}: the line before this ts block does not end with the file path in backticks and a colon`)
        continue
      }
      const p = m[1]
      if (p.startsWith('/') || p.split('/').includes('..') || !/^(src|test)\//.test(p)) {
        fault(`CONTRIBUTING.md line ${b.line}: the path ${p} is not under src/ or test/`)
        continue
      }
      steps.push({ kind: 'file', path: p, content: b.lines.join('\n') + '\n', line: b.line })
    } else if (b.lang === 'sh') {
      const cs = commands(b, 'CONTRIBUTING.md', fault)
      const next = blocks[i + 1]
      if (next && next.lang === 'text') {
        if (cs.length !== 1) fault(`CONTRIBUTING.md line ${b.line}: an sh block before a text block holds ${cs.length} commands, not one`)
        steps.push({ kind: 'sh', cmds: cs, expected: next.lines.join('\n'), line: b.line })
        i++
      } else {
        steps.push({ kind: 'sh', cmds: cs, line: b.line })
      }
    } else if (b.lang === 'text') {
      fault(`CONTRIBUTING.md line ${b.line}: a text block in Add a command that does not follow an sh block`)
    } else {
      fault(`CONTRIBUTING.md line ${b.line}: a "${b.lang || 'untagged'}" block in Add a command; it holds ts, sh and text blocks only`)
    }
  }
  return steps
}

function trackedSets(listFile) {
  const files = new Set(read(listFile).split('\n').filter(Boolean))
  const dirs = new Set()
  for (const f of files) {
    const parts = f.split('/')
    for (let k = 1; k < parts.length; k++) dirs.add(parts.slice(0, k).join('/'))
  }
  return { files, dirs }
}

// ---- Item 4: paths and links exist; no emoji ----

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
const SKIP_ROOTS = ['dist', 'node_modules', 'coverage']
const FILE_NAME = /^[A-Za-z0-9._-]+\.(md|json|ts|js|mjs|cjs|yaml|yml|txt|sh)$/
const DOT_NAME = /^\.[A-Za-z0-9._-]+$/
const BARE_EXT = /^\.(md|json|ts|tsx|js|mjs|cjs|yaml|yml|txt|sh)$/

function item4(listFile, readme, contrib) {
  const { files, dirs } = trackedSets(listFile)
  const roots = new Set([...files, ...dirs].map((p) => p.split('/')[0]))
  const names = new Set([...files, ...dirs].map((p) => p.split('/').pop()))

  // Paths the Add a command steps create are allowed.
  const created = new Set()
  const docs = [['README.md', readme]]
  if (contrib && fs.existsSync(contrib)) {
    docs.push(['CONTRIBUTING.md', contrib])
    // Faults in the steps belong to item 5, so they are not counted here.
    const steps = addSteps(parse(read(contrib)), () => {})
    for (const s of steps) {
      if (s.kind === 'file' && !files.has(s.path)) {
        const parts = s.path.split('/')
        for (let k = 1; k <= parts.length; k++) created.add(parts.slice(0, k).join('/'))
        names.add(parts[parts.length - 1])
      }
    }
  } else {
    fault('CONTRIBUTING.md not found on the branch')
  }
  log(`paths the Add a command steps create: ${[...created].filter((p) => !dirs.has(p)).join(' ') || 'none'}`)

  // found(p): 'on the branch', 'made by Add a command', or '' when it is neither.
  const found = (p) => {
    const q = p.replace(/^\.\//, '').replace(/\/+$/, '')
    if (q === '' || files.has(q) || dirs.has(q)) return 'on the branch'
    return created.has(q) ? 'made by Add a command' : ''
  }

  for (const [label, file] of docs) {
    const doc = parse(read(file))
    doc.issues.forEach((i) => fault(`${label} ${i}`))
    let nLinks = 0
    let nPaths = 0
    for (const { target, line } of docLinks(doc)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || target.includes('<')) continue
      nLinks++
      let p = decodeURI(target.replace(/[#?].*$/, ''))
      p = p.startsWith('/') ? p.slice(1) : path.posix.normalize(p)
      if (p.startsWith('..')) fault(`${label} line ${line}: the link ${target} leaves the repo`)
      else if (!found(p)) fault(`${label} line ${line}: the link ${target} points to nothing on the branch`)
      else log(`${label} line ${line}: link ${target}: ${found(p)}`)
    }
    for (const p of doc.prose) {
      for (const s of spans(p.text)) {
        if (/\s|[<*]|:\/\//.test(s) || /^[-@#]/.test(s) || BARE_EXT.test(s)) continue
        const q = s.replace(/^\.\//, '')
        if (q.includes('/')) {
          const root = q.split('/')[0]
          if (!roots.has(root) || SKIP_ROOTS.includes(root)) continue
          nPaths++
          if (!found(q)) fault(`${label} line ${p.line}: the path \`${s}\` is not on the branch`)
          else log(`${label} line ${p.line}: path ${s}: ${found(q)}`)
        } else if (FILE_NAME.test(q) || DOT_NAME.test(q)) {
          nPaths++
          if (!names.has(q)) fault(`${label} line ${p.line}: no file or folder named \`${s}\` is on the branch`)
          else log(`${label} line ${p.line}: name ${s}: found`)
        }
      }
    }
    log(`${label}: ${nLinks} relative links, ${nPaths} paths in backticks checked`)

    const text = read(file)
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

// ---- Item 5: follow Add a command in a fresh clone ----

function item5(contrib, src, tmp, listFile) {
  const doc = parse(read(contrib))
  doc.issues.forEach((i) => fault(`CONTRIBUTING.md ${i}`))
  if (!hasSection(doc, 'Add a command', 'CONTRIBUTING.md')) return
  const { files } = trackedSets(listFile)
  const steps = addSteps(doc)

  const fileSteps = steps.filter((s) => s.kind === 'file')
  const created = fileSteps.filter((s) => !files.has(s.path)).map((s) => s.path)
  const changed = fileSteps.filter((s) => files.has(s.path)).map((s) => s.path)
  log(`steps: ${steps.length}. Files created: ${created.join(' ') || 'none'}. Files changed: ${changed.join(' ') || 'none'}.`)
  if (!created.some((p) => p.startsWith('src/'))) fault('the steps create no new file under src/')
  const tests = created.filter((p) => p.startsWith('test/') && p.endsWith('.test.ts'))
  if (tests.length === 0) fault('the steps create no new test file (test/**/*.test.ts)')

  let name = null
  for (const s of steps.filter((x) => x.kind === 'sh')) {
    for (const c of s.cmds) {
      const m = /^node dist\/cli\/main\.js ([a-z][a-z0-9-]*)(?:\s|$)/.exec(c)
      if (m && !EXISTING_COMMANDS.includes(m[1]) && name === null) name = m[1]
    }
  }
  if (name === null) fault('no sh step runs the new command as "node dist/cli/main.js <name>"')
  if (faults.length) return
  log(`the example command: ${name}`)

  const clone = path.join(tmp, 'contrib')
  fs.mkdirSync(tmp, { recursive: true })
  if (run('git', ['clone', '-q', src, clone], tmp).code !== 0) return fault('git clone failed')
  if (run('npm', ['ci'], clone).code !== 0) return fault('npm ci failed in the clone')

  log('-- the Add a command steps, in order:')
  for (const [k, s] of steps.entries()) {
    if (s.kind === 'file') {
      const target = path.join(clone, s.path)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, s.content)
      log(`wrote ${s.path} (${s.content.split('\n').length - 1} lines, from line ${s.line})`)
    } else {
      const seq = s.cmds.map((cmd) => ({ cmd, run: cmd, expected: s.expected }))
      const before = faults.length
      report(runSequence(seq, clone, path.join(tmp, `out5-${k}`)), `Add a command (line ${s.line})`)
      if (faults.length > before) return
    }
  }

  log('-- the checks:')
  for (const script of ['lint', 'typecheck', 'test', 'build']) {
    if (run('npm', ['run', script], clone).code !== 0) fault(`npm run ${script} failed after the steps`)
  }
  for (const t of tests) {
    if (run('node_modules/.bin/vitest', ['run', t], clone).code !== 0) fault(`vitest run ${t} did not pass (or found no test)`)
  }
  const cmd = run('node', ['dist/cli/main.js', name], clone)
  if (cmd.code !== 0) fault(`node dist/cli/main.js ${name} exited ${cmd.code}`)
  const help = run('node', ['dist/cli/main.js', '--help'], clone)
  const after = help.out.split('Commands:')[1] ?? ''
  if (help.code !== 0) fault(`--help exited ${help.code}`)
  else if (!new RegExp(`^\\s+${name}(\\s|$)`, 'm').test(after)) fault(`--help does not list ${name} under Commands`)
  else log(`--help lists ${name}`)
  const pr = run('node_modules/.bin/prettier', ['--check', ...created, ...changed], clone)
  log(`info, not a fault: prettier --check on the files the steps wrote exited ${pr.code}`)
}

// ---- main ----

const [cmd, ...args] = process.argv.slice(2)
const items = { item1, item2, item3, item4, item5 }
if (!items[cmd]) {
  console.error('usage: node check-docs.mjs item1|item2|item3|item4|item5 <args>')
  process.exit(2)
}
try {
  items[cmd](...args)
} catch (e) {
  fault(`the check crashed: ${e instanceof Error ? e.message : String(e)}`)
}
process.exit(faults.length ? 1 : 0)

// The list of repos set up with init: <home>/repos.yaml, where home is
// HYDRALOOP_HOME or ~/.hydraloop (D-015). listRepos reads it. addRepo and
// removeRepo change it through the yaml document API, so the owner's comments,
// order, quoting and blank lines stay. Every problem throws a ConfigError
// (CONFIG_INVALID) with one line per problem (D-013).

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isScalar, isSeq, parseDocument, YAMLSeq, type Document } from 'yaml'
import { z } from 'zod'
import type { Env } from '../env.js'
import { ConfigError, formatPath, issueLines, kindOf } from './issue-lines.js'
import { absolutePath, isoDate, repoName } from './kinds.js'
import { hydraloopHome } from './load-global.js'
import { errorCode, firstLine, messageOf, shownPath, unique, yamlLine } from './parse-yaml.js'
import { TRIGGERS, type Trigger } from './schema.js'

export const REPOS_FILE = 'repos.yaml'

export interface RepoEntry {
  repo: string
  path: string
  trigger: Trigger
  /** The UTC date the repo was added: YYYY-MM-DD. */
  added: string
}

/** What addRepo takes. added defaults to today's UTC date. */
export interface NewRepoEntry {
  repo: string
  path: string
  trigger: Trigger
  added?: string
}

export interface ReposOptions {
  /** The HydraLoop home folder. Wins over the env, unless it is blank. */
  home?: string
  /** Default: process.env. Read only for HYDRALOOP_HOME. */
  env?: Env
  /** The user's home, for ~/.hydraloop and for "~" in lines. Default: os.homedir(). */
  userHome?: string
  /** Today, for the default added date. Default: new Date(). */
  now?: () => Date
}

export interface RepoList {
  /** The entries in file order, each with exactly the four keys. */
  repos: RepoEntry[]
  /** YAML warnings, then unknown keys in file order. */
  warnings: string[]
  /** The absolute path of repos.yaml, whether or not it exists. */
  path: string
}

const ENTRY_KEYS = ['repo', 'path', 'trigger', 'added'] as const

const entrySchema = z.object({
  repo: repoName,
  path: absolutePath,
  trigger: z.enum(TRIGGERS),
  added: isoDate,
})

const reposSchema = z.array(entrySchema)

const removeSchema = z.object({ repo: repoName })

/** The absolute path of repos.yaml for these options. Reads nothing. */
export function reposFilePath(options: ReposOptions = {}): string {
  return place(options).file
}

/** Reads repos.yaml. No file gives an empty list. Throws ConfigError. */
export async function listRepos(options: ReposOptions = {}): Promise<RepoList> {
  const where = place(options)
  const read = await readRepos(where)
  return { repos: read.repos, warnings: read.warnings, path: where.file }
}

/** Appends one entry and writes the file. Refuses a repo already listed. Returns the entry written. */
export async function addRepo(entry: NewRepoEntry, options: ReposOptions = {}): Promise<RepoEntry> {
  const where = place(options)
  const now = options.now ?? (() => new Date())
  const input = {
    repo: entry.repo,
    path: entry.path,
    trigger: entry.trigger,
    added: entry.added === undefined ? today(now()) : entry.added,
  }
  const checked = entrySchema.safeParse(input)
  if (!checked.success) {
    throw new ConfigError(
      issueLines(checked.error.issues, input, `${where.label} (new entry)`, entrySchema),
    )
  }
  const added: RepoEntry = pick(checked.data)

  const read = await readRepos(where)
  const index = read.repos.findIndex((listed) => sameRepo(listed.repo, added.repo))
  if (index !== -1) {
    const listed = read.repos[index]?.repo ?? ''
    throw new ConfigError([
      `${where.label}: ${added.repo} is already listed at [${String(index)}] as ${listed}; remove it first`,
    ])
  }

  const doc = read.doc ?? parseDocument('', { logLevel: 'error', schema: 'core' })
  let list = doc.contents
  if (!isSeq(list)) {
    // No list yet: an empty file, a file of only comments, or a ~ or null root.
    // The comments on a null root move to the top, so none is lost.
    if (isScalar(list)) {
      doc.commentBefore = joinComments(doc.commentBefore, list.commentBefore, list.comment)
    }
    list = new YAMLSeq(doc.schema)
    doc.contents = list
  } else if (list.flow === true && list.items.length === 0) {
    list.flow = false
  }
  list.items.push(doc.createNode({ ...added }))

  await writeRepos(where, doc, read.eol)
  return added
}

/** Removes the entry for repo. True when one was removed; false, and no write, when none was listed. */
export async function removeRepo(repo: string, options: ReposOptions = {}): Promise<boolean> {
  const where = place(options)
  const checked = removeSchema.safeParse({ repo })
  if (!checked.success) {
    throw new ConfigError(
      issueLines(checked.error.issues, { repo }, `${where.label} (remove)`, removeSchema),
    )
  }

  const read = await readRepos(where)
  const index = read.repos.findIndex((listed) => sameRepo(listed.repo, checked.data.repo))
  const doc = read.doc
  const list = doc?.contents
  if (index === -1 || doc === null || !isSeq(list)) {
    return false
  }

  const [removed] = list.items.splice(index, 1)
  // Every comment line at the item level stays. Comments on a key or value
  // inside the item go with it. yaml puts the block above an item in its
  // commentBefore, and folds the lines after it, up to the next item, into
  // its comment.
  const carried = isNode(removed) ? joinComments(removed.commentBefore, removed.comment) : null
  if (carried !== null) {
    const next = list.items[index]
    if (isNode(next)) {
      next.commentBefore = joinComments(carried, next.commentBefore)
    } else if (list.items.length > 0) {
      doc.comment = joinComments(carried, doc.comment)
    } else {
      doc.commentBefore = joinComments(doc.commentBefore, carried)
    }
  }

  await writeRepos(where, doc, read.eol)
  return true
}

interface Place {
  file: string
  /** The file as lines show it: the user's home as "~". */
  label: string
  home: string
}

interface ReadRepos {
  /** The parsed file, or null when there is no file. */
  doc: Document | null
  /** The file's line break: CRLF when its first line break is CRLF, else LF. */
  eol: '\n' | '\r\n'
  repos: RepoEntry[]
  warnings: string[]
}

function place(options: ReposOptions): Place {
  const userHome = path.resolve(options.userHome ?? os.homedir())
  // A blank home falls back, like a blank HYDRALOOP_HOME.
  const home =
    options.home !== undefined && options.home.trim() !== ''
      ? path.resolve(options.home.trim())
      : hydraloopHome(options.env ?? process.env, userHome)
  const file = path.join(home, REPOS_FILE)
  return { file, label: shownPath(file, userHome), home }
}

async function readRepos(where: Place): Promise<ReadRepos> {
  let text: string
  try {
    text = await readFile(where.file, 'utf8')
  } catch (err) {
    const code = errorCode(err)
    if (code === 'ENOENT') {
      return { doc: null, eol: '\n', repos: [], warnings: [] }
    }
    throw new ConfigError([`${where.label}: cannot read it (${code ?? 'unknown error'})`], {
      cause: err,
    })
  }

  const { label } = where
  const eol = /^[^\n]*\r\n/.test(text) ? '\r\n' : '\n'
  // The core schema reads 2026-12-11 as text, even under a %YAML 1.1 line.
  const doc = parseDocument(text, { logLevel: 'error', schema: 'core' })
  if (doc.errors.length > 0) {
    throw new ConfigError(unique(doc.errors.map((err) => yamlLine(label, err))))
  }

  let data: unknown
  try {
    data = doc.toJS({ logLevel: 'error' })
  } catch (err) {
    throw new ConfigError([`${label}: ${firstLine(messageOf(err))}`], { cause: err })
  }

  const yamlWarnings = doc.warnings.map((warning) => yamlLine(label, warning))
  if (data === null || data === undefined) {
    return { doc, eol, repos: [], warnings: unique(yamlWarnings) }
  }
  if (!Array.isArray(data)) {
    throw new ConfigError([`${label}: must be a list of repos, not ${kindOf(data)}`])
  }

  const result = reposSchema.safeParse(data)
  if (!result.success) {
    throw new ConfigError(issueLines(result.error.issues, data, label, reposSchema))
  }
  const repos = result.data.map(pick)

  // Checked only when every item passes, so it never adds to schema lines.
  const same: string[] = []
  repos.forEach((entry, j) => {
    const i = repos.findIndex((other) => sameRepo(other.repo, entry.repo))
    if (i < j) {
      same.push(`${label}: [${String(j)}].repo is the same repo as [${String(i)}].repo`)
    }
  })
  if (same.length > 0) {
    throw new ConfigError(same)
  }

  const known = new Set<string>(ENTRY_KEYS)
  const unknown: string[] = []
  data.forEach((item: unknown, i) => {
    for (const key of Object.keys(item as Record<string, unknown>)) {
      if (!known.has(key)) {
        unknown.push(`${label}: unknown key ${formatPath([i, key])}; it is kept but not used`)
      }
    }
  })
  return { doc, eol, repos, warnings: unique([...yamlWarnings, ...unknown]) }
}

/**
 * Writes in place, so a symlink stays a symlink and the mode stays. A CRLF
 * file stays CRLF.
 */
async function writeRepos(where: Place, doc: Document, eol: '\n' | '\r\n'): Promise<void> {
  let text: string
  try {
    // lineWidth 0: a long path or comment is never folded.
    text = doc.toString({ lineWidth: 0 })
  } catch (err) {
    // For example an alias whose anchor was in the removed entry.
    throw new ConfigError([`${where.label}: ${firstLine(messageOf(err))}`], { cause: err })
  }
  if (eol === '\r\n') {
    text = text.replace(/\n/g, '\r\n')
  }
  try {
    await mkdir(where.home, { recursive: true })
    await writeFile(where.file, text, 'utf8')
  } catch (err) {
    throw new ConfigError(
      [`${where.label}: cannot write it (${errorCode(err) ?? 'unknown error'})`],
      { cause: err },
    )
  }
}

/** Exactly the four keys, in file order. */
function pick(entry: RepoEntry): RepoEntry {
  return { repo: entry.repo, path: entry.path, trigger: entry.trigger, added: entry.added }
}

/** GitHub names ignore case. Only A-Z fold, so no other letter can match (U+212A is not k). */
function sameRepo(a: string, b: string): boolean {
  return foldAscii(a) === foldAscii(b)
}

function foldAscii(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32))
}

/** Today's UTC date: YYYY-MM-DD. */
function today(date: Date): string {
  // A bad date gives '', which the added rule rejects.
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

function joinComments(...parts: (string | null | undefined)[]): string | null {
  const kept = parts.filter((part): part is string => typeof part === 'string' && part !== '')
  return kept.length > 0 ? kept.join('\n') : null
}

interface CommentNode {
  commentBefore?: string | null
  comment?: string | null
}

function isNode(value: unknown): value is CommentNode {
  return value !== null && typeof value === 'object'
}

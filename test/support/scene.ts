// The scene builder for tests (HL-317). A test sets up a repo in a few lines and gets a FakeGitHub
// with that state and a map of names to numbers:
//
//   const { gh, numbers } = scene()
//     .task('HR-031', 'Add links', { priority: 'P1' })
//     .pr('HR-031 - Add links', 'hr/031-add-links')
//     .claim('hr/031-add-links', { run: '20261211-1000-a3f9' })
//     .build()
//
// Each call seeds the fake at once through its seed calls, so the built fake's writes log is
// empty. A later call names an earlier item by its name or by its number.

import { parseTaskId, taskTitle } from '../../src/core/ids.js'
import { writeMarker } from '../../src/core/markers/index.js'
import { FakeGitHub } from './fake-github.js'
import type { FakeGitHubOptions, SeedIssue, SeedMilestone, SeedPullRequest } from './fake-github.js'

/** A name given earlier in the scene, or a number passed to the fake as it is. */
export type Ref = string | number

export interface SceneIssue extends Omit<SeedIssue, 'title' | 'milestone'> {
  /** Default: the task ID at the start of the title, else the title. */
  readonly name?: string
  readonly milestone?: Ref | null
  /** Each one is linked as a blocker, in list order. */
  readonly blockedBy?: readonly Ref[]
}

export interface SceneTask extends SceneIssue {
  readonly priority?: 'P0' | 'P1' | 'P2' | 'P3'
  /** Each one goes on the **Needs:** line and is linked as a blocker, before blockedBy. */
  readonly needs?: readonly Ref[]
}

export interface ScenePullRequest extends Omit<SeedPullRequest, 'title' | 'head'> {
  /** Default: the head branch. */
  readonly name?: string
}

export interface SceneComment {
  readonly author?: string
  /** An ISO UTC time. Default: the fake's clock. */
  readonly created_at?: string
  /** A comment gets a name only when one is given. */
  readonly name?: string
}

export interface SceneClaim {
  readonly run: string
  /** An ISO UTC time. Default: the fake's clock. */
  readonly at?: string
  readonly author?: string
  readonly name?: string
}

export interface SceneParked extends ScenePullRequest {
  readonly run: string
  /** The login asked to approve. */
  readonly approver: string
  /** An ISO UTC time. Default: the fake's clock. */
  readonly at?: string
}

export interface SceneMilestone extends Omit<SeedMilestone, 'title'> {
  /** Default: the title. */
  readonly name?: string
}

export interface SceneResult {
  readonly gh: FakeGitHub
  /** Name to number: an issue, PR or milestone number, or a comment id. Frozen, no prototype. */
  readonly numbers: Readonly<Record<string, number>>
}

/** The prefix at the start of a title such as "HR-031 - Add links" or "[HR-031] Add links". */
const HEAD_PREFIX = /^\[?([A-Z]{2,5})-/

/** The clock as ISO UTC with no milliseconds. */
function isoAt(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** The default name of an issue: the task ID at the start of the title, else the title. */
function issueName(title: string): string {
  const prefix = HEAD_PREFIX.exec(title.trimStart())?.[1]
  return (prefix === undefined ? null : parseTaskId(title, prefix)) ?? title
}

export class Scene {
  private readonly gh: FakeGitHub
  private readonly names = new Map<string, number>()
  private built = false

  constructor(options?: FakeGitHubOptions) {
    this.gh = new FakeGitHub(options)
  }

  /** An issue. Default name: the task ID at the start of the title, else the title. */
  issue(title: string, options: SceneIssue = {}): this {
    this.open()
    return this.addIssue(title, options, issueName(title), options.body, [])
  }

  /** A task issue: title "<id> - <title>", labels task, the priority, then labels. Name: id. */
  task(id: string, title: string, options: SceneTask = {}): this {
    this.open()
    const needs = (options.needs ?? []).map((ref) => this.ref(ref))
    let body = options.body
    if (needs.length > 0) {
      const line = `**Needs:** ${needs.map((n) => `#${n}`).join(', ')}`
      body = body === undefined ? line : `${line}\n\n${body}`
    }
    const labels = ['task', ...(options.priority === undefined ? [] : [options.priority])]
    return this.addIssue(
      taskTitle(id, title),
      { ...options, labels: [...labels, ...(options.labels ?? [])] },
      id,
      body,
      needs,
    )
  }

  /** A pull request. Default name: the head branch. */
  pr(title: string, head: string, options: ScenePullRequest = {}): this {
    this.open()
    this.seedPr(title, head, options)
    return this
  }

  /** A comment on target. It gets a name only when one is given; the map holds its id. */
  comment(target: Ref, body: string, options: SceneComment = {}): this {
    this.open()
    const n = this.ref(target)
    const name = this.free(options.name)
    const comment = this.gh.seedComment(n, {
      body,
      ...(options.author === undefined ? {} : { author: options.author }),
      ...(options.created_at === undefined ? {} : { created_at: options.created_at }),
    })
    if (name !== undefined) this.names.set(name, comment.id)
    return this
  }

  /** A claim comment on target, with a claim marker at the time at. */
  claim(target: Ref, options: SceneClaim): this {
    this.open()
    const at = options.at ?? isoAt(this.gh.now())
    const marker = writeMarker('claim', { run: options.run, at })
    return this.comment(target, `Claimed by a HydraLoop task runner run at ${at}. ${marker}`, {
      created_at: at,
      ...(options.author === undefined ? {} : { author: options.author }),
      ...(options.name === undefined ? {} : { name: options.name }),
    })
  }

  /** A PR parked for its approver: the PR, then a comment with a parked marker. Name: head. */
  parked(title: string, head: string, options: SceneParked): this {
    this.open()
    const at = options.at ?? isoAt(this.gh.now())
    const marker = writeMarker('parked', { run: options.run, at, approver: options.approver })
    const n = this.seedPr(title, head, options)
    this.gh.seedComment(n, {
      body: `Ask ${options.approver}: approve this design? ${marker}`,
      created_at: at,
      ...(options.author === undefined ? {} : { author: options.author }),
    })
    return this
  }

  /** A milestone. Default name: the title. */
  milestone(title: string, options: SceneMilestone = {}): this {
    this.open()
    const name = this.free(options.name ?? title) as string
    const m = this.gh.seedMilestone({
      title,
      ...(options.state === undefined ? {} : { state: options.state }),
      ...(options.due_on === undefined ? {} : { due_on: options.due_on }),
    })
    this.names.set(name, m.number)
    return this
  }

  /** Links blocker as a blocker of target. */
  blockedBy(target: Ref, blocker: Ref): this {
    this.open()
    this.gh.seedBlockedBy(this.ref(target), this.ref(blocker))
    return this
  }

  /** Moves the fake's clock forward by ms. */
  advance(ms: number): this {
    this.open()
    this.gh.advance(ms)
    return this
  }

  /** The fake and the name map. The builder takes no call after this. */
  build(): SceneResult {
    this.open()
    this.built = true
    const numbers = Object.freeze(
      Object.assign(Object.create(null) as Record<string, number>, Object.fromEntries(this.names)),
    )
    return Object.freeze({ gh: this.gh, numbers })
  }

  private open(): void {
    if (this.built) throw new Error('scene: already built')
  }

  /** The number of a ref: a name in the map, or a number as it is. */
  private ref(ref: Ref): number {
    if (typeof ref === 'number') return ref
    const n = this.names.get(ref)
    if (n === undefined) throw new Error(`scene: no name "${ref}"`)
    return n
  }

  /** The name when it is free (or undefined); a taken name throws. */
  private free(name: string | undefined): string | undefined {
    if (name !== undefined && this.names.has(name)) {
      throw new Error(`scene: the name "${name}" is taken`)
    }
    return name
  }

  private addIssue(
    title: string,
    options: SceneIssue,
    defaultName: string,
    body: string | undefined,
    needs: readonly number[],
  ): this {
    const name = this.free(options.name ?? defaultName) as string
    const milestone =
      options.milestone === undefined || options.milestone === null
        ? options.milestone
        : this.ref(options.milestone)
    const blockers = [...needs, ...(options.blockedBy ?? []).map((ref) => this.ref(ref))]
    const issue = this.gh.seedIssue({
      title,
      ...(body === undefined ? {} : { body }),
      ...(options.state === undefined ? {} : { state: options.state }),
      ...(options.author === undefined ? {} : { author: options.author }),
      ...(options.labels === undefined ? {} : { labels: options.labels }),
      ...(milestone === undefined ? {} : { milestone }),
    })
    for (const blocker of blockers) this.gh.seedBlockedBy(issue.number, blocker)
    this.names.set(name, issue.number)
    return this
  }

  private seedPr(title: string, head: string, options: ScenePullRequest): number {
    const name = this.free(options.name ?? head) as string
    const pr = this.gh.seedPullRequest({
      title,
      head,
      ...(options.base === undefined ? {} : { base: options.base }),
      ...(options.body === undefined ? {} : { body: options.body }),
      ...(options.draft === undefined ? {} : { draft: options.draft }),
      ...(options.state === undefined ? {} : { state: options.state }),
      ...(options.merged === undefined ? {} : { merged: options.merged }),
      ...(options.author === undefined ? {} : { author: options.author }),
      ...(options.labels === undefined ? {} : { labels: options.labels }),
      ...(options.head_sha === undefined ? {} : { head_sha: options.head_sha }),
      ...(options.mergeable === undefined ? {} : { mergeable: options.mergeable }),
      ...(options.mergeable_state === undefined
        ? {}
        : { mergeable_state: options.mergeable_state }),
    })
    this.names.set(name, pr.number)
    return pr.number
  }
}

/** A new scene on a new FakeGitHub made with options. */
export function scene(options?: FakeGitHubOptions): Scene {
  return new Scene(options)
}

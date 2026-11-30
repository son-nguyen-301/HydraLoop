// The marker kinds: the HTML comments the core writes in PR and issue comments
// to keep its state on GitHub, such as <!-- hydraloop:claim run=... -->. This
// file holds every kind, the fields each one carries, and the steps that write
// and read it. Writing and parsing the text is HL-210's.
//
// Pure: no I/O.

/**
 * Every marker kind, in the order of LOOP.md section 0. Frozen.
 * The order keeps lists and tests stable. It does not say when a kind is written.
 */
export const MARKER_KINDS = Object.freeze([
  'claim',
  'investigated',
  'design-approved',
  'spec-approved',
  'plan-approved',
  'tests-approved',
  'built',
  'proved',
  'review',
  'fixed',
  'needs-ask',
  'parked',
  'landed',
  'verify-failed',
] as const)

export type MarkerKind = (typeof MARKER_KINDS)[number]

/** True when value is one of MARKER_KINDS. Any other value, of any type, gives false. */
export function isMarkerKind(value: unknown): value is MarkerKind {
  return typeof value === 'string' && (MARKER_KINDS as readonly string[]).includes(value)
}

/**
 * The type of a field value, in words. How each is written and checked is HL-210's.
 * - run: a run ID, such as 20261130-0412-a3f9
 * - time: a UTC time in ISO 8601, such as 2026-11-30T04:12:00Z
 * - count: a whole number, 1 or more
 * - choice: one of the field's values
 * - login: a GitHub login
 * - decisions: a list of one or more decision numbers, such as D-017
 */
export type MarkerFieldType = 'run' | 'time' | 'count' | 'choice' | 'login' | 'decisions'

export interface MarkerField {
  /** The key in the marker text: run=..., round=... */
  readonly name: string
  readonly type: MarkerFieldType
  /** The write rule: true when the core writes it on every marker of the kind. */
  readonly required: boolean
  /**
   * The read rule: true when a marker read from GitHub must carry it, or it is not a marker.
   * True only for run. Every other field may be missing on read: the hand-run loop and the
   * old runner: markers write only run=.
   */
  readonly requiredOnRead: boolean
  /** For a choice field only, and there with one or more values: the values it may take. */
  readonly values?: readonly string[]
  /** What it holds, in plain words. */
  readonly what: string
}

/** One frozen field. The values list, when given, is frozen too. */
function field(
  name: string,
  type: MarkerFieldType,
  required: boolean,
  what: string,
  values?: readonly string[],
): MarkerField {
  const base = { name, type, required, requiredOnRead: name === 'run', what }
  return Object.freeze(
    values === undefined ? base : { ...base, values: Object.freeze([...values]) },
  )
}

/** The values of the review stage field: the shape stages that have an approved kind. */
const STAGE_VALUES = ['design', 'spec', 'plan', 'tests'] as const
/** The values of the needs-ask who field. */
const WHO_VALUES = ['owner', 'approver'] as const
/** The values of the needs-ask for field. */
const FOR_VALUES = ['question', 'merge'] as const

/** The fields every kind carries, first, in this order: run, then at. Both required on write. Deep frozen. */
export const COMMON_MARKER_FIELDS: readonly MarkerField[] = Object.freeze([
  field('run', 'run', true, 'the run that wrote the marker'),
  field(
    'at',
    'time',
    true,
    'when the run wrote the marker; on read, the comment time fills a gap (HL-212)',
  ),
])

export interface MarkerKindInfo {
  readonly kind: MarkerKind
  /** The step that writes it: the LOOP.md phase and the core command that will do it. */
  readonly writer: string
  /** The steps that read it, each the same way. At least one. */
  readonly readers: readonly string[]
  /** Its own fields, after COMMON_MARKER_FIELDS. Empty for a kind with none. */
  readonly fields: readonly MarkerField[]
}

const NO_FIELDS: readonly MarkerField[] = Object.freeze([])

const RESUME_STAGE = 'resume, last approved stage (hydraloop queue)'

/** One frozen row. */
function row(
  kind: MarkerKind,
  writer: string,
  readers: readonly string[],
  fields: readonly MarkerField[] = NO_FIELDS,
): MarkerKindInfo {
  return Object.freeze({ kind, writer, readers: Object.freeze([...readers]), fields })
}

/**
 * One row per kind, keyed by kind, in MARKER_KINDS order. Deep frozen. It has no prototype,
 * so a key such as "__proto__" or "toString" gives undefined, never an inherited value.
 * Use Object.hasOwn(MARKER_TABLE, key), not MARKER_TABLE.hasOwnProperty, which it does not have.
 */
export const MARKER_TABLE: Readonly<Record<MarkerKind, MarkerKindInfo>> = Object.freeze(
  Object.assign(Object.create(null) as Record<MarkerKind, MarkerKindInfo>, {
    /**
     * Written by lock: hydraloop run, when it takes a task and to keep it fresh.
     * Read by the lock check (hydraloop run) and the ready check (hydraloop queue).
     */
    claim: row('claim', 'lock: hydraloop run, when it takes a task and to keep it fresh', [
      'lock check (hydraloop run)',
      'ready check (hydraloop queue)',
    ]),
    /**
     * Written by investigate: hydraloop pr open.
     * Read by resume, which finds the last approved stage (hydraloop queue).
     */
    investigated: row('investigated', 'investigate: hydraloop pr open', [RESUME_STAGE]),
    /**
     * Written by shape: hydraloop shape, when the design is approved.
     * Read by resume, which finds the last approved stage (hydraloop queue).
     */
    'design-approved': row(
      'design-approved',
      'shape: hydraloop shape, when the design is approved',
      [RESUME_STAGE],
    ),
    /**
     * Written by shape: hydraloop shape, when the spec is approved.
     * Read by resume, which finds the last approved stage (hydraloop queue).
     */
    'spec-approved': row('spec-approved', 'shape: hydraloop shape, when the spec is approved', [
      RESUME_STAGE,
    ]),
    /**
     * Written by shape: hydraloop shape, when the plan is approved.
     * Read by resume, which finds the last approved stage (hydraloop queue).
     */
    'plan-approved': row('plan-approved', 'shape: hydraloop shape, when the plan is approved', [
      RESUME_STAGE,
    ]),
    /**
     * Written by shape: hydraloop shape, when the test spec is approved.
     * Read by resume, which finds the last approved stage (hydraloop queue).
     */
    'tests-approved': row(
      'tests-approved',
      'shape: hydraloop shape, when the test spec is approved',
      [RESUME_STAGE],
    ),
    /**
     * Written by build: the agent, when the build is done.
     * Read by resume, which goes on from Prove (hydraloop queue).
     */
    built: row('built', 'build: the agent, when the build is done', [
      'resume, goes on from Prove (hydraloop queue)',
    ]),
    /**
     * Written by prove: hydraloop prove.
     * Read by resume, which goes on to Review (hydraloop queue).
     */
    proved: row('proved', 'prove: hydraloop prove', [
      'resume, goes on to Review (hydraloop queue)',
    ]),
    /**
     * Written by review: hydraloop review, once per code review round; and by shape:
     * hydraloop shape review, once per stage round, with stage.
     * Read by the round count (hydraloop review), the round count per stage
     * (hydraloop shape review), and resume, with the verdict from the comment text (hydraloop queue).
     */
    review: row(
      'review',
      'review: hydraloop review, once per code review round; shape: hydraloop shape review, once per stage round, with stage',
      [
        'round count (hydraloop review)',
        'round count per stage (hydraloop shape review)',
        'resume, with the verdict from the comment text (hydraloop queue)',
      ],
      Object.freeze([
        field('round', 'count', true, 'the review round, 1 or more, counted within one stage'),
        field(
          'stage',
          'choice',
          false,
          'the shape stage under review; left out for a code review',
          STAGE_VALUES,
        ),
      ]),
    ),
    /**
     * Written by review: hydraloop review, after a fix.
     * Read by the round count (hydraloop review) and resume, which goes on from Prove (hydraloop queue).
     */
    fixed: row(
      'fixed',
      'review: hydraloop review, after a fix',
      ['round count (hydraloop review)', 'resume, goes on from Prove (hydraloop queue)'],
      Object.freeze([field('round', 'count', true, 'the round whose findings were fixed')]),
    ),
    /**
     * Written by ask: hydraloop ask; and by land, for owner paths, with for=merge (hydraloop land).
     * Read by pick, which waits for an answer (hydraloop queue), hydraloop status, and the sweep.
     */
    'needs-ask': row(
      'needs-ask',
      'ask: hydraloop ask; land, for owner paths, with for=merge (hydraloop land)',
      ['pick, waits for an answer (hydraloop queue)', 'hydraloop status', 'the sweep'],
      Object.freeze([
        field(
          'who',
          'choice',
          true,
          'who was asked; an answer from any approver counts',
          WHO_VALUES,
        ),
        field(
          'for',
          'choice',
          false,
          'merge when land asks the owner to merge (owner paths); left out for a question',
          FOR_VALUES,
        ),
      ]),
    ),
    /**
     * Written by design: hydraloop park.
     * Read by pick, where an answered park goes first (hydraloop queue), and hydraloop status.
     */
    parked: row(
      'parked',
      'design: hydraloop park',
      ['pick, an answered park goes first (hydraloop queue)', 'hydraloop status'],
      Object.freeze([
        field(
          'approver',
          'login',
          true,
          'the approver who was asked; with more than one, the first in approvers',
        ),
      ]),
    ),
    /**
     * Written by land: hydraloop land.
     * Read by the daily limit (hydraloop chain), hydraloop status, and the sweep.
     */
    landed: row(
      'landed',
      'land: hydraloop land',
      ['daily limit (hydraloop chain)', 'hydraloop status', 'the sweep'],
      Object.freeze([
        field('pr', 'count', true, 'the merged PR number'),
        field(
          'decisions',
          'decisions',
          false,
          'the D-numbers this land added; left out when it added none',
        ),
      ]),
    ),
    /**
     * Written by verify: hydraloop verify.
     * Read by the chain stop (hydraloop chain) and the sweep.
     */
    'verify-failed': row('verify-failed', 'verify: hydraloop verify', [
      'chain stop (hydraloop chain)',
      'the sweep',
    ]),
  }),
)

/** All fields of each kind, made once at load, so markerFields gives the same frozen list on each call. */
const ALL_FIELDS = new Map<MarkerKind, readonly MarkerField[]>(
  MARKER_KINDS.map((kind) => [
    kind,
    Object.freeze([...COMMON_MARKER_FIELDS, ...MARKER_TABLE[kind].fields]),
  ]),
)

/**
 * All fields of a kind: COMMON_MARKER_FIELDS, then its own fields. Frozen, the same list on each call.
 * A value that is not a kind throws a TypeError with a fixed message, which never echoes the value.
 */
export function markerFields(kind: MarkerKind): readonly MarkerField[] {
  const fields = ALL_FIELDS.get(kind)
  if (fields === undefined) {
    throw new TypeError('not a marker kind')
  }
  return fields
}

/** The own field values of each kind, as the core writes them. */
export interface MarkerFieldValues {
  /** No own fields. */
  claim: Record<never, never>
  /** No own fields. */
  investigated: Record<never, never>
  /** No own fields. */
  'design-approved': Record<never, never>
  /** No own fields. */
  'spec-approved': Record<never, never>
  /** No own fields. */
  'plan-approved': Record<never, never>
  /** No own fields. */
  'tests-approved': Record<never, never>
  /** No own fields. */
  built: Record<never, never>
  /** No own fields. */
  proved: Record<never, never>
  /** The round, within one stage, and the shape stage; no stage for a code review. */
  review: { round: number; stage?: (typeof STAGE_VALUES)[number] }
  /** The round whose findings were fixed. */
  fixed: { round: number }
  /** Who was asked, and merge when land asks the owner to merge. */
  'needs-ask': { who: (typeof WHO_VALUES)[number]; for?: (typeof FOR_VALUES)[number] }
  /** The approver who was asked. */
  parked: { approver: string }
  /** The merged PR and the D-numbers the land added. */
  landed: { pr: number; decisions?: readonly string[] }
  /** No own fields. */
  'verify-failed': Record<never, never>
}

/** One marker as the core writes it: its kind, run and at, and its own fields. With no argument, the union of all kinds. */
export type Marker<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? { readonly kind: K; readonly run: string; readonly at: string } & Readonly<MarkerFieldValues[K]>
  : never

/** One marker as read from GitHub: only kind and run are sure; legacy marks an old hk-loop: or runner: marker (HL-211). */
export type ParsedMarker<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? {
      readonly kind: K
      readonly run: string
      readonly at?: string
      readonly legacy?: true
    } & Partial<Readonly<MarkerFieldValues[K]>>
  : never

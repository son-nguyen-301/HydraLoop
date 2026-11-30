// Marker queries: the latest marker of a kind in a list of comments, and the last approved
// stage. Only comments by trusted authors count, so a stranger cannot fake a claim or a stage.
// The newest comment by created_at wins, in milliseconds; a tie goes to the later comment in
// the list, and in one comment the last marker in text order wins. A marker with no at gets the
// comment's created_at.
//
// Pure: no I/O, no clock.

import { isMarkerKind, type MarkerKind, type ParsedMarker } from './kinds.js'
import { isMarkerTime, parseMarkers } from './index.js'

/** One comment as the queries read it: who wrote it, when (server time), and its text. Other keys are kept and not read. */
export interface MarkerComment {
  readonly author: string
  readonly created_at: string
  readonly body: string
}

export interface MarkerQueryOptions {
  /** GitHub logins whose markers count, usually the bot and the owner. Compared without case. */
  readonly trustedAuthors: readonly string[]
}

/**
 * A marker and the comment it came from. Frozen; comment is the object given, not a copy, so
 * trust marker.at and atFromComment, not a second read of the comment.
 */
export interface FoundMarker<
  K extends MarkerKind = MarkerKind,
  C extends MarkerComment = MarkerComment,
> {
  /** Always has at: its own, or the comment's created_at. */
  readonly marker: ParsedMarker<K> & { readonly at: string }
  readonly comment: C
  /** True when marker.at was filled from the comment's created_at (the marker had none). */
  readonly atFromComment: boolean
}

/** The resume kinds: investigated, then the four shape approvals, in stage order. Frozen. */
export const APPROVED_STAGES = Object.freeze([
  'investigated',
  'design-approved',
  'spec-approved',
  'plan-approved',
  'tests-approved',
] as const)

export type ApprovedStage = (typeof APPROVED_STAGES)[number]

/** One comment that passed the checks, its fields read once. */
interface GoodComment {
  readonly body: string
  readonly createdAt: string
  readonly time: number
}

/** The best marker so far, with its comment. */
interface Best {
  readonly marker: ParsedMarker
  readonly comment: unknown
  readonly createdAt: string
  readonly time: number
}

/** A login in lower case. Only A-Z fold: GitHub logins are ASCII, and toLowerCase would fold U+212A to k. */
function foldLogin(login: string): string {
  return login.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32))
}

/** The trusted logins, lower case. Bad options or no valid entry give an empty set. */
function trustedSet(options: unknown): ReadonlySet<string> {
  const trusted = new Set<string>()
  try {
    if (typeof options !== 'object' || options === null) {
      return trusted
    }
    const list: unknown = (options as { trustedAuthors?: unknown }).trustedAuthors
    if (!Array.isArray(list)) {
      return trusted
    }
    // An index loop, so an own Symbol.iterator on the list cannot add logins.
    const items = list as unknown[]
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (typeof item === 'string' && item.trim() !== '') {
        trusted.add(foldLogin(item))
      }
    }
  } catch {
    trusted.clear()
  }
  return trusted
}

/** A comment by a trusted author with a good time and body, or null. Never throws. */
function readComment(value: unknown, trusted: ReadonlySet<string>): GoodComment | null {
  try {
    if (typeof value !== 'object' || value === null) {
      return null
    }
    const comment = value as { author?: unknown; created_at?: unknown; body?: unknown }
    const author = comment.author
    if (typeof author !== 'string' || author.trim() === '' || !trusted.has(foldLogin(author))) {
      return null
    }
    const createdAt = comment.created_at
    if (typeof createdAt !== 'string' || !isMarkerTime(createdAt)) {
      return null
    }
    const body = comment.body
    if (typeof body !== 'string') {
      return null
    }
    return { body, createdAt, time: Date.parse(createdAt) }
  } catch {
    return null
  }
}

/** The newest marker whose kind is in kinds, from trusted comments, or null. */
function scan(
  comments: readonly unknown[],
  kinds: ReadonlySet<MarkerKind>,
  trusted: ReadonlySet<string>,
): Best | null {
  let best: Best | null = null
  // An index loop, so an own Symbol.iterator on the list cannot change what is read.
  for (let i = 0; i < comments.length; i += 1) {
    const comment = comments[i]
    const good = readComment(comment, trusted)
    if (good === null) {
      continue
    }
    for (const marker of parseMarkers(good.body)) {
      if (!kinds.has(marker.kind)) {
        continue
      }
      // >= so a later comment, and a later marker in one comment, win a tie.
      if (best === null || good.time >= best.time) {
        best = { marker, comment, createdAt: good.createdAt, time: good.time }
      }
    }
  }
  return best
}

/** The frozen result, with at filled from the comment when the marker has none. */
function found(best: Best): FoundMarker {
  const { marker, comment, createdAt } = best
  if (marker.at !== undefined) {
    return Object.freeze({
      marker: marker as FoundMarker['marker'],
      comment: comment as MarkerComment,
      atFromComment: false,
    })
  }
  const { kind, run, ...rest } = marker as Record<string, unknown>
  const filled = Object.freeze({ kind, run, at: createdAt, ...rest })
  return Object.freeze({
    marker: filled as unknown as FoundMarker['marker'],
    comment: comment as MarkerComment,
    atFromComment: true,
  })
}

/**
 * The latest marker of a kind, and the comment it came from, or null when there is none.
 * Only comments whose author is in trustedAuthors count (compared without case; no valid entry
 * trusts nobody). The newest comment by created_at wins, compared in milliseconds; a tie goes to
 * the later comment in the list; in one comment, the last marker in text order. A marker with no
 * at gets the comment's created_at and atFromComment: true. Old hk-loop: and runner: markers
 * count, with legacy: true. Never throws: bad input gives null, and a bad comment is skipped.
 * Null also means no trusted author or a list that could not be read, so a lock that treats
 * null as "no claim" checks trustedAuthors first.
 */
export function latestMarker<K extends MarkerKind, C extends MarkerComment>(
  comments: readonly C[],
  kind: K,
  options: MarkerQueryOptions,
): FoundMarker<K, C> | null {
  try {
    if (!Array.isArray(comments) || !isMarkerKind(kind)) {
      return null
    }
    const trusted = trustedSet(options)
    if (trusted.size === 0) {
      return null
    }
    const best = scan(comments, new Set<MarkerKind>([kind]), trusted)
    return best === null ? null : (found(best) as unknown as FoundMarker<K, C>)
  } catch {
    return null
  }
}

/**
 * The kind of the newest marker in APPROVED_STAGES, by the same trust and order rules as
 * latestMarker, or none. The newest, not the furthest: a run resumes from the newest approval.
 * Never throws: bad input gives none. None also means no trusted author or a list that could
 * not be read.
 */
export function lastApprovedStage(
  comments: readonly MarkerComment[],
  options: MarkerQueryOptions,
): ApprovedStage | 'none' {
  try {
    if (!Array.isArray(comments)) {
      return 'none'
    }
    const trusted = trustedSet(options)
    if (trusted.size === 0) {
      return 'none'
    }
    const best = scan(comments, new Set<MarkerKind>(APPROVED_STAGES), trusted)
    return best === null ? 'none' : (best.marker.kind as ApprovedStage)
  } catch {
    return 'none'
  }
}

// The old runner markers: <!-- hk-loop:<kind> --> as the Hydrakit runner writes them, and
// <!-- runner:<kind> --> as the plan names them. parseMarkers reads them, maps each old kind to
// a marker kind and marks them legacy: true, so open PRs from the old runner still count. The
// core never writes them. The table holds only kinds seen in real runner text: Son's paste of
// son-nguyen-301/hydrakit PRs #192 and #196 in PR #424.
//
// Pure: no I/O.

import type { MarkerKind } from './kinds.js'

/** The old marker prefixes, lower case, without the colon. Frozen. */
export const LEGACY_PREFIXES = Object.freeze(['hk-loop', 'runner'] as const)

export type LegacyPrefix = (typeof LEGACY_PREFIXES)[number]

/**
 * The run of an old marker that carries no valid run=. A real run ID starts with a date, but
 * text can still write run=legacy on a hydraloop: marker, and every old marker with no run
 * shares it. Tell an old marker by legacy: true, never by this run.
 */
export const LEGACY_RUN = 'legacy'

/** Each old kind and the marker kind it maps to. Frozen, each pair too. */
export const LEGACY_KINDS: readonly (readonly [string, MarkerKind])[] = Object.freeze([
  Object.freeze(['claim', 'claim'] as const),
  Object.freeze(['review', 'review'] as const),
  Object.freeze(['fixed', 'fixed'] as const),
])

/** The lookup, on a null prototype, so __proto__ or toString is not an old kind. */
const BY_OLD_KIND: Readonly<Record<string, MarkerKind>> = (() => {
  const table = Object.create(null) as Record<string, MarkerKind>
  for (const [old, kind] of LEGACY_KINDS) {
    table[old] = kind
  }
  return Object.freeze(table)
})()

/** The marker kind for an old kind, or null for any other value, of any type. */
export function legacyKind(value: unknown): MarkerKind | null {
  if (typeof value !== 'string' || !Object.hasOwn(BY_OLD_KIND, value)) {
    return null
  }
  return BY_OLD_KIND[value] ?? null
}

/** True when value is one of LEGACY_PREFIXES. Any other value, of any type, gives false. */
export function isLegacyPrefix(value: unknown): value is LegacyPrefix {
  return typeof value === 'string' && (LEGACY_PREFIXES as readonly string[]).includes(value)
}

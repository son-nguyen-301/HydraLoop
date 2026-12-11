// The HydraLoop label set: the labels the loop reads and writes, each with a fixed color and
// description. ensureLabels creates the ones a repo is missing and never changes one that is
// there. area: and release: labels are per repo and not in it.

import type { Label } from './types.js'

function label(name: string, color: string, description: string): Label {
  return Object.freeze({ name, color, description })
}

/** The 13 HydraLoop labels, in this order. Frozen. */
export const HYDRALOOP_LABELS: readonly Label[] = Object.freeze([
  label('loop-go', '1d76db', 'Starts the next HydraLoop run'),
  label('found-by-loop', 'c5def5', 'Opened by a HydraLoop run during triage'),
  label('task', 'fbca04', 'One piece of work a run can take from pick to merge'),
  label('manual', 'e99695', 'Needs the owner: a live check or a manual step'),
  label('P0', 'b60205', 'Priority 0: do first'),
  label('P1', 'd93f0b', 'Priority 1: high'),
  label('P2', 'fbca04', 'Priority 2: normal (no priority label counts as P2)'),
  label('P3', '0e8a16', 'Priority 3: low'),
  label('pin', 'f9d0c4', 'Puts the issue at the top of its priority group'),
  label('size:small', 'c2e0c6', 'One area; no new route, page or migration; no decision change'),
  label('size:feature', 'bfd4f2', 'New behaviour, no new or changed screen'),
  label(
    'size:full',
    'd4c5f9',
    'A new or changed screen, a migration, a new service or a decision change',
  ),
  label('parked', 'cfd3d7', "Waits on the owner's answer before the task goes on"),
])

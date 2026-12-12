// The plain data the GitHub client gives: readonly objects with only JSON values, so a command
// can print them with --json as they are and the fake can build them by hand. Field names follow
// the REST answer (snake_case); a field the client flattens keeps that style. Only the fields the
// core uses are here; the task that needs another adds it.
//
// Types only: this file emits no code.

export type IssueState = 'open' | 'closed'
export type CloseReason = 'completed' | 'not_planned'

export interface Label {
  readonly name: string
  /**
   * Six hex digits, no '#', in HYDRALOOP_LABELS and in what ensureLabels takes. A label read from
   * GitHub keeps the color text GitHub sent. ensureLabels creates a label with it, and keeps an
   * edited one.
   */
  readonly color: string
  /** '' when GitHub gives none. ensureLabels creates a label with it. */
  readonly description: string
}

export interface Issue {
  /** GitHub's internal id: the blocked-by POST takes it, not the number (HL-312). */
  readonly id: number
  /** The ID in the title, the order, and every call (LOOP.md section 4). */
  readonly number: number
  /** Starts with the task ID (LOOP.md section 0). */
  readonly title: string
  /** '' when GitHub gives null. The Needs line (LOOP.md section 4). */
  readonly body: string
  /** Open tasks only, and close upward (LOOP.md sections 4 and 15). */
  readonly state: IssueState
  /** The login of the user who opened it: the body guard (HL-306). */
  readonly author: string
  /** Label names, in GitHub's order: task, manual, priority, pin (LOOP.md section 4). */
  readonly labels: readonly string[]
  /** The milestone number, or null: sprint mode (HL-314). */
  readonly milestone: number | null
  /**
   * Every blocker of the issue, open or closed, from GitHub's issue_dependencies_summary. null when
   * the answer has no summary, as for a PR. It may lag a new link by seconds, and it does not drop
   * when a blocker closes. So 0 lets a caller skip the blocked-by list, and no number ever says the
   * issue is ready. Just before pick, call freshBlockers, which always reads the list (HL-313).
   */
  readonly total_blocked_by: number | null
}

export interface PullRequest {
  readonly number: number
  /** The squash commit title is the PR title (story 3.3, LOOP.md section 15). */
  readonly title: string
  readonly state: IssueState
  /** markReady turns it off, when GitHub lets it. */
  readonly draft: boolean
  /** merged_at !== null, so a list answer (which has no merged field) fills it too. Merge state. */
  readonly merged: boolean
  /** The daily limit counts merges by this time (LOOP.md section 17). */
  readonly merged_at: string | null
  /** The task branch: pick finds the open task PR by it (LOOP.md section 4). A branch name alone can match a PR from a fork, so listPullRequests sends head=<owner>:<ref>. */
  readonly head_ref: string
  /** Merge passes it, so a PR that changed since the check is not merged. */
  readonly head_sha: string
  /** The PR must target the base branch (story 3.3). */
  readonly base_ref: string
  /** Label names: loop-go on a PR (LOOP.md sections 3 and 17). */
  readonly labels: readonly string[]
  /** null while GitHub is still working it out, and always null from a list answer, which has no such field. */
  readonly mergeable: boolean | null
  /** So a caller can say why GitHub will not merge. '' from a list answer. */
  readonly mergeable_state: string
}

/** What a merge gives. */
export interface MergeResult {
  /** The merge commit on the base branch: verify checks it out (LOOP.md section 16). */
  readonly sha: string
}

export interface Comment {
  /** updateComment takes it. */
  readonly id: number
  /** The marker queries trust a comment by its author (D-039). */
  readonly author: string
  readonly body: string
  /** The marker queries and the lock read it (D-039, LOOP.md section 3). */
  readonly created_at: string
  /** When the body last changed. */
  readonly updated_at: string
}

export interface Milestone {
  readonly number: number
  /** The current sprint is the open milestone `Sprint <N>` with the lowest N (LOOP.md section 4). */
  readonly title: string
  /** currentMilestone takes only open ones (HL-314). */
  readonly state: IssueState
  /** null when the milestone has no due date. HL-314 reads it; how it orders sprints is for that task. */
  readonly due_on: string | null
  /** 0 means the sprint is done, so land closes it (LOOP.md section 15). */
  readonly open_issues: number
  /** With open_issues, the sprint's done / total in the run summary (LOOP.md section 18). */
  readonly closed_issues: number
}

/** none: the commit has no checks and no statuses (HL-311). */
export type CiStatus = 'pending' | 'success' | 'failure' | 'none'

export interface CheckState {
  readonly state: CiStatus
  /** The names of failed or cancelled checks, for the run summary. Empty unless state is failure (HL-311). */
  readonly failed: readonly string[]
}

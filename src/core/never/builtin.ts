// The built-in never-rules: the rules no config can turn off. Each has an ID, so the command
// checker (HL-214) can say which rule a command broke, and one line of text for prompts and the
// rules pack. Extra rules from config are added after them as text only.
//
// Pure: it reads no file and changes no input.

import { oneLine } from '../one-line.js'

/** The IDs of the built-in rules, in list order. Frozen. An ID never changes. */
export const BUILTIN_NEVER_RULE_IDS = Object.freeze([
  'default-branch',
  'force-push',
  'repo-settings',
  'tags-releases',
  'other-repo',
  'issue-text',
  'real-token',
] as const)

export type NeverRuleId = (typeof BUILTIN_NEVER_RULE_IDS)[number]

export interface NeverRule {
  readonly id: NeverRuleId
  /** One line of plain text. */
  readonly text: string
}

function rule(id: NeverRuleId, text: string): NeverRule {
  return Object.freeze({ id, text })
}

/** The built-in never-rules. The list and each rule are frozen. */
export const BUILTIN_NEVER_RULES: readonly NeverRule[] = Object.freeze([
  rule('default-branch', 'Never push to main or the default branch.'),
  rule('force-push', 'Never force-push.'),
  rule('repo-settings', 'Never change repo settings, branch protection or secrets.'),
  rule('tags-releases', 'Never push tags or publish releases.'),
  rule('other-repo', 'Never touch another repo.'),
  rule('issue-text', 'Never edit issue text you did not write.'),
  rule('real-token', 'Never put a real token in any file, .env included.'),
])

/** What neverRulesText reads: a repo config, or the config of a merge. */
export type NeverRulesConfig = { readonly never?: readonly unknown[] | null } | null | undefined

/** The extra rules of a config, as written. Anything but a list gives none. */
function extraRules(config: NeverRulesConfig): readonly unknown[] {
  if (typeof config !== 'object' || config === null) {
    return []
  }
  const never: unknown = config.never
  return Array.isArray(never) ? never : []
}

/**
 * The never-rules as text, one "- <text>" line each, joined with LF and no LF at the end: the
 * built-in rules first, then each extra from config.never in order, made one line. An extra is
 * left out when it is empty, equals a built-in text or repeats an earlier extra, and an item that
 * is not a string is skipped. No config value removes or changes a built-in rule.
 */
export function neverRulesText(config?: NeverRulesConfig): string {
  const texts = BUILTIN_NEVER_RULES.map((builtin) => builtin.text)
  const seen = new Set(texts)
  const extras = extraRules(config)
  for (let i = 0; i < extras.length; i += 1) {
    const item = extras[i]
    if (typeof item !== 'string') {
      continue
    }
    const text = oneLine(item)
    if (text === '' || seen.has(text)) {
      continue
    }
    seen.add(text)
    texts.push(text)
  }
  return texts.map((text) => `- ${text}`).join('\n')
}

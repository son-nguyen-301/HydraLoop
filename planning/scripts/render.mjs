// Turns plan items into issue titles, labels and Markdown bodies.
import { sprintTitle } from './model.mjs'

export const MARKER = (id) => `<!-- planning:id=${id} -->`
export const MARKER_RE = /<!-- planning:id=([^\s]+) -->/

const fmtDate = (d) => {
  const x = new Date(`${String(d).slice(0, 10)}T00:00:00Z`)
  return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export function sprintLabel(plan, n) {
  const s = plan.sprints.get(n)
  return s ? `${sprintTitle(n)} (${fmtDate(s.start)} to ${fmtDate(s.end)})` : sprintTitle(n)
}

export function title(item) {
  const s = item.src
  if (item.kind === 'epic') return `[Epic] ${item.id} - ${s.title}`
  if (item.kind === 'story') return `[Story] ${item.id} - ${s.title}`
  return `${item.id} - ${s.title}`
}

export function labels(item) {
  const out = [item.kind, item.priority, `area:${item.area}`, `release:${item.release}`]
  if (item.kind === 'task') out.push(`size:${item.size}`)
  return out
}

// Issue type, when the repo has issue types turned on.
export function issueType(item) {
  return item.kind === 'task' ? 'Task' : 'Feature'
}

const text = (v) => String(v ?? '').trim()
const list = (arr) => (arr || []).map((x) => `- ${text(x)}`).join('\n')
const checklist = (arr) => (arr || []).map((x) => `- [ ] ${text(x)}`).join('\n')
const numbered = (arr) => (arr || []).map((x, i) => `${i + 1}. ${text(x)}`).join('\n')
const ref = (item, nums) => (nums.has(item.id) && nums.get(item.id) > 0 ? `#${nums.get(item.id)}` : item.id)
const esc = (s) => text(s).replace(/\|/g, '\\|').replace(/\n+/g, ' ')
const table = (head, rows) =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
const article = (w) => (/^(a|an|the)\s/i.test(w) ? '' : /^[aeiou]/i.test(w) ? 'an ' : 'a ')

// nums: Map of item id -> issue number, for links to issues made earlier.
export function body(item, plan, nums) {
  const p = plan.project
  const s = item.src
  const parts = []

  if (item.kind === 'epic') {
    parts.push(
      `> **Epic ${item.id}** · Release **${item.release}** · Priority **${item.priority}** · Area **${item.area}**`,
      '## Goal',
      text(s.goal),
      '## Why',
      text(s.why),
      '## Scope',
      '**In scope**',
      list(s.scope_in),
    )
    if (s.scope_out?.length) parts.push('**Out of scope**', list(s.scope_out))
    parts.push('## Done when', checklist(s.done_when))
    const rows = item.children.map((c) => [ref(c, nums), esc(c.src.title), sprintTitle(c.sprint), c.priority, c.children.length])
    parts.push(
      '## Stories',
      'Each story is a sub-issue of this epic. The sub-issues list below links to each one.',
      table(['Story', 'Title', 'Sprint', 'Priority', 'Tasks'], rows),
    )
  }

  if (item.kind === 'story') {
    parts.push(
      `> **Story ${item.id}** · Epic ${ref(item.epic, nums)} · ${sprintLabel(plan, item.sprint)} · Release **${item.release}** · Priority **${item.priority}**`,
      '## User story',
      `As ${article(text(s.as_a))}**${text(s.as_a)}**, I want **${text(s.i_want)}**, so that **${text(s.so_that)}**.`,
      '## Details',
      text(s.details),
      '## Acceptance criteria',
      checklist(s.accept),
    )
    const pts = item.children.reduce((a, t) => a + (t.points || 0), 0)
    const rows = item.children.map((c) => [ref(c, nums), esc(c.src.title), c.size, c.points, c.priority])
    parts.push(
      '## Tasks',
      `Each task is a sub-issue of this story. Total: ${item.children.length} tasks, ${pts} points.`,
      table(['Task', 'Title', 'Size', 'Points', 'Priority'], rows),
    )
    if (s.notes) parts.push('## Notes', text(s.notes))
  }

  if (item.kind === 'task') {
    parts.push(
      `> **Task ${item.id}** · Story ${ref(item.story, nums)} · Epic ${ref(item.epic, nums)} · ${sprintLabel(plan, item.sprint)} · Release **${item.release}** · Priority **${item.priority}** · Size **${item.size}** · Points **${item.points}**`,
    )
    if (item.needs.length) {
      parts.push(`**Needs:** ${item.needs.map((n) => (nums.has(n) ? `#${nums.get(n)}` : n)).join(', ')}`)
    }
    parts.push('## What to do', text(s.what))
    if (s.steps?.length) parts.push('## Steps', numbered(s.steps))
    if (s.files?.length) parts.push('## Files', (s.files || []).map((f) => `- \`${text(f)}\``).join('\n'))
    const rows = (s.proof || []).map((pr, i) => {
      const m = String(pr).match(/^(\w+):\s*(.*)$/s)
      return [i + 1, m[1], esc(m[2])]
    })
    parts.push(
      '## Acceptance checks',
      'Each check names its proof type: test, command, run or live.',
      table(['#', 'Proof', 'Check'], rows),
    )
    if (s.notes) parts.push('## Notes', text(s.notes))
  }

  parts.push(
    '---',
    `Source: \`${item.file}\` · Design: [HydraLoop plugin design](${p.design_doc})`,
    MARKER(item.id),
  )
  return parts.join('\n\n')
}

export function releaseBody(rel, plan, nums) {
  const epics = plan.items.filter((i) => i.kind === 'epic' && i.release === rel.version)
  const stories = plan.items.filter((i) => i.kind === 'story' && i.release === rel.version)
  const tasks = plan.items.filter((i) => i.kind === 'task' && i.release === rel.version)
  const pts = tasks.reduce((a, t) => a + (t.points || 0), 0)
  const sprints = [...new Set(stories.map((s) => s.sprint))].sort((a, b) => a - b)
  return [
    `**${rel.version} - ${rel.name}**`,
    `Target date: ${fmtDate(rel.target)}`,
    '## Goal',
    text(rel.goal),
    '## Epics',
    epics.length ? epics.map((e) => `- ${ref(e, nums)} ${e.src.title}`).join('\n') : '- (stories from other epics only)',
    '## Size',
    `${stories.length} stories, ${tasks.length} tasks, ${pts} points. Sprints: ${sprints.map(sprintTitle).join(', ')}.`,
    '## Issues',
    `Filter: label \`release:${rel.version}\`.`,
    '---',
    'This is a draft release used as a plan. The owner publishes it and pushes the tag by hand when the release is done.',
  ].join('\n\n')
}

export function milestoneDescription(plan, s) {
  const items = plan.items.filter((i) => i.kind !== 'epic' && i.sprint === s.number)
  const stories = items.filter((i) => i.kind === 'story').length
  const tasks = items.filter((i) => i.kind === 'task')
  const pts = tasks.reduce((a, t) => a + (t.points || 0), 0)
  return `${fmtDate(s.start)} to ${fmtDate(s.end)}. Goal: ${text(s.goal)} (${stories} stories, ${tasks.length} tasks, ${pts} points)`
}

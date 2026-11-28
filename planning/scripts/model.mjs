// Loads planning/project.yaml and planning/epics/*.yaml, checks them,
// and returns one flat, ordered list of items (epic, its stories, their tasks).
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'

const SIZES = ['small', 'feature', 'full']
const POINTS = [1, 2, 3, 5, 8]
const PRIORITIES = ['P0', 'P1', 'P2', 'P3']

export function loadPlan(root) {
  const doc = toPlain(yaml.load(fs.readFileSync(path.join(root, 'project.yaml'), 'utf8')))
  const dir = path.join(root, 'epics')
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^E\d+.*\.ya?ml$/.test(f))
    .sort((a, b) => epicNum(a) - epicNum(b))
  const epics = files.map((f) => {
    const epic = toPlain(yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')))
    epic._file = `planning/epics/${f}`
    return epic
  })
  const plan = { project: doc.project, doc, areas: doc.areas || {}, epics, items: [] }
  const errors = check(plan)
  return { plan, errors }
}

// YAML turns 2026-11-30 into a Date. Keep every date as a YYYY-MM-DD string.
function toPlain(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (Array.isArray(v)) return v.map(toPlain)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPlain(x)]))
  return v
}

function epicNum(file) {
  return Number(file.match(/^E(\d+)/)[1])
}

export function sprintTitle(n) {
  return `Sprint ${n}`
}

function check(plan) {
  const errors = []
  const err = (where, msg) => errors.push(`${where}: ${msg}`)
  const { doc, epics } = plan
  if (!doc.project?.title || !doc.project?.key) err('project.yaml', 'missing project.title or project.key')
  const sprints = new Map((doc.sprints || []).map((s) => [s.number, s]))
  const releases = new Map((doc.releases || []).map((r) => [r.version, r]))
  const areas = plan.areas
  const seen = new Map()
  const order = []

  const need = (obj, where, fields) => {
    for (const f of fields) {
      const v = obj[f]
      if (v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)) {
        err(where, `missing ${f}`)
      }
    }
  }
  const add = (item) => {
    if (seen.has(item.id)) err(item.id, `duplicate id (also in ${seen.get(item.id).file})`)
    seen.set(item.id, item)
    order.push(item)
  }

  for (const e of epics) {
    const ew = `${e._file} ${e.id}`
    need(e, ew, ['id', 'title', 'release', 'priority', 'area', 'goal', 'why', 'scope_in', 'done_when', 'stories'])
    if (e.release && !releases.has(e.release)) err(ew, `unknown release ${e.release}`)
    if (e.area && !areas[e.area]) err(ew, `unknown area ${e.area}`)
    if (e.priority && !PRIORITIES.includes(e.priority)) err(ew, `bad priority ${e.priority}`)
    const epic = { kind: 'epic', id: String(e.id), file: e._file, src: e, release: e.release, priority: e.priority, area: e.area }
    add(epic)
    epic.children = []
    for (const s of e.stories || []) {
      const sw = `${e._file} story ${s.id}`
      need(s, sw, ['id', 'title', 'sprint', 'priority', 'as_a', 'i_want', 'so_that', 'details', 'accept', 'tasks'])
      if (s.sprint && !sprints.has(s.sprint)) err(sw, `unknown sprint ${s.sprint}`)
      const rel = s.release || e.release
      if (!releases.has(rel)) err(sw, `unknown release ${rel}`)
      if (s.priority && !PRIORITIES.includes(s.priority)) err(sw, `bad priority ${s.priority}`)
      const story = {
        kind: 'story',
        id: String(s.id),
        file: e._file,
        src: s,
        parent: epic,
        epic,
        sprint: s.sprint,
        release: rel,
        priority: s.priority,
        area: s.area || e.area,
        children: [],
      }
      add(story)
      epic.children.push(story)
      for (const t of s.tasks || []) {
        const tw = `${e._file} task ${t.id}`
        need(t, tw, ['id', 'title', 'size', 'points', 'priority', 'what', 'proof'])
        if (t.id && !/^[A-Z]+-\d+$/.test(t.id)) err(tw, 'id must look like HL-101')
        if (t.size && !SIZES.includes(t.size)) err(tw, `bad size ${t.size}`)
        if (t.points && !POINTS.includes(t.points)) err(tw, `bad points ${t.points}`)
        if (t.priority && !PRIORITIES.includes(t.priority)) err(tw, `bad priority ${t.priority}`)
        for (const p of t.proof || []) {
          if (!/^(test|command|run|live):\s*\S/.test(p)) err(tw, `proof must start with test:, command:, run: or live: -> "${p}"`)
        }
        for (const n of t.needs || []) {
          if (!seen.has(n)) err(tw, `needs ${n}, which is not an earlier item`)
          else if (seen.get(n).kind !== 'task') err(tw, `needs ${n}, which is not a task`)
        }
        const task = {
          kind: 'task',
          id: String(t.id),
          file: e._file,
          src: t,
          parent: story,
          story,
          epic,
          sprint: t.sprint || s.sprint,
          release: t.release || rel,
          priority: t.priority,
          area: t.area || story.area,
          size: t.size,
          points: t.points,
          needs: t.needs || [],
        }
        add(task)
        story.children.push(task)
      }
    }
  }
  plan.items = order
  plan.byId = seen
  plan.sprints = sprints
  plan.releases = releases
  return errors
}

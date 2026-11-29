// Writes broken copies of a workflow file, for HL-104 item 3.
// Usage: node mutate-ci.mjs <workflow file> <out dir>
// Writes control.yml (the file sent through the same parse and write, with no change)
// and one <name>.yml per fault. Prints each name. check-ci.mjs must pass the control
// and fail every other copy. It never writes outside <out dir>.
import fs from 'node:fs'
import path from 'node:path'
import { parseDocument } from 'yaml'

const [src, out] = process.argv.slice(2)
const text = fs.readFileSync(src, 'utf8')
const STEPS = ['jobs', 'check', 'steps']

// Find the step whose run is the given command. Throws if there is none, so a
// copy is never written without its fault.
const stepAt = (doc, run) => {
  const steps = doc.getIn(STEPS)
  const i = steps?.items ? steps.items.findIndex((s) => String(s.get?.('run') ?? '').trim() === run) : -1
  if (i < 0) throw new Error('no step runs ' + JSON.stringify(run))
  return i
}

const faults = {
  control: () => {},
  'step-dropped': (d) => d.deleteIn([...STEPS, stepAt(d, 'npm run typecheck')]),
  'steps-swapped': (d) => {
    const steps = d.getIn(STEPS).items
    const a = stepAt(d, 'npm run lint')
    const b = stepAt(d, 'npm test')
    ;[steps[a], steps[b]] = [steps[b], steps[a]]
  },
  'lint-or-true': (d) => {
    d.setIn([...STEPS, stepAt(d, 'npm run lint'), 'run'], 'npm run lint || true')
  },
  'contents-write': (d) => d.setIn(['permissions', 'contents'], 'write'),
  'extra-permission': (d) => d.setIn(['permissions', 'pull-requests'], 'write'),
  'job-permissions': (d) => d.setIn(['jobs', 'check', 'permissions'], d.createNode({ contents: 'read' })),
  'continue-on-error': (d) => d.setIn([...STEPS, stepAt(d, 'npm run lint'), 'continue-on-error'], true),
  'job-continue-on-error': (d) => d.setIn(['jobs', 'check', 'continue-on-error'], true),
  'step-if': (d) => d.setIn([...STEPS, stepAt(d, 'npm test'), 'if'], 'always()'),
  'no-fail-fast': (d) => d.deleteIn(['jobs', 'check', 'strategy', 'fail-fast']),
  'node-20-only': (d) => d.setIn(['jobs', 'check', 'strategy', 'matrix', 'node'], d.createNode([20])),
  'node-pinned': (d) => d.setIn([...STEPS, 1, 'with', 'node-version'], '20.0'),
  'no-npm-cache': (d) => d.deleteIn([...STEPS, 1, 'with', 'cache']),
  'push-any-branch': (d) => d.setIn(['on', 'push'], null),
  'pr-main-only': (d) => d.setIn(['on', 'pull_request'], d.createNode({ branches: ['main'] })),
  'pull-request-target': (d) => d.setIn(['on', 'pull_request_target'], null),
  'secret-env': (d) => d.setIn([...STEPS, stepAt(d, 'npm test'), 'env'], d.createNode({ T: '${{ secrets.T }}' })),
  'windows-runner': (d) => d.setIn(['jobs', 'check', 'runs-on'], 'windows-latest'),
}

fs.mkdirSync(out, { recursive: true })
for (const [name, apply] of Object.entries(faults)) {
  const doc = parseDocument(text)
  apply(doc)
  fs.writeFileSync(path.join(out, name + '.yml'), doc.toString())
  console.log(name)
}

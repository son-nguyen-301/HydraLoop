// Acceptance test for HL-2005 item 2: every issue form in .github/ISSUE_TEMPLATE/ is valid YAML
// and has the top-level shape GitHub needs: a string `name`, a string `description` and a
// non-empty `body` list.
//
// Prettier and ESLint skip `.github/` (D-021), so this test is what catches a broken form.
// It reads only repo files. No network.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseDocument } from 'yaml'

const DIR = fileURLToPath(new URL('../../.github/ISSUE_TEMPLATE/', import.meta.url))

/** The forms that must be there. */
const REQUIRED = ['epic.yml', 'story.yml', 'task.yml'] as const

/** The YAML files in the issue template folder, sorted by name. */
const FORMS = readdirSync(DIR)
  .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
  .sort()

/** True when the value is a plain object, not a list, a scalar or null. */
function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

describe('issue templates', () => {
  it('holds at least the epic, story and task forms', () => {
    expect(FORMS).toEqual(expect.arrayContaining([...REQUIRED]))
  })

  it.each(FORMS)('%s is valid YAML with a name, a description and a body', (file) => {
    const doc = parseDocument(readFileSync(DIR + file, 'utf8'))
    const errors = doc.errors.map((error) => error.message)
    const warnings = doc.warnings.map((warning) => warning.message)
    expect(errors, `${file}: YAML errors`).toEqual([])
    expect(warnings, `${file}: YAML warnings`).toEqual([])

    const form: unknown = doc.toJS()
    expect(isMapping(form), `${file}: the top level is not a mapping`).toBe(true)
    const fields = isMapping(form) ? form : {}
    expect(typeof fields.name, `${file}: name is not a string`).toBe('string')
    expect(typeof fields.description, `${file}: description is not a string`).toBe('string')
    expect(Array.isArray(fields.body), `${file}: body is not a list`).toBe(true)
    const body: unknown[] = Array.isArray(fields.body) ? fields.body : []
    expect(body.length, `${file}: body is empty`).toBeGreaterThan(0)
  })
})

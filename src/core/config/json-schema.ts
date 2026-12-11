// The JSON Schema for hydraloop.yaml, made from the zod schema, so an editor
// can check the file while the owner types. npm run build writes it to
// schema/hydraloop.schema.json, and the package ships it.

import { z } from 'zod'
import { repoConfigSchema } from './schema.js'

/** Where the build writes the schema, from the package root. */
export const REPO_CONFIG_SCHEMA_FILE = 'schema/hydraloop.schema.json'

/**
 * The draft-07 JSON Schema for hydraloop.yaml. It checks the file as written,
 * so a key with a default is not required, and unknown keys pass (D-012).
 */
export function repoConfigJsonSchema(): Record<string, unknown> {
  const { $schema, ...rest } = z.toJSONSchema(repoConfigSchema, {
    io: 'input',
    target: 'draft-07',
  })
  return {
    $schema,
    title: 'hydraloop.yaml',
    $comment: 'Made by npm run build from src/core/config/schema.ts. Do not edit.',
    ...rest,
  }
}

/** The schema file text: two-space JSON and one line break at the end. */
export function repoConfigJsonSchemaText(): string {
  return `${JSON.stringify(repoConfigJsonSchema(), null, 2)}\n`
}

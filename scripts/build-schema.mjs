// Writes schema/hydraloop.schema.json from the built core. npm run build runs
// it after tsc, so it reads the zod schema from dist/.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  REPO_CONFIG_SCHEMA_FILE,
  repoConfigJsonSchemaText,
} from '../dist/core/config/json-schema.js'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const file = path.join(root, REPO_CONFIG_SCHEMA_FILE)
await mkdir(path.dirname(file), { recursive: true })
await writeFile(file, repoConfigJsonSchemaText())

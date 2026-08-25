import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

if (process.platform !== 'linux') throw new Error('La build Linux va prodotta su Linux o in un container Linux.')
const root = resolve(import.meta.dirname, '..')
const cli = resolve(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js')
const args = process.argv.slice(2)
const result = spawnSync(process.execPath, [cli, '--linux', ...(args.length ? args : ['AppImage']), '--config', 'electron-builder.linux.cjs'], { cwd: root, stdio: 'inherit' })
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)

import { delimiter, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '..')
const cli = resolve(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js')
const powerShell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0'
const env = { ...process.env, PATH: `${powerShell}${delimiter}${process.env.PATH ?? ''}` }
const args = process.argv.slice(2)
const result = spawnSync(process.execPath, [cli, '--win', ...(args.length ? args : ['portable'])], {
  cwd: root,
  env,
  stdio: 'inherit',
  windowsHide: true,
})
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)

import { createHash } from 'node:crypto'
import { chmodSync, existsSync, copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const platform = process.platform
const platformName = platform === 'win32' ? 'win' : platform
const executableSuffix = platform === 'win32' ? '.exe' : ''
const cargoHomeRoot = process.env.USERPROFILE || process.env.HOME || ''
const cargoHome = cargoHomeRoot ? resolve(cargoHomeRoot, '.cargo', 'bin', `cargo${executableSuffix}`) : ''
const cargo = process.env.CARGO || (cargoHome && existsSync(cargoHome) ? cargoHome : 'cargo')
const manifest = resolve(root, 'tools', 'transcription-core', 'Cargo.toml')
const sourceName = `riffpath-transcription-core${executableSuffix}`
const destinationName = platform === 'win32' ? 'RiffPath.TranscriptionCore.exe' : 'riffpath-transcription-core'
const outputTarget = `${platformName}-${process.arch}`
const source = resolve(root, 'tools', 'transcription-core', 'target', 'release', sourceName)
const destination = resolve(root, 'tools', 'transcription-core', 'bin', outputTarget, destinationName)
const directMlSource = resolve(root, 'tools', 'transcription-core', 'target', 'release', 'DirectML.dll')
const directMlDestination = resolve(root, 'tools', 'transcription-core', 'bin', outputTarget, 'DirectML.dll')
const noticesSource = resolve(root, 'tools', 'transcription-core', 'THIRD_PARTY_NOTICES.md')
const noticesDestination = resolve(root, 'tools', 'transcription-core', 'bin', outputTarget, 'THIRD_PARTY_NOTICES.md')
const modelCache = resolve(root, 'work', 'basic-pitch-onnx', 'nmp.onnx')
const modelDestination = resolve(root, 'tools', 'transcription-core', 'bin', outputTarget, 'basic-pitch.onnx')
const modelUrl = 'https://raw.githubusercontent.com/spotify/basic-pitch/main/basic_pitch/saved_models/icassp_2022/nmp.onnx'
const modelSha256 = '2C3C1D144BFA61AD236E92E169C13535C880469A12A047D4E73451F2C059A0EC'

await ensureModel()

run(cargo, ['build', '--locked', '--release', '--manifest-path', manifest])
mkdirSync(dirname(destination), { recursive: true })
copyFileSync(source, destination)
if (platform !== 'win32') chmodSync(destination, 0o755)
if (platform === 'win32' && existsSync(directMlSource)) copyFileSync(directMlSource, directMlDestination)
for (const library of readdirSync(dirname(source)).filter((name) => name.includes('.so'))) {
  copyFileSync(resolve(dirname(source), library), resolve(dirname(destination), library))
}
copyFileSync(modelCache, modelDestination)
copyFileSync(noticesSource, noticesDestination)
const test = run(destination, ['--self-test'], true)
const result = JSON.parse(test.stdout.trim().split(/\r?\n/).at(-1))
if (!result.passed) throw new Error(`Transcription core self-test failed: ${test.stdout}`)
const onnxTest = run(destination, ['--onnx-self-test', modelDestination], true)
const onnxResult = JSON.parse(onnxTest.stdout.trim().split(/\r?\n/).at(-1))
if (!onnxResult.passed) throw new Error(`ONNX self-test failed: ${onnxTest.stdout}`)
console.log(`Rust transcription core ready: ${result.engine} + ${onnxResult.engine} (${onnxResult.provider})`)

async function ensureModel() {
  mkdirSync(dirname(modelCache), { recursive: true })
  if (!existsSync(modelCache) || sha256(modelCache) !== modelSha256) {
    const response = await fetch(modelUrl)
    if (!response.ok) throw new Error(`Download Basic Pitch ONNX fallito: HTTP ${response.status}`)
    writeFileSync(modelCache, Buffer.from(await response.arrayBuffer()))
  }
  if (sha256(modelCache) !== modelSha256) throw new Error('Hash Basic Pitch ONNX non valido: file rifiutato.')
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex').toUpperCase()
}

function run(executable, args, capture = false) {
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', windowsHide: true })
  if (result.error) throw new Error(result.error.code === 'ENOENT' ? 'Rust non installato: installa rustup con il profilo minimal.' : result.error.message)
  if (result.status !== 0) throw new Error(result.stderr || `${executable} exited with ${result.status}`)
  return result
}

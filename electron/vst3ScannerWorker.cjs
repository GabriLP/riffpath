const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

function walk(root, found) {
  if (!fs.existsSync(root)) return
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const fullPath = path.join(root, entry.name)
    if (entry.name.toLowerCase().endsWith('.vst3')) { found.push(fullPath); continue }
    if (entry.isDirectory()) { try { walk(fullPath, found) } catch { /* Unreadable vendor directory. */ } }
  }
}
function findModuleInfo(pluginPath) {
  const candidates = [path.join(pluginPath, 'Contents', 'Resources', 'moduleinfo.json'), path.join(pluginPath, 'moduleinfo.json')]
  return candidates.find((candidate) => fs.existsSync(candidate)) || null
}
function binaries(pluginPath) {
  if (fs.statSync(pluginPath).isFile()) return [pluginPath]
  const root = path.join(pluginPath, 'Contents', process.platform === 'linux' ? 'x86_64-linux' : 'x86_64-win')
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(root).filter((name) => ['.vst3', '.dll', '.so'].some((extension) => name.toLowerCase().endsWith(extension))).map((name) => path.join(root, name))
}
function scanPlugin(pluginPath) {
  const stats = fs.statSync(pluginPath); const moduleInfoPath = findModuleInfo(pluginPath); let info = null
  if (moduleInfoPath) try { info = JSON.parse(fs.readFileSync(moduleInfoPath, 'utf8')) } catch { /* Report malformed metadata below. */ }
  const files = binaries(pluginPath); const binaryId = crypto.createHash('sha256').update(`${pluginPath}:${stats.size}:${stats.mtimeMs}:${files.map((file) => fs.statSync(file).size).join(':')}`).digest('hex')
  const factory = info?.['Factory Info'] || info?.factoryInfo || {}; const classes = info?.Classes || info?.classes || []
  const effects = classes.filter((item) => /audio module class|fx|effect/i.test(`${item.Category || item.category || ''} ${(item['Sub Categories'] || item.subCategories || []).join?.(' ') || ''}`))
  if (effects.length) return effects.map((item) => ({ binaryId, classId: item.CID || item.cid || null, name: item.Name || item.name || path.basename(pluginPath, '.vst3'), vendor: factory.Vendor || factory.vendor || path.basename(path.dirname(pluginPath)), version: factory.Version || factory.version || null, category: item.Category || item.category || 'Audio Module Class', subCategories: item['Sub Categories'] || item.subCategories || [], path: pluginPath, architecture: files.length ? 'x64' : 'unknown', inputs: null, outputs: null, parameters: [], latencySamples: null, liveCompatible: false, status: files.length ? 'metadata-only' : 'failed', failure: files.length ? null : 'Binary x64 non trovato nel bundle.' }))
  return [{ binaryId, classId: null, name: path.basename(pluginPath, '.vst3'), vendor: path.basename(path.dirname(pluginPath)), version: null, category: 'unknown', subCategories: [], path: pluginPath, architecture: files.length ? 'x64' : 'unknown', inputs: null, outputs: null, parameters: [], latencySamples: null, liveCompatible: false, status: files.length ? 'requires-probe' : 'failed', failure: files.length ? 'Il plugin non espone moduleinfo.json; serve il probe VST3 isolato.' : 'Binary x64 non trovato nel bundle.' }]
}

process.on('message', (message) => {
  if (message?.type !== 'scan') return
  const plugins = []; for (const root of message.roots || []) walk(root, plugins)
  const descriptors = []
  for (let index = 0; index < plugins.length; index += 1) {
    try { descriptors.push(...scanPlugin(plugins[index])) } catch (error) { descriptors.push({ binaryId: null, classId: null, name: path.basename(plugins[index]), vendor: null, version: null, category: 'unknown', subCategories: [], path: plugins[index], architecture: 'unknown', inputs: null, outputs: null, parameters: [], latencySamples: null, liveCompatible: false, status: 'failed', failure: error.message }) }
    process.send?.({ type: 'progress', scanned: index + 1, total: plugins.length, path: plugins[index] })
  }
  process.send?.({ type: 'complete', descriptors })
})

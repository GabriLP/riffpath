const path = require('node:path')
const { fork } = require('node:child_process')

function standardVst3Directories(environment = process.env, platform = process.platform) {
  const roots = platform === 'linux'
    ? [environment.HOME && path.join(environment.HOME, '.vst3'), '/usr/local/lib/vst3', '/usr/lib/vst3']
    : [environment.CommonProgramFiles && path.join(environment.CommonProgramFiles, 'VST3'), environment.ProgramFiles && path.join(environment.ProgramFiles, 'Common Files', 'VST3')]
  const available = roots.filter(Boolean)
  return [...new Set(available.map((root) => path.resolve(root)))]
}

function scanVst3({ roots = standardVst3Directories(), onProgress = () => {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'vst3ScannerWorker.cjs'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
    let settled = false
    const finish = (callback, value) => { if (settled) return; settled = true; signal?.removeEventListener('abort', cancel); if (child.connected) child.disconnect(); callback(value) }
    const cancel = () => { child.kill(); finish(reject, new Error('Scansione VST3 annullata.')) }
    signal?.addEventListener('abort', cancel, { once: true })
    child.on('message', (message) => {
      if (message?.type === 'progress') onProgress(message)
      if (message?.type === 'complete') { child.kill(); finish(resolve, message.descriptors || []) }
    })
    child.on('error', (error) => finish(reject, error))
    child.on('exit', (code) => { if (!settled) finish(reject, new Error(`Scanner VST3 terminato prima del risultato (${code}).`)) })
    child.send({ type: 'scan', roots })
  })
}

function isLiveCompatible(descriptor, maxLatencySamples) {
  return descriptor?.status === 'probed' && descriptor?.architecture === 'x64' && descriptor?.category && /audio module class|fx|effect/i.test(`${descriptor.category} ${(descriptor.subCategories || []).join(' ')}`) && descriptor.inputs === 1 && descriptor.outputs === 2 && Number.isFinite(descriptor.latencySamples) && descriptor.latencySamples <= maxLatencySamples
}

module.exports = { isLiveCompatible, scanVst3, standardVst3Directories }

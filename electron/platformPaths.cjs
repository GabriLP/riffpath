const fs = require('node:fs')
const path = require('node:path')

function platformTarget(platform = process.platform, arch = process.arch) {
  const normalizedArch = arch === 'x64' ? 'x64' : arch === 'arm64' ? 'arm64' : arch
  return `${platform === 'win32' ? 'win' : platform}-${normalizedArch}`
}

function executableName(baseName, platform = process.platform) {
  return platform === 'win32' ? `${baseName}.exe` : baseName
}

function developmentBin(root, tool, executable, platform = process.platform, arch = process.arch) {
  return path.join(root, 'tools', tool, 'bin', platformTarget(platform, arch), executableName(executable, platform))
}

function nativeAudioHostPath({ root, resourcesPath, isDevelopment, platform = process.platform, arch = process.arch }) {
  if (platform === 'win32') {
    return isDevelopment
      ? developmentBin(root, 'asio-host', 'RiffPath.AsioHost', platform, arch)
      : path.join(resourcesPath, 'asio', executableName('RiffPath.AsioHost', platform))
  }
  return isDevelopment
    ? developmentBin(root, 'linux-audio-host', 'riffpath-audio-host', platform, arch)
    : path.join(resourcesPath, 'audio', 'riffpath-audio-host')
}

function transcriptionCorePath({ root, resourcesPath, isDevelopment, platform = process.platform, arch = process.arch }) {
  return isDevelopment
    ? developmentBin(root, 'transcription-core', platform === 'win32' ? 'RiffPath.TranscriptionCore' : 'riffpath-transcription-core', platform, arch)
    : path.join(resourcesPath, 'transcription', executableName(platform === 'win32' ? 'RiffPath.TranscriptionCore' : 'riffpath-transcription-core', platform))
}

function transcriptionModelPath({ root, resourcesPath, isDevelopment, platform = process.platform, arch = process.arch }) {
  return isDevelopment
    ? path.join(root, 'tools', 'transcription-core', 'bin', platformTarget(platform, arch), 'basic-pitch.onnx')
    : path.join(resourcesPath, 'transcription', 'basic-pitch.onnx')
}

function fpcalcPath({ root, resourcesPath, isDevelopment, platform = process.platform, environment = process.env }) {
  if (environment.RIFFPATH_FPCALC) return environment.RIFFPATH_FPCALC
  if (platform === 'win32') {
    return isDevelopment
      ? path.join(root, 'tools', 'chromaprint', 'bin', 'win-x64', 'fpcalc.exe')
      : path.join(resourcesPath, 'chromaprint', 'fpcalc.exe')
  }
  return ['/usr/bin/fpcalc', '/usr/local/bin/fpcalc'].find((candidate) => fs.existsSync(candidate)) ?? '/usr/bin/fpcalc'
}

function demucsPythonPath({ userDataPath, root, isDevelopment, platform = process.platform, environment = process.env }) {
  if (environment.RIFFPATH_DEMUCS_PYTHON) return environment.RIFFPATH_DEMUCS_PYTHON
  const relative = platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']
  if (isDevelopment) {
    const candidate = path.join(root, 'work', 'demucs-runtime', ...relative)
    if (fs.existsSync(candidate)) return candidate
  }
  return path.join(userDataPath, 'demucs-runtime', ...relative)
}

module.exports = {
  demucsPythonPath,
  executableName,
  fpcalcPath,
  nativeAudioHostPath,
  platformTarget,
  transcriptionCorePath,
  transcriptionModelPath,
}

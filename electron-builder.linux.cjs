module.exports = {
  appId: 'com.riffpath.app',
  productName: 'RiffPath',
  directories: { output: 'release' },
  files: ['dist/**/*', 'electron/**/*', 'package.json'],
  extraResources: [
    { from: `tools/linux-audio-host/bin/linux-${process.arch}/riffpath-audio-host`, to: 'audio/riffpath-audio-host' },
    { from: `tools/transcription-core/bin/linux-${process.arch}`, to: 'transcription' },
    { from: 'tools/chromaprint/THIRD_PARTY_NOTICES.md', to: 'chromaprint/THIRD_PARTY_NOTICES.md' },
  ],
  linux: {
    target: ['AppImage'],
    category: 'AudioVideo;Education',
    executableName: 'riffpath',
    synopsis: 'Local-first guitar learning studio',
  },
  pacman: {
    depends: ['alsa-lib', 'c-ares', 'chromaprint', 'dbus', 'ffmpeg', 'gtk3', 'http-parser', 'libevent', 'libnotify', 'libvpx', 'libxss', 'libxslt', 'minizip', 'nss', 'pipewire', 're2', 'snappy'],
  },
}

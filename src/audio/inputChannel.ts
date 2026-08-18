export type InputChannelMode = 'auto' | '1' | '2'

export function chooseInputChannel(levels: [number, number], current: 1 | 2, mode: InputChannelMode, availableChannels = 2): 1 | 2 {
  if (mode === '1' || availableChannels < 2) return 1
  if (mode === '2') return 2
  const other = current === 1 ? 2 : 1
  const currentLevel = levels[current - 1]
  const otherLevel = levels[other - 1]
  return otherLevel > .0015 && otherLevel > currentLevel * 1.35 ? other : current
}

export function channelParameter(mode: InputChannelMode) {
  return mode === 'auto' ? 0 : Number(mode)
}

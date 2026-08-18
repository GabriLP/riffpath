export type BackingWindow = {
  offsetSeconds: number
  durationSeconds: number
}

export function backingPlaybackWindow(
  track: { startTimeSeconds: number; endTimeSeconds: number },
  beat: number,
  bpm: number,
  audioDurationSeconds: number,
): BackingWindow | null {
  const safeBpm = Math.max(1, bpm)
  const offsetSeconds = Math.max(0, track.startTimeSeconds + Math.max(0, beat) * 60 / safeBpm)
  const endSeconds = Math.min(audioDurationSeconds, Math.max(track.startTimeSeconds, track.endTimeSeconds))
  if (offsetSeconds >= endSeconds) return null
  return { offsetSeconds, durationSeconds: endSeconds - offsetSeconds }
}

export function countInDelaySeconds(countInBeats: number, bpm: number, speed: number) {
  return Math.max(0, countInBeats) * 60 / (Math.max(1, bpm) * Math.max(.01, speed))
}

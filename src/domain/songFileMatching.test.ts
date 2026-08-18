import { describe, expect, it } from 'vitest'
import { songCatalog } from './songCatalog'
import { matchSongFile, normalizeSongFileName } from './songFileMatching'

describe('song file matching', () => {
  it('normalizes download noise and track numbers', () => {
    expect(normalizeSongFileName('01 - Come As You Are (Official Audio).flac')).toBe('come as you are')
  })

  it('matches title and artist in either order', () => {
    expect(matchSongFile('Nirvana - Come As You Are.mp3', songCatalog)?.song.id).toBe('nirvana-come-as-you-are')
    expect(matchSongFile('Harvest - Opeth [Remastered].wav', songCatalog)?.song.id).toBe('opeth-harvest')
  })

  it('uses an explicit catalog choice when supplied', () => {
    expect(matchSongFile('track01.wav', songCatalog, 'dream-theater-pull-me-under')).toMatchObject({ confidence: 'preferred', song: { title: 'Pull Me Under' } })
  })

  it('does not guess from an unrelated generic filename', () => {
    expect(matchSongFile('my recording final.wav', songCatalog)).toBeNull()
  })
})

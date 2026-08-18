import { describe, expect, it } from 'vitest'
import { conflictingSectionIds, resolveSongSection, sectionKindLabel, validateSongSections, type NamedSongSection } from './songSections'

const section = (id: string, startSeconds: number, bars: 2 | 4 | 8 = 2): NamedSongSection => ({ id, name: id, kind: 'riff', startSeconds, bars })

describe('named song sections', () => {
  it('keeps a musical section inside the source duration', () => {
    expect(resolveSongSection(section('outro', 58), 120, 60)).toMatchObject({ startSeconds: 56, endSeconds: 60, bars: 2 })
  })

  it('detects overlaps but accepts touching boundaries', () => {
    expect([...conflictingSectionIds([section('a', 0), section('b', 3)], 120, 20)]).toEqual(['a', 'b'])
    expect([...conflictingSectionIds([section('a', 0), section('b', 4)], 120, 20)]).toEqual([])
  })

  it('validates names and overlap per section', () => {
    const sections = [{ ...section('a', 0), name: ' ' }, section('b', 2)]
    expect(validateSongSections(sections, 120, 20).get('a')).toEqual(['Assegna un nome alla sezione.', 'La sezione si sovrappone a un’altra.'])
    expect(validateSongSections(sections, 120, 20).get('b')).toEqual(['La sezione si sovrappone a un’altra.'])
    expect(sectionKindLabel('chorus')).toBe('Ritornello')
  })
})

import { describe, expect, it } from 'vitest'
import { buildSongSourceLinks, buildTabReferenceLinks } from './songSources'

describe('legal song source links', () => {
  it('encodes artist and title and distinguishes stores from streaming', () => {
    const links = buildSongSourceLinks('Killing in the Name', 'Rage Against the Machine')
    expect(links).toHaveLength(5)
    expect(links.every((link) => link.url.startsWith('https://'))).toBe(true)
    expect(links.filter((link) => link.purpose === 'buy-file').map((link) => link.id)).toEqual(['bandcamp', 'qobuz'])
    expect(links.find((link) => link.purpose === 'tab-reference')).toMatchObject({ id: 'songsterr' })
    expect(links[0].url).toContain('Rage%20Against%20the%20Machine')
  })

  it('offers multiple external tab references without downloading them', () => {
    const links = buildTabReferenceLinks('Killing in the Name', 'Rage Against the Machine')
    expect(links.map((link) => link.id)).toEqual(['songsterr', 'ultimate-guitar', 'musescore', 'soundslice'])
    expect(links.every((link) => link.url.startsWith('https://'))).toBe(true)
    expect(links[1].url).toContain('search_type=title')
  })
})

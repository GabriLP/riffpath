import { describe, expect, it } from 'vitest'
import { buildVerifiedTab, deduplicateAndRankTabs, normalizeMusicXml, type TabCandidate, type TabProvenance } from './tabIntelligence'

const provenance: TabProvenance = { sourceId: 'local', provider: 'local-file', license: null, sourceUrl: null, importedAt: '2026-08-20', confidence: .9 }
const xml = `<?xml version="1.0"?><score-partwise><movement-title>Riff</movement-title><part-list><score-part id="P1"><part-name>Electric Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staff-details><capo>2</capo><staff-tuning line="1"><tuning-step>E</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes><direction><sound tempo="120"/></direction><barline><repeat direction="forward"/></barline><note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><notations><technical><string>1</string><fret>0</fret><hammer-on type="start"/></technical></notations></note><note><chord/><pitch><step>B</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><notations><technical><string>2</string><fret>0</fret></technical></notations></note></measure></part></score-partwise>`

const candidate = (id: string, fingerprint: string, identityConfidence: number): TabCandidate => ({ id, provider: id, artist: 'Band', title: 'Song', versionKind: 'studio', guitarTracks: 1, tuning: [64, 59, 55, 50, 45, 40], difficulty: 2, semanticFormat: 'musicxml', accessMode: 'local-file', sourceUrl: '', license: null, sourceFingerprint: fingerprint, identityConfidence, coverage: .9, timingQuality: .9, providerIndependence: .9 })

describe('TabDocument and verified consensus', () => {
  it('preserves capo, chords, repeats, meter and technique semantics', () => {
    const document = normalizeMusicXml(xml, provenance)
    expect(document.tracks[0]).toMatchObject({ capo: 2 })
    expect(document.tracks[0].notes).toHaveLength(2)
    expect(document.tracks[0].notes[0].simultaneousGroup).toBe(document.tracks[0].notes[1].simultaneousGroup)
    expect(document.tracks[0].notes[0].techniques).toContain('hammer-on')
    expect(document.repeats[0].direction).toBe('forward')
  })

  it('deduplicates derivatives and uses confidence-weighted fingering', () => {
    const ranked = deduplicateAndRankTabs([candidate('weak-copy', 'same', .5), candidate('strong-copy', 'same', .95), candidate('independent', 'other', .8)])
    expect(ranked.map((item) => item.id)).toEqual(['strong-copy', 'independent'])
    const base = normalizeMusicXml(xml, provenance); const other = structuredClone(base); other.id = 'other'; other.sourceFingerprint = 'other'; other.tracks[0].notes[0].string = 2; other.tracks[0].notes[0].fret = 5
    const verified = buildVerifiedTab([{ document: base, candidate: candidate('primary', 'one', .95) }, { document: other, candidate: candidate('other', 'two', .35) }])
    expect(verified.tracks[0].notes[0].string).toBe(1)
    expect(verified.tracks[0].notes[0].decisionSources).toContain('primary')
  })
})

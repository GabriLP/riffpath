import { describe, expect, it } from 'vitest'
import { buildStorageInventory } from './storageInventory'
import { starterLesson } from './lesson'

const audio = (id: string, sizeBytes: number) => ({ id, sizeBytes, name: `${id}.wav`, mimeType: 'audio/wav', savedAt: 1 })
const lesson = (id: string, audioId: string) => ({
  lesson: { ...starterLesson, id, title: id, backingTrack: { audioId, sourceName: 'song.wav', kind: 'original' as const, startTimeSeconds: 0, endTimeSeconds: 4 } },
  savedAt: 1,
})

describe('local storage inventory', () => {
  it('groups several missions under one shared audio project', () => {
    const inventory = buildStorageInventory([audio('shared', 1_000)], [lesson('intro', 'shared'), lesson('chorus', 'shared')])
    expect(inventory.projects[0]).toMatchObject({ orphan: false, lessons: [{ id: 'intro' }, { id: 'chorus' }] })
    expect(inventory.totalAudioBytes).toBe(1_000)
  })

  it('separates safe-to-delete orphans from missing references', () => {
    const inventory = buildStorageInventory([audio('used', 2_000), audio('orphan', 500)], [lesson('mission', 'used'), lesson('broken', 'missing')])
    expect(inventory.orphanIds).toEqual(['orphan'])
    expect(inventory.reclaimableBytes).toBe(500)
    expect(inventory.missingAudioIds).toEqual(['missing'])
  })
})

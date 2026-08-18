import { useEffect, useState } from 'react'
import { loadBackingAudio } from './backingAudioStore'

export type BackingAudioState = {
  status: 'none' | 'loading' | 'ready' | 'missing' | 'error'
  bytes: ArrayBuffer | null
}

export function useBackingAudio(audioId?: string) {
  const [state, setState] = useState<BackingAudioState>({ status: 'none', bytes: null })

  useEffect(() => {
    let active = true
    if (!audioId) {
      setState({ status: 'none', bytes: null })
      return () => { active = false }
    }
    setState({ status: 'loading', bytes: null })
    loadBackingAudio(audioId).then((bytes) => {
      if (active) setState(bytes ? { status: 'ready', bytes } : { status: 'missing', bytes: null })
    }).catch(() => {
      if (active) setState({ status: 'error', bytes: null })
    })
    return () => { active = false }
  }, [audioId])

  return state
}

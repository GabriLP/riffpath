/// <reference lib="webworker" />

import {
  BasicPitch,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
  outputToNotesPoly,
} from '@spotify/basic-pitch'
import * as tf from '@tensorflow/tfjs'

type TranscribeRequest = {
  samples: Float32Array
  modelUrl: string
}

self.onmessage = async (event: MessageEvent<TranscribeRequest>) => {
  const { samples, modelUrl } = event.data
  try {
    await tf.setBackend('cpu')
    await tf.ready()
    const frames: number[][] = []
    const onsets: number[][] = []
    const contours: number[][] = []
    const model = new BasicPitch(modelUrl)

    await model.evaluateModel(
      samples,
      (newFrames, newOnsets, newContours) => {
        frames.push(...newFrames)
        onsets.push(...newOnsets)
        contours.push(...newContours)
      },
      (progress) => self.postMessage({ type: 'progress', progress }),
    )

    const frameNotes = outputToNotesPoly(
      frames,
      onsets,
      0.35,
      0.25,
      5,
      true,
      1_400,
      70,
      true,
    )
    const notes = noteFramesToTime(addPitchBendsToNoteEvents(contours, frameNotes))
    self.postMessage({ type: 'complete', notes })
  } catch (error) {
    self.postMessage({
      type: 'error',
      error: error instanceof Error ? error.message : 'Trascrizione non riuscita',
    })
  }
}

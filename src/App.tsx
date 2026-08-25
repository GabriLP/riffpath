import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines, BarChart3, BookOpen, Cable, Flame, Gauge, Guitar, Languages, Library, Music2, Pause, Play,
  Repeat2, RotateCcw, Settings2, SlidersHorizontal, Sparkles, Target, Trophy, Upload, Volume2,
} from 'lucide-react'
import { classifyTiming, activeNoteIndex, type TimingResult } from './audio/practiceClock'
import { midiToFrequency, midiToNote, type PitchReading } from './audio/pitch'
import { useGuitarInput } from './audio/useGuitarInput'
import { usePracticeClock, type FrameRateMode } from './audio/usePracticeClock'
import { useBackingAudio } from './audio/useBackingAudio'
import { deleteBackingAudio } from './audio/backingAudioStore'
import { useSongAnalysis } from './analysis/useSongAnalysis'
import { Fretboard } from './components/Fretboard'
import { CalibrationStudio } from './components/CalibrationStudio'
import { HardwareCalibrationStudio } from './components/HardwareCalibrationStudio'
import { ImportStudio } from './components/ImportStudio'
import { LearningPath } from './components/LearningPath'
import { LessonStudio } from './components/LessonStudio'
import { LiveInput } from './components/LiveInput'
import { NextAction } from './components/NextAction'
import { NoteHighway } from './components/NoteHighway'
import { SessionReport } from './components/SessionReport'
import { SongLibrary } from './components/SongLibrary'
import { SongWorkspace } from './components/SongWorkspace'
import { StorageStudio } from './components/StorageStudio'
import { Tablature } from './components/Tablature'
import { TodayPanel } from './components/TodayPanel'
import { TunerStudio } from './components/TunerStudio'
import { ToneStudio } from './components/ToneStudio'
import { buildCoachPlan } from './domain/coachEngine'
import { chordRequirements, isChordTarget, roleLabel } from './domain/chord'
import { curriculum, hasMasteredUnit, masteryChecks, nextUnit, type CurriculumUnit } from './domain/curriculum'
import { starterLesson, totalBeats, type Lesson, type LessonNote } from './domain/lesson'
import { guidedLessonForUnit, type GuidedLesson } from './domain/lessonContent'
import { matchPlayedChord, matchPlayedNote } from './domain/noteMatcher'
import { idealArticulationEvent } from './domain/articulation'
import { attachArticulationToAttempts, buildSessionReport, performanceAccuracy, type NoteAttempt, type SessionReportData } from './domain/sessionAnalytics'
import { measureExerciseTiming } from './domain/timingMeasurement'
import { calibrationFromLoopback, readHardwareLoopback, saveHardwareLoopback, type HardwareLoopbackCalibration } from './domain/hardwareLoopback'
import { deletePersonalLesson, isBackingAudioReferenced, readPersonalLessons, savePersonalLessons } from './domain/personalLessons'
import { buildWeakSpotDrill, finalizeRemediationReport, isFullCurriculumAttempt } from './domain/remediation'
import { buildSongProjects, nextSongSection, personalCoachCue, readSongPractice, saveSongPractice } from './domain/songPractice'
import { songCatalog } from './domain/songCatalog'
import { matchSongFile } from './domain/songFileMatching'
import { createValidationSession, snapshotInputDiagnostics, ValidationTelemetryRecorder } from './domain/validationTelemetry'
import { saveValidationSession } from './domain/validationTelemetryStore'
import { updateSpeedLadder, type SpeedLadderState } from './domain/repertoirePassport'

type PracticeMode = 'guide' | 'slow' | 'listen' | 'memory'

export function App() {
  const guitarInput = useGuitarInput()
  const songAnalysis = useSongAnalysis()
  const [lesson, setLesson] = useState<Lesson>(starterLesson)
  const [mode, setMode] = useState<PracticeMode>('guide')
  const [speed, setSpeed] = useState(80)
  const [loop, setLoop] = useState({ enabled: false, start: 0, end: 4 })
  const [frameRate, setFrameRate] = useState<FrameRateMode>(() => (localStorage.getItem('riffpath-fps') as FrameRateMode) || 'native')
  const [calibrationMs, setCalibrationMs] = useState(() => Number(localStorage.getItem('riffpath-calibration-ms') ?? 0))
  const [metronome, setMetronome] = useState(true)
  const [backingEnabled, setBackingEnabled] = useState(true)
  const [backingVolume, setBackingVolume] = useState(() => Number(localStorage.getItem('riffpath-backing-volume') ?? .55))
  const [hitIds, setHitIds] = useState<Set<string>>(() => new Set())
  const [streak, setStreak] = useState(0)
  const [xp, setXp] = useState(() => Number(localStorage.getItem('riffpath-xp') ?? 140))
  const [timing, setTiming] = useState<TimingResult | null>(null)
  const [chordFeedback, setChordFeedback] = useState<string | null>(null)
  const [teacherCue, setTeacherCue] = useState<string | null>(null)
  const [simulatedReading, setSimulatedReading] = useState<PitchReading | null>(null)
  const [simulatedArticulation, setSimulatedArticulation] = useState<ReturnType<typeof idealArticulationEvent> | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importTargetSongId, setImportTargetSongId] = useState<string | null>(null)
  const [pathOpen, setPathOpen] = useState(false)
  const [calibrationOpen, setCalibrationOpen] = useState(false)
  const [hardwareCalibrationOpen, setHardwareCalibrationOpen] = useState(false)
  const [hardwareCalibration, setHardwareCalibration] = useState<HardwareLoopbackCalibration | null>(() => readHardwareLoopback())
  const [tunerOpen, setTunerOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [todayOpen, setTodayOpen] = useState(false)
  const [toneOpen, setToneOpen] = useState(false)
  const [songWorkspaceOpen, setSongWorkspaceOpen] = useState(false)
  const [guidedLesson, setGuidedLesson] = useState<GuidedLesson | null>(null)
  const [coachPracticeLesson, setCoachPracticeLesson] = useState<Lesson | null>(null)
  const [attempts, setAttempts] = useState<NoteAttempt[]>([])
  const [sessionReport, setSessionReport] = useState<SessionReportData | null>(() => readStoredReport())
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set(readStoredArray('riffpath-completed-lessons')))
  const [personalLessons, setPersonalLessons] = useState(() => readPersonalLessons(localStorage))
  const [personalDrill, setPersonalDrill] = useState<Lesson | null>(null)
  const [personalSourceLesson, setPersonalSourceLesson] = useState<Lesson | null>(null)
  const consumedNoteIds = useRef(new Set<string>())
  const attemptsRef = useRef<NoteAttempt[]>([])
  const latestArticulationId = useRef('')
  const lastWrongReading = useRef(0)
  const lastWrongChordReading = useRef(0)
  const lastExtraReading = useRef(0)
  const completionHandled = useRef(false)
  const validationRecorderRef = useRef<ValidationTelemetryRecorder | null>(null)
  const backingAudio = useBackingAudio(lesson.backingTrack?.audioId)

  useEffect(() => {
    if (!window.riffPath?.importLegacyProfile || localStorage.getItem('riffpath-sqlite-migrated-v1') === '1') return
    const snapshot = Object.fromEntries(Object.keys(localStorage).filter((key) => key.startsWith('riffpath-')).map((key) => [key, localStorage.getItem(key) || '']))
    void window.riffPath.importLegacyProfile(snapshot).then(() => localStorage.setItem('riffpath-sqlite-migrated-v1', '1')).catch(() => { /* Legacy storage remains authoritative until a verified migration succeeds. */ })
  }, [])

  useEffect(() => {
    guitarInput.setTunerEnabled(tunerOpen)
    return () => guitarInput.setTunerEnabled(false)
  }, [guitarInput.setTunerEnabled, tunerOpen])

  const clock = usePracticeClock({
    bpm: lesson.bpm,
    speed: speed / 100,
    durationBeats: totalBeats(lesson),
    loop,
    countInBeats: lesson.backingTrack ? 0 : 4,
    frameRate,
    metronome,
    referenceEnabled: mode === 'listen',
    referenceNotes: lesson.notes,
    backingTrack: lesson.backingTrack,
    backingAudioBytes: backingAudio.bytes,
    backingEnabled,
    backingVolume,
    outputDeviceId: guitarInput.selectedOutputDeviceId,
    performanceProfile: guitarInput.performanceProfile,
  })
  const currentBeat = Math.max(0, clock.snapshot.beat)
  const activeIndex = useMemo(
    () => activeNoteIndex(lesson.notes.map((note) => note.beat), currentBeat),
    [currentBeat, lesson.notes],
  )
  const target = lesson.notes[activeIndex]
  const currentUnit = curriculum.find((unit) => unit.lesson.id === lesson.id || unit.id === lesson.adaptation?.sourceUnitId) ?? null
  const coachPlan = useMemo(() => buildCoachPlan(completedIds, readStoredReports()), [completedIds, sessionReport])
  const songProjects = useMemo(() => buildSongProjects(personalLessons, readStoredReports()), [personalLessons, sessionReport])
  const personalCue = useMemo(() => personalCoachCue(lesson, readStoredReports()), [lesson, sessionReport])
  const reading = simulatedReading ?? guitarInput.reading
  const articulation = guitarInput.status === 'listening'
    ? guitarInput.articulation
    : simulatedArticulation ?? guitarInput.articulation
  const accuracy = performanceAccuracy(lesson.notes.length, hitIds.size, attempts)
  const progress = Math.min(100, Math.max(0, (currentBeat / totalBeats(lesson)) * 100))
  const masteredExerciseRepeats = useMemo(() => readStoredReports().filter((report) => report.lessonId === lesson.id && report.accuracy >= 85 && report.timingAverageMs <= 130).length, [lesson.id, sessionReport])
  const isRunning = clock.snapshot.phase === 'playing' || clock.snapshot.phase === 'count-in'
  // Output latency belongs in the exercise model only when an audible
  // reference is actually reaching the player. With a visual-only exercise,
  // subtracting it would manufacture an early/late correction.
  const audibleReference = metronome || mode === 'listen' || Boolean(
    lesson.backingTrack && backingEnabled && ['preparing', 'scheduled', 'playing'].includes(clock.backingStatus),
  )
  const referenceOutputLatencyMs = audibleReference ? clock.snapshot.outputLatencyMs : 0
  // Loopback is measured with ASIO output, while lesson references currently
  // use Web Audio. Reuse only the measured Scarlett input leg and combine it
  // with the latency of the output clock that actually produced the cue.
  const verifiedHardwareOffsetMs = hardwareCalibration
    && hardwareCalibration.driver === guitarInput.selectedAsioDriver
    && hardwareCalibration.inputChannel === guitarInput.diagnostics.activeInputChannel
    && hardwareCalibration.inputLatencyMs !== null
    && audibleReference
    ? hardwareCalibration.inputLatencyMs + referenceOutputLatencyMs
    : null
  const masteryDescription = currentUnit
    ? `${currentUnit.targetAccuracy}% precisione · timing medio ≤ ${currentUnit.targetTimingMs} ms${currentUnit.articulationTarget ? ` · ${currentUnit.articulationTarget.targetAccuracy}% ${currentUnit.articulationTarget.label}` : ''}`
    : personalCue.target
  const reportMastery = currentUnit && sessionReport && !sessionReport.adaptationKind
    ? { checks: masteryChecks(currentUnit, sessionReport), targetAccuracy: currentUnit.targetAccuracy, targetTimingMs: currentUnit.targetTimingMs, articulationLabel: currentUnit.articulationTarget?.label, articulationTarget: currentUnit.articulationTarget?.targetAccuracy }
    : undefined

  useEffect(() => guitarInput.subscribeTelemetry((frame) => {
    validationRecorderRef.current?.recordFrame(frame)
  }), [guitarInput.subscribeTelemetry])

  const beginValidationCapture = useCallback(() => {
    if (validationRecorderRef.current) return
    validationRecorderRef.current = new ValidationTelemetryRecorder(createValidationSession({
      lesson,
      speedPercent: speed,
      mode,
      calibrationMs,
      playback: {
        loopEnabled: loop.enabled,
        loopStartBeat: loop.start,
        loopEndBeat: loop.end,
        metronome,
        backingEnabled,
      },
      audio: snapshotInputDiagnostics({
        status: guitarInput.status,
        diagnostics: guitarInput.diagnostics,
        sourceMode: guitarInput.inputSourceMode,
        selectedInputDeviceId: guitarInput.selectedDeviceId,
        selectedOutputDeviceId: guitarInput.selectedOutputDeviceId,
        asioDriver: guitarInput.selectedAsioDriver,
      }),
    }))
  }, [backingEnabled, calibrationMs, guitarInput.diagnostics, guitarInput.inputSourceMode, guitarInput.selectedAsioDriver, guitarInput.selectedDeviceId, guitarInput.selectedOutputDeviceId, guitarInput.status, lesson, loop.enabled, loop.end, loop.start, metronome, mode, speed])

  const finishValidationCapture = useCallback((status: 'completed' | 'cancelled' | 'interrupted') => {
    const recorder = validationRecorderRef.current
    if (!recorder) return
    recorder.recordAttempts(attemptsRef.current)
    recorder.updateAudio(snapshotInputDiagnostics({
      status: guitarInput.status,
      diagnostics: guitarInput.diagnostics,
      sourceMode: guitarInput.inputSourceMode,
      selectedInputDeviceId: guitarInput.selectedDeviceId,
      selectedOutputDeviceId: guitarInput.selectedOutputDeviceId,
      asioDriver: guitarInput.selectedAsioDriver,
    }))
    const session = recorder.finish(status)
    validationRecorderRef.current = null
    void saveValidationSession(session)
  }, [guitarInput.diagnostics, guitarInput.inputSourceMode, guitarInput.selectedAsioDriver, guitarInput.selectedDeviceId, guitarInput.selectedOutputDeviceId, guitarInput.status])

  useEffect(() => {
    if (clock.snapshot.phase === 'count-in' || clock.snapshot.phase === 'playing') beginValidationCapture()
  }, [beginValidationCapture, clock.snapshot.phase])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const recorder = validationRecorderRef.current
      if (!recorder) return
      recorder.recordAttempts(attemptsRef.current)
      void saveValidationSession(recorder.value)
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => setChordFeedback(null), [target.id])

  const commitAttempts = useCallback((updater: (previous: NoteAttempt[]) => NoteAttempt[]) => {
    setAttempts((previous) => {
      const next = updater(previous)
      attemptsRef.current = next
      validationRecorderRef.current?.recordAttempts(next)
      return next
    })
  }, [])

  const scoreTarget = useCallback((result: TimingResult, note: LessonNote, playedMidi = note.midi, capturedAtPerformanceMs = performance.now(), noteArticulation?: ReturnType<typeof idealArticulationEvent>, rawDeltaMs = result.deltaMs, hardwareOffsetMs = 0) => {
    if (consumedNoteIds.current.has(note.id)) return
    setTiming(result)
    setTeacherCue(Math.abs(result.deltaMs) <= 100
      ? 'Bene: attacco centrato. Mantieni lo stesso gesto.'
      : result.deltaMs < 0
        ? `Sei in anticipo di ${Math.abs(Math.round(result.deltaMs))} ms: aspetta il click.`
        : `Sei in ritardo di ${Math.round(result.deltaMs)} ms: prepara dito e plettro prima del click.`)
    commitAttempts((previous) => [...previous, { noteId: note.id, expectedMidi: note.midi, playedMidi, deltaMs: result.deltaMs, rawDeltaMs, hardwareOffsetMs, correctPitch: true, capturedAtPerformanceMs, articulation: noteArticulation }])
    if (Math.abs(result.deltaMs) > 420) {
      setStreak(0)
      return
    }
    consumedNoteIds.current.add(note.id)
    setHitIds((previous) => new Set(previous).add(note.id))
    setStreak((previous) => previous + 1)
    setXp((previous) => {
      const next = previous + Math.max(1, Math.round(12 * result.score / (1 + masteredExerciseRepeats * .65)))
      localStorage.setItem('riffpath-xp', String(next))
      return next
    })
  }, [commitAttempts, masteredExerciseRepeats])

  useEffect(() => {
    if (!reading?.onset || reading.confidence <= 0.7 || clock.getSnapshot().phase !== 'playing') return
    if (mode === 'listen') return
    const captureTime = reading.capturedAtPerformanceMs ?? reading.detectedAtMs ?? performance.now()
    const capturedBeat = clock.getBeatAtPerformanceTime(captureTime)
    const match = matchPlayedNote({
      notes: lesson.notes,
      playedMidi: reading.midi,
      beat: capturedBeat,
      bpm: lesson.bpm,
      speed: speed / 100,
      consumedIds: consumedNoteIds.current,
    })
    if (!match) {
      if (isChordTarget(target)) return
      const readingKey = reading.detectedAtMs ?? captureTime
      if (readingKey !== lastExtraReading.current) {
        lastExtraReading.current = readingKey
        setStreak(0)
        setTeacherCue('Attacco fuori bersaglio: riduci la pennata e controlla le corde vicine.')
        commitAttempts((previous) => [...previous, { noteId: null, expectedMidi: null, playedMidi: reading.midi, deltaMs: null, correctPitch: false, kind: 'extra', capturedAtPerformanceMs: captureTime }])
      }
      return
    }
    if (!match.correctPitch) {
      setStreak(0)
      const readingKey = reading.detectedAtMs ?? 0
      if (readingKey !== lastWrongReading.current) {
        lastWrongReading.current = readingKey
        commitAttempts((previous) => [...previous, { noteId: match.note.id, expectedMidi: match.note.midi, playedMidi: reading.midi, deltaMs: match.deltaMs, correctPitch: false, capturedAtPerformanceMs: captureTime }])
      }
      const distance = Math.abs(reading.midi - match.note.midi)
      setTeacherCue(distance <= 2
        ? `${midiToNote(reading.midi)} invece di ${match.note.name}: probabilmente sei su un tasto vicino. Controlla corda ${match.note.string}, tasto ${match.note.fret}.`
        : `${midiToNote(reading.midi)} invece di ${match.note.name}. Torna a corda ${match.note.string}, tasto ${match.note.fret}, poi riparti.`)
      return
    }
    const timingMeasurement = measureExerciseTiming(match.deltaMs, guitarInput.diagnostics.deviceLatencyMs, referenceOutputLatencyMs, verifiedHardwareOffsetMs)
    scoreTarget(classifyTiming(timingMeasurement.effectiveDeltaMs, mode === 'memory' ? 70 : 100), match.note, reading.midi, captureTime, undefined, timingMeasurement.rawDeltaMs, timingMeasurement.hardwareOffsetMs)
  }, [clock.getBeatAtPerformanceTime, commitAttempts, guitarInput.diagnostics.deviceLatencyMs, lesson.bpm, lesson.notes, mode, reading?.capturedAtPerformanceMs, reading?.detectedAtMs, reading?.midi, reading?.onset, reading?.confidence, referenceOutputLatencyMs, scoreTarget, speed, target, verifiedHardwareOffsetMs])

  useEffect(() => {
    const chord = guitarInput.chordReading
    if (!chord?.onset || clock.getSnapshot().phase !== 'playing' || mode === 'listen') return
    const captureTime = chord.capturedAtPerformanceMs ?? performance.now()
    const match = matchPlayedChord({
      notes: lesson.notes,
      playedMidis: chord.pitches.map((pitch) => pitch.midi),
      beat: clock.getBeatAtPerformanceTime(captureTime),
      bpm: lesson.bpm,
      speed: speed / 100,
      consumedIds: consumedNoteIds.current,
    })
    if (!match) return
    if (!match.correctPitch) {
      setStreak(0)
      const requirements = chordRequirements(match.note, chord.pitches.map((pitch) => pitch.midi))
      const missingRequirements = requirements.filter((requirement) => !requirement.present)
      const missing = missingRequirements[0]
      setChordFeedback(missing ? `Manca la ${roleLabel(missing.role)}` : 'Forma incompleta')
      setTeacherCue(missing ? `Accordo incompleto: isola la ${roleLabel(missing.role)}, controlla ogni corda e poi esegui il colpo completo.` : 'Accordo incompleto: arpeggia lentamente la forma per trovare la corda che non suona.')
      if (captureTime !== lastWrongChordReading.current) {
        lastWrongChordReading.current = captureTime
        commitAttempts((previous) => [...previous, {
          noteId: match.note.id,
          expectedMidi: match.note.midi,
          playedMidi: chord.pitches[0]?.midi ?? -1,
          playedMidis: chord.pitches.map((pitch) => pitch.midi),
          missingRoles: missingRequirements.map((requirement) => requirement.role),
          deltaMs: match.deltaMs,
          correctPitch: false,
          capturedAtPerformanceMs: captureTime,
        }])
      }
      return
    }
    setChordFeedback('Forma completa')
    const timingMeasurement = measureExerciseTiming(match.deltaMs, guitarInput.diagnostics.deviceLatencyMs, referenceOutputLatencyMs, verifiedHardwareOffsetMs)
    scoreTarget(classifyTiming(timingMeasurement.effectiveDeltaMs, mode === 'memory' ? 70 : 100), match.note, match.note.midi, captureTime, undefined, timingMeasurement.rawDeltaMs, timingMeasurement.hardwareOffsetMs)
  }, [clock.getBeatAtPerformanceTime, commitAttempts, guitarInput.chordReading, guitarInput.diagnostics.deviceLatencyMs, lesson.bpm, lesson.notes, mode, referenceOutputLatencyMs, scoreTarget, speed, verifiedHardwareOffsetMs])

  useEffect(() => {
    if (!articulation || latestArticulationId.current === articulation.id) return
    latestArticulationId.current = articulation.id
    commitAttempts((previous) => attachArticulationToAttempts(previous, articulation))
  }, [articulation, commitAttempts])

  useEffect(() => {
    if (clock.snapshot.phase !== 'complete' || completionHandled.current) return
    completionHandled.current = true
    const timeout = window.setTimeout(() => {
      finishValidationCapture('completed')
      const historyBeforeReport = readStoredReports()
      const baseReport = buildSessionReport(lesson, attemptsRef.current, consumedNoteIds.current.size, speed, currentUnit
        ? { targetAccuracy: currentUnit.targetAccuracy, targetTimingMs: currentUnit.targetTimingMs, articulationTarget: currentUnit.articulationTarget }
        : undefined, historyBeforeReport)
      const report = currentUnit ? finalizeRemediationReport(lesson, currentUnit.lesson.id, baseReport) : baseReport
      if (!currentUnit && !lesson.adaptation) setPersonalDrill(buildWeakSpotDrill(lesson, `personal:${lesson.id}`, report.weakNoteIds)?.lesson ?? null)
      setSessionReport(report)
      setReportOpen(true)
      if (!currentUnit) {
        const ladderId = lesson.backingTrack?.audioId || lesson.id
        const ladder = updateSpeedLadder(readSpeedLadder(ladderId), report.accuracy >= 80 && report.timingAverageMs <= 160)
        saveSpeedLadder(ladderId, ladder)
        setSpeed(ladder.step)
      } else setSpeed(report.recommendedSpeed)
      localStorage.setItem('riffpath-last-report', JSON.stringify(report))
      const history = [...historyBeforeReport, report].slice(-100)
      localStorage.setItem('riffpath-session-history', JSON.stringify(history))
      if (currentUnit && isFullCurriculumAttempt(lesson) && hasMasteredUnit(currentUnit, report)) {
        setCompletedIds((previous) => {
          const next = new Set(previous).add(currentUnit.id)
          localStorage.setItem('riffpath-completed-lessons', JSON.stringify([...next]))
          return next
        })
      }
    }, 300)
    return () => window.clearTimeout(timeout)
  }, [clock.snapshot.phase, currentUnit, finishValidationCapture, lesson, speed])

  const reset = useCallback(() => {
    finishValidationCapture('cancelled')
    clock.reset()
    setHitIds(new Set())
    setStreak(0)
    setTiming(null)
    setChordFeedback(null)
    setTeacherCue(null)
    setSimulatedReading(null)
    setSimulatedArticulation(null)
    setAttempts([])
    attemptsRef.current = []
    consumedNoteIds.current = new Set()
    latestArticulationId.current = ''
    lastWrongReading.current = 0
    lastWrongChordReading.current = 0
    lastExtraReading.current = 0
    completionHandled.current = false
  }, [clock.reset, finishValidationCapture])

  const simulateCorrectNote = useCallback(() => {
    const capturedAtPerformanceMs = performance.now()
    const simulatedEvent = idealArticulationEvent(currentUnit?.articulationTarget, target.midi, capturedAtPerformanceMs)
    const fake: PitchReading = {
      midi: target.midi, note: midiToNote(target.midi), frequency: midiToFrequency(target.midi),
      cents: 0, confidence: 1, level: 0.4, onset: true, detectedAtMs: capturedAtPerformanceMs,
    }
    setSimulatedReading(fake)
    setSimulatedArticulation(simulatedEvent)
    if (isChordTarget(target)) setChordFeedback('Forma completa')
    scoreTarget(classifyTiming(0), target, target.midi, capturedAtPerformanceMs, simulatedEvent)
    window.setTimeout(() => setSimulatedReading(null), 520)
  }, [currentUnit?.articulationTarget, scoreTarget, target])

  const changeMode = (next: PracticeMode) => {
    setMode(next)
    if (next === 'slow') setSpeed(60)
    if (next === 'listen') setSpeed(80)
    setTiming(null)
  }

  const setMeasureLoop = () => {
    const start = Math.floor(currentBeat / 4) * 4
    setLoop({ enabled: !loop.enabled, start, end: Math.min(totalBeats(lesson), start + 4) })
  }

  const startImportedLessons = useCallback(async (nextLessons: Lesson[]) => {
    if (!nextLessons.length) return
    let storedLessons = nextLessons
    const backingTrack = nextLessons.find((item) => item.backingTrack)?.backingTrack
    if (backingTrack) {
      const backing = await songAnalysis.persistBackingAudio(backingTrack.audioId)
      storedLessons = nextLessons.map((item) => item.backingTrack
        ? { ...item, backingTrack: { ...item.backingTrack, ...backing } }
        : item)
    }
    setPersonalLessons(savePersonalLessons(localStorage, storedLessons))
    setLesson(storedLessons[0])
    setSpeed(100)
    setMetronome(false)
    setBackingEnabled(true)
    setLoop({ enabled: false, start: 0, end: Math.min(4, totalBeats(storedLessons[0])) })
    if (storedLessons[0].tone) guitarInput.setTonePreset(storedLessons[0].tone.preset)
    reset()
    setImportOpen(false)
  }, [guitarInput.setTonePreset, reset, songAnalysis.persistBackingAudio])

  const openPersonalLesson = useCallback((nextLesson: Lesson) => {
    const practice = readSongPractice(localStorage, nextLesson.id)
    setLesson(nextLesson)
    setSpeed(practice.speed)
    setMetronome(false)
    setBackingEnabled(true)
    setLoop({ enabled: practice.loopEnabled, start: practice.loopStart, end: Math.min(totalBeats(nextLesson), practice.loopEnd) })
    setPersonalDrill(null)
    setPersonalSourceLesson(null)
    if (nextLesson.tone) guitarInput.setTonePreset(nextLesson.tone.preset)
    reset()
    setLibraryOpen(false)
    setSongWorkspaceOpen(false)
  }, [guitarInput.setTonePreset, reset])

  useEffect(() => {
    if (!lesson.backingTrack) return
    saveSongPractice(localStorage, lesson.id, { speed, loopStart: loop.start, loopEnd: loop.end, loopEnabled: loop.enabled })
  }, [lesson.backingTrack, lesson.id, loop.enabled, loop.end, loop.start, speed])

  const removePersonalLesson = useCallback(async (lessonId: string) => {
    const backingId = personalLessons.find((item) => item.lesson.id === lessonId)?.lesson.backingTrack?.audioId
    const remaining = deletePersonalLesson(localStorage, lessonId)
    setPersonalLessons(remaining)
    if (backingId && !isBackingAudioReferenced(remaining, backingId)) await deleteBackingAudio(backingId)
  }, [personalLessons])

  const beginCurriculumPractice = useCallback((unit: CurriculumUnit) => {
    setCoachPracticeLesson(null)
    setLesson(unit.lesson)
    reset()
    setPathOpen(false)
  }, [reset])

  const selectCurriculumUnit = useCallback((unit: CurriculumUnit) => {
    setCoachPracticeLesson(null)
    const guide = guidedLessonForUnit(unit.id)
    if (guide) {
      setPathOpen(false)
      setGuidedLesson(guide)
      return
    }
    beginCurriculumPractice(unit)
  }, [beginCurriculumPractice])

  const startGuidedPractice = useCallback(() => {
    if (!guidedLesson) return
    if (coachPracticeLesson) {
      setLesson(coachPracticeLesson)
      reset()
      setCoachPracticeLesson(null)
      setGuidedLesson(null)
      return
    }
    const unit = curriculum.find((candidate) => candidate.id === guidedLesson.curriculumUnitId)
    if (unit) beginCurriculumPractice(unit)
    setGuidedLesson(null)
  }, [beginCurriculumPractice, coachPracticeLesson, guidedLesson, reset])

  const retryFromReport = () => {
    if (sessionReport) {
      const prescription = sessionReport.teacherAssessment?.prescription
      setSpeed(prescription?.speed ?? sessionReport.recommendedSpeed)
      if (prescription) setMode(prescription.mode)
      if (prescription?.loop) setLoop({ enabled: true, ...prescription.loop })
    }
    reset()
    setReportOpen(false)
  }

  const continueFromReport = () => {
    if (!currentUnit) {
      if (personalDrill) {
        setPersonalSourceLesson(lesson)
        setLesson(personalDrill)
        setPersonalDrill(null)
        reset()
        setReportOpen(false)
        return
      }
      if (lesson.adaptation && personalSourceLesson) {
        const source = personalSourceLesson
        setPersonalSourceLesson(null)
        openPersonalLesson(source)
        setReportOpen(false)
        return
      }
      const next = nextSongSection(songProjects, lesson.id)
      if (next) openPersonalLesson(next)
      setReportOpen(false)
      return
    }
    if (lesson.adaptation) {
      beginCurriculumPractice(currentUnit)
      setReportOpen(false)
      return
    }
    const next = nextUnit(currentUnit.id)
    if (next) selectCurriculumUnit(next)
    setReportOpen(false)
  }

  const saveCalibration = (value: number) => {
    setCalibrationMs(value)
    localStorage.setItem('riffpath-calibration-ms', String(value))
    setCalibrationOpen(false)
  }

  const runHardwareLoopback = useCallback(async (): Promise<AsioLoopbackResult> => {
    if (window.riffPath?.platform !== 'win32' || !window.riffPath.runAsioLoopback) throw new Error('Loopback hardware disponibile solo con ASIO su Windows.')
    const inputChannel = guitarInput.diagnostics.activeInputChannel
    guitarInput.stop()
    return window.riffPath.runAsioLoopback({ driver: guitarInput.selectedAsioDriver, inputChannel, pulses: 8 })
  }, [guitarInput.diagnostics.activeInputChannel, guitarInput.selectedAsioDriver, guitarInput.stop])

  const saveHardwareCalibration = (result: AsioLoopbackResult) => {
    const value = calibrationFromLoopback({ ...result, inputChannel: guitarInput.diagnostics.activeInputChannel })
    if (!value) return
    setHardwareCalibration(value)
    saveHardwareLoopback(value)
  }

  const openLocalImport = (songId?: string) => {
    setImportTargetSongId(songId ?? null)
    setLibraryOpen(false)
    setTodayOpen(false)
    setImportOpen(true)
  }

  const importSongFiles = useCallback(async (files: File[]) => {
    if (!files.length) return { saved: 0, matched: 0, unmatched: 0 }
    if (!window.riffPath) throw new Error('L’archivio permanente è disponibile nell’app Windows.')
    const matches = files.map((file, index) => matchSongFile(file.name, songCatalog, files.length === 1 && index === 0 ? importTargetSongId : null))
    const stored = await window.riffPath.storeSongFiles(files, matches.map((match) => match ? { catalogId: match.song.id, artist: match.song.artist, title: match.song.title } : {}))
    await songAnalysis.loadFile(files[0])
    setImportTargetSongId(null)
    return { saved: stored.length, matched: matches.filter(Boolean).length, unmatched: matches.filter((match) => !match).length }
  }, [importTargetSongId, songAnalysis.loadFile])

  const analyzeCatalogFile = (file: File) => {
    void importSongFiles([file])
    setLibraryOpen(false)
    setTodayOpen(false)
    setImportOpen(true)
  }

  const startCoachLesson = () => {
    const unit = curriculum.find((candidate) => candidate.lesson.id === coachPlan.lessonId)
    if (unit && coachPlan.drill) {
      const guide = guidedLessonForUnit(unit.id)
      setCoachPracticeLesson(coachPlan.drill.lesson)
      if (guide) setGuidedLesson(guide)
      else {
        setLesson(coachPlan.drill.lesson)
        reset()
        setCoachPracticeLesson(null)
      }
    } else if (unit) selectCurriculumUnit(unit)
    setSpeed(coachPlan.targetSpeed)
    setTodayOpen(false)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (importOpen || pathOpen || calibrationOpen || hardwareCalibrationOpen || tunerOpen || toneOpen || storageOpen || reportOpen || libraryOpen || songWorkspaceOpen || todayOpen || guidedLesson || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      if (event.code === 'Space') { event.preventDefault(); clock.toggle() }
      if (event.code === 'Enter') simulateCorrectNote()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [calibrationOpen, clock.toggle, guidedLesson, hardwareCalibrationOpen, importOpen, libraryOpen, pathOpen, reportOpen, simulateCorrectNote, songWorkspaceOpen, storageOpen, todayOpen, toneOpen, tunerOpen])

  return (
    <div className="app-shell">
      <NavRail onSession={() => setTodayOpen(true)} onSongs={() => setSongWorkspaceOpen(true)} onTone={() => setToneOpen(true)} onTuner={() => setTunerOpen(true)} onImport={() => openLocalImport()} onLibrary={() => setLibraryOpen(true)} onPath={() => setPathOpen(true)} onProgress={() => sessionReport ? setReportOpen(true) : setPathOpen(true)} onSetup={() => setStorageOpen(true)} />
      <main className="workspace">
        <header className="topbar">
          <div className="brand-lockup"><span className="brand-mark"><Guitar size={19} /></span><div><strong>RIFFPATH</strong><span>practice system / alpha 49</span></div></div>
          <div className="player-level"><div className="level-copy"><span>Livello {String(coachPlan.level).padStart(2, '0')}</span><strong>{xp} XP</strong></div><div className="xp-track"><i style={{ width: `${Math.min(100, (xp % 250) / 2.5)}%` }} /></div><button className="icon-button" aria-label="Cambia lingua"><Languages size={18} /></button><button className="avatar" aria-label="Profilo giocatore">GP</button></div>
        </header>

        <div className="session-header">
          <div><span className="mission-tag"><Sparkles size={14} /> {currentUnit ? `MISSIONE ${String(currentUnit.order).padStart(2, '0')} · ${currentUnit.concept}` : 'MISSIONE PERSONALE · BRANO IMPORTATO'}</span><h1>{lesson.title}</h1><p>{lesson.subtitle} <span>•</span> {lesson.bpm} BPM <span>•</span> Accordatura standard</p></div>
          <div className="session-stats"><Stat icon={<Target />} value={`${accuracy}%`} label="precisione" /><Stat icon={<Flame />} value={String(streak)} label="serie" accent /><Stat icon={<Gauge />} value={`${clock.snapshot.outputLatencyMs} ms`} label="uscita audio" /></div>
        </div>

        <div className="mode-bar" aria-label="Modalità di pratica">
          <ModeButton active={mode === 'guide'} onClick={() => changeMode('guide')} title="Guida" detail="vedi e suona" />
          <ModeButton active={mode === 'slow'} onClick={() => changeMode('slow')} title="Lento" detail="60% del tempo" />
          <ModeButton active={mode === 'listen'} onClick={() => changeMode('listen')} title="Ascolta" detail="note di riferimento" />
          <ModeButton active={mode === 'memory'} onClick={() => changeMode('memory')} title="Memoria" detail="aiuti ridotti" />
        </div>

        <NextAction note={target} timing={timing} countIn={clock.snapshot.countInRemaining} chordFeedback={chordFeedback} />

        <div className="practice-layout">
          <div className="practice-main">
            <Tablature lesson={lesson} activeIndex={activeIndex} hitIds={hitIds} currentBeat={currentBeat} hidden={mode === 'memory'} subscribe={clock.subscribe} />
            <div className="visual-grid">
              <Fretboard target={target} playedMidi={reading?.midi ?? null} playedMidis={guitarInput.chordReading?.pitches.map((pitch) => pitch.midi) ?? []} timingKind={timing?.kind} onPreview={clock.previewNote} />
              <NoteHighway notes={lesson.notes} activeIndex={activeIndex} currentBeat={currentBeat} lookAheadBeats={mode === 'memory' ? 1 : 4} subscribe={clock.subscribe} />
            </div>
            <div className="transport">
              <button className="transport-icon" onClick={reset} aria-label="Ricomincia"><RotateCcw size={18} /></button>
              <button className="play-button" onClick={clock.toggle}>{isRunning ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}<span>{isRunning ? 'Pausa' : lesson.backingTrack ? currentBeat > 0 ? 'Continua brano' : 'Riproduci brano' : currentBeat > 0 ? 'Continua' : 'Inizia'}</span></button>
              <button className={`transport-icon ${loop.enabled ? 'active' : ''}`} onClick={setMeasureLoop} aria-label="Ripeti battuta"><Repeat2 size={18} /></button>
              <div className="timeline"><div className="timeline-track"><i style={{ width: `${progress}%` }} /><input type="range" min="0" max={totalBeats(lesson)} step=".125" value={currentBeat} onChange={(event) => clock.seek(Number(event.target.value))} aria-label={`Posizione beat ${currentBeat.toFixed(1)}`} /></div><span>beat {currentBeat.toFixed(1)} / {totalBeats(lesson)}</span></div>
              <label className="speed-control"><span>Velocità</span><select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>{Array.from({ length: 13 }, (_, index) => 50 + index * 5).map((value) => <option key={value} value={value}>{value}%</option>)}</select></label>
              <div className="tempo"><Volume2 size={17} /><strong>{Math.round(lesson.bpm * speed / 100)}</strong><span>BPM effettivi</span></div><kbd>SPAZIO</kbd>
              {lesson.backingTrack && <div className={`transport-audio-state is-${clock.backingStatus}`}><i /><span>{clock.backingStatus === 'preparing' ? 'Preparo audio…' : clock.backingStatus === 'scheduled' ? 'Brano in partenza' : clock.backingStatus === 'playing' ? 'Brano in riproduzione' : clock.backingStatus === 'missing' ? 'Audio mancante' : clock.backingStatus === 'error' ? 'Errore audio' : backingAudio.status === 'ready' ? 'Brano pronto' : 'Caricamento brano…'}</span></div>}
            </div>
         </div>

          <div className="practice-side">
            <LiveInput status={guitarInput.status} reading={reading} chordReading={guitarInput.chordReading} articulation={articulation} articulationTarget={currentUnit?.articulationTarget} diagnostics={guitarInput.diagnostics} target={target} devices={guitarInput.devices} selectedDeviceId={guitarInput.selectedDeviceId} onSelectDevice={guitarInput.selectDevice} onStart={guitarInput.start} onStop={guitarInput.stop} onSimulate={simulateCorrectNote} />
            <details className="secondary-tools">
              <summary><Settings2 size={15} /><span><b>COACH E CONTROLLI</b><small>Timing, loop, metronomo e obiettivo</small></span><i>Apri</i></summary>
              <section className="setup-card">
              <span className="eyebrow">TIMING / DISPLAY</span>
              <label><span>Fluidità <b>{clock.snapshot.fps || '—'} FPS</b></span><select value={frameRate} onChange={(event) => { const value = event.target.value as FrameRateMode; setFrameRate(value); localStorage.setItem('riffpath-fps', value) }}><option value="native">Nativa del monitor</option><option value="120">Massimo 120 FPS</option><option value="60">Massimo 60 FPS</option></select></label>
              <label><span>Offset diagnostico <b>non applicato al punteggio</b></span><input type="range" min="-100" max="200" step="5" value={calibrationMs} onChange={(event) => { const value = Number(event.target.value); setCalibrationMs(value); localStorage.setItem('riffpath-calibration-ms', String(value)) }} /></label>
              <label className="check-row"><input type="checkbox" checked={metronome} onChange={(event) => setMetronome(event.target.checked)} /><span>Metronomo audio</span></label>
              {lesson.backingTrack && <div className={`backing-control is-${backingAudio.status}`}>
                <label className="check-row"><input type="checkbox" checked={backingEnabled} disabled={backingAudio.status !== 'ready'} onChange={(event) => setBackingEnabled(event.target.checked)} /><span>{lesson.backingTrack.kind === 'no-guitar' ? 'Backing senza chitarra' : 'Brano originale'} <b>{backingAudio.status === 'ready' ? 'SINCRONO' : backingAudio.status === 'loading' ? 'CARICO…' : 'NON DISPONIBILE'}</b></span></label>
                <label><span>Volume backing <b>{Math.round(backingVolume * 100)}%</b></span><input type="range" min="0" max="1" step="0.05" value={backingVolume} disabled={backingAudio.status !== 'ready'} onChange={(event) => { const value = Number(event.target.value); setBackingVolume(value); localStorage.setItem('riffpath-backing-volume', String(value)) }} /></label>
                {(backingAudio.status === 'missing' || backingAudio.status === 'error') && <small>Audio non trovato: la tablatura resta utilizzabile; reimporta il file per ricreare il progetto completo.</small>}
                {clock.backingError && <small role="alert">{clock.backingError}</small>}
                <div className="ab-loop-control"><span>LOOP A–B</span><label>A <input type="number" min="0" max={totalBeats(lesson) - .25} step=".25" value={loop.start} onChange={(event) => setLoop((previous) => ({ ...previous, start: Math.min(Number(event.target.value), previous.end - .25) }))} /></label><label>B <input type="number" min=".25" max={totalBeats(lesson)} step=".25" value={loop.end} onChange={(event) => setLoop((previous) => ({ ...previous, end: Math.max(Number(event.target.value), previous.start + .25) }))} /></label><button className={loop.enabled ? 'active' : ''} onClick={() => setLoop((previous) => ({ ...previous, enabled: !previous.enabled }))}>{loop.enabled ? 'ATTIVO' : 'ATTIVA'}</button></div>
                <div className={`audio-sync-health ${Math.abs(clock.snapshot.clockDriftMs) > 8 ? 'warning' : ''}`}><span>{clock.snapshot.backingMode === 'pitch-locked' ? 'PITCH LOCK · TONALITÀ INVARIATA' : 'VELOCITÀ NATIVA'}</span><b>drift {clock.snapshot.clockDriftMs > 0 ? '+' : ''}{clock.snapshot.clockDriftMs.toFixed(1)} ms</b></div>
              </div>}
              <button className="calibration-launch" onClick={() => setCalibrationOpen(true)}><Gauge size={15} /> Calibrazione guidata</button>
              <button className="calibration-launch" onClick={() => setHardwareCalibrationOpen(true)}><Cable size={15} /> {hardwareCalibration ? `Loopback: ${hardwareCalibration.offsetMs.toFixed(1)} ms` : 'Calibrazione hardware'}</button>
              <button className="calibration-launch" onClick={() => setTunerOpen(true)}><AudioLines size={15} /> Accordatore preciso</button>
              <button className="calibration-launch tone-launch" onClick={() => setToneOpen(true)}><SlidersHorizontal size={15} /> Suono: {guitarInput.tonePreset} {guitarInput.monitoringEnabled ? '· ON' : '· OFF'}</button>
              <p>Il punteggio usa esclusivamente il timestamp dell’attacco dry catturato dalla Scarlett rispetto al beat previsto. L’offset qui sopra resta solo nei dati diagnostici e non altera gli esercizi.</p>
            </section>
            <section className="coach-card"><span className="eyebrow">COACH · MISSIONE ATTIVA</span><div className="coach-title"><span>{String(currentUnit?.order ?? '—').padStart(2, '0')}</span><h2>{currentUnit?.skill ?? personalCue.title}</h2></div><p>{currentUnit?.coachTip ?? personalCue.tip}</p>{teacherCue && <div className="teacher-live-cue" role="status"><Sparkles size={15} /><div><span>INDICAZIONE LIVE</span><strong>{teacherCue}</strong></div></div>}{!currentUnit && personalCue.suggestedLoop && <button className="coach-loop-action" onClick={() => setLoop({ enabled: true, ...personalCue.suggestedLoop! })}><Repeat2 /> Isola automaticamente i beat {personalCue.suggestedLoop.start}–{personalCue.suggestedLoop.end}</button>}<div className="lesson-goal"><Trophy size={18} /><div><span>Criterio di padronanza</span><strong>{masteryDescription}</strong></div></div></section>
             </details>
           </div>
         </div>
       </main>
      {importOpen && <ImportStudio state={songAnalysis.state} onFile={songAnalysis.loadFile} onFiles={importSongFiles} onInstallEngine={songAnalysis.setupDemucs} onSeparate={songAnalysis.separateGuitar} onTranscribe={songAnalysis.transcribe} onCreateLessons={startImportedLessons} onSuggestTone={songAnalysis.suggestToneForRange} onReset={songAnalysis.reset} onClose={() => { setImportOpen(false); setImportTargetSongId(null) }} />}
      {pathOpen && <LearningPath currentLessonId={currentUnit?.lesson.id ?? lesson.id} completedIds={completedIds} onSelect={selectCurriculumUnit} onSongSelect={(songId) => { setPathOpen(false); openLocalImport(songId) }} onClose={() => setPathOpen(false)} />}
      {calibrationOpen && <CalibrationStudio status={guitarInput.status} reading={reading} diagnostics={guitarInput.diagnostics} currentOffset={calibrationMs} onStartInput={guitarInput.start} onSave={saveCalibration} onClose={() => setCalibrationOpen(false)} />}
      {hardwareCalibrationOpen && <HardwareCalibrationStudio status={guitarInput.status} driver={guitarInput.selectedAsioDriver} inputChannel={guitarInput.diagnostics.activeInputChannel} onRun={runHardwareLoopback} onSave={saveHardwareCalibration} onRestartInput={() => { void guitarInput.start() }} onClose={() => setHardwareCalibrationOpen(false)} />}
      {tunerOpen && <TunerStudio status={guitarInput.status} reading={guitarInput.tunerReading} diagnostics={guitarInput.diagnostics} devices={guitarInput.devices} selectedDeviceId={guitarInput.selectedDeviceId} onSelectDevice={guitarInput.selectDevice} onStart={guitarInput.start} onStop={guitarInput.stop} onClose={() => setTunerOpen(false)} />}
      {toneOpen && <ToneStudio status={guitarInput.status} diagnostics={guitarInput.diagnostics} inputDevices={guitarInput.devices} outputDevices={guitarInput.outputDevices} selectedInputDeviceId={guitarInput.selectedDeviceId} selectedOutputDeviceId={guitarInput.selectedOutputDeviceId} monitoringEnabled={guitarInput.monitoringEnabled} preset={guitarInput.tonePreset} volume={guitarInput.monitoringVolume} noiseReduction={guitarInput.noiseReduction} inputChannelMode={guitarInput.inputChannelMode} inputSourceMode={guitarInput.inputSourceMode} performanceProfile={guitarInput.performanceProfile} audioBackend={guitarInput.audioBackend} asioDrivers={guitarInput.asioDrivers} selectedAsioDriver={guitarInput.selectedAsioDriver} asioError={guitarInput.asioError} onSelectInput={guitarInput.selectDevice} onSelectOutput={guitarInput.selectOutputDevice} onInputChannel={guitarInput.setInputChannelMode} onPerformanceProfile={guitarInput.setPerformanceProfile} onAudioBackend={guitarInput.setAudioBackend} onAsioDriver={guitarInput.setSelectedAsioDriver} onAsioControlPanel={guitarInput.showAsioControlPanel} onStart={guitarInput.start} onStartVirtual={guitarInput.startVirtual} onTestOutput={guitarInput.testOutput} onStop={guitarInput.stop} onToggleMonitoring={guitarInput.setMonitoringEnabled} onPreset={guitarInput.setTonePreset} onToneRig={guitarInput.setToneRig} onVolume={guitarInput.setMonitoringVolume} onNoiseReduction={guitarInput.setNoiseReduction} onClose={() => setToneOpen(false)} />}
      {storageOpen && <StorageStudio personalLessons={personalLessons} onLessonsChange={setPersonalLessons} onClose={() => setStorageOpen(false)} />}
      {reportOpen && sessionReport && <SessionReport report={sessionReport} mastery={reportMastery} hasNext={Boolean(currentUnit ? (lesson.adaptation || nextUnit(currentUnit.id)) : personalDrill || (lesson.adaptation && personalSourceLesson) || nextSongSection(songProjects, lesson.id))} nextLabel={currentUnit ? lesson.adaptation ? 'Missione completa' : sessionReport.recommendation === 'advance' ? 'Prossima missione' : 'Prova la prossima' : personalDrill ? 'Micro-riff mirato' : lesson.adaptation ? 'Torna alla sezione' : 'Sezione successiva'} onRetry={retryFromReport} onNext={continueFromReport} onClose={() => setReportOpen(false)} />}
      {libraryOpen && <SongLibrary recommendedSongId={coachPlan.song.id} playerLevel={coachPlan.level} focus={coachPlan.focus} personalLessons={personalLessons} onOpenPersonal={openPersonalLesson} onDeletePersonal={removePersonalLesson} onImportLocal={openLocalImport} onAnalyzeFile={analyzeCatalogFile} onClose={() => setLibraryOpen(false)} />}
      {songWorkspaceOpen && <SongWorkspace lessons={personalLessons} reports={readStoredReports()} onOpen={openPersonalLesson} onImport={() => { setSongWorkspaceOpen(false); openLocalImport() }} onClose={() => setSongWorkspaceOpen(false)} />}
      {todayOpen && <TodayPanel plan={coachPlan} onStartLesson={startCoachLesson} onOpenSong={() => { setTodayOpen(false); setLibraryOpen(true) }} onImport={() => openLocalImport()} onTone={() => { setTodayOpen(false); setToneOpen(true) }} onClose={() => setTodayOpen(false)} />}
      {guidedLesson && <LessonStudio lesson={guidedLesson} onStartPractice={startGuidedPractice} onClose={() => { setGuidedLesson(null); setCoachPracticeLesson(null) }} practiceLabel={coachPracticeLesson ? 'Avvia micro-riff mirato' : undefined} />}
    </div>
  )
}

function ModeButton({ active, onClick, title, detail }: { active: boolean; onClick: () => void; title: string; detail: string }) {
  return <button className={active ? 'active' : ''} onClick={onClick}><strong>{title}</strong><span>{detail}</span></button>
}

function NavRail({ onSession, onSongs, onTone, onTuner, onImport, onLibrary, onPath, onProgress, onSetup }: { onSession: () => void; onSongs: () => void; onTone: () => void; onTuner: () => void; onImport: () => void; onLibrary: () => void; onPath: () => void; onProgress: () => void; onSetup: () => void }) {
  return <nav className="nav-rail" aria-label="Navigazione principale"><div className="rail-grip" /><button className="rail-item active" aria-label="Sessione" onClick={onSession}><Guitar size={20} /><span>Suona</span></button><button className="rail-item" aria-label="I miei brani" onClick={onSongs}><Music2 size={20} /><span>Brani</span></button><button className="rail-item" aria-label="Suono ed effetti" onClick={onTone}><SlidersHorizontal size={20} /><span>Suono</span></button><button className="rail-item" aria-label="Accordatore" onClick={onTuner}><AudioLines size={20} /><span>Accorda</span></button><button className="rail-item" aria-label="Percorso" onClick={onPath}><BookOpen size={20} /><span>Percorso</span></button><button className="rail-item" aria-label="Libreria" onClick={onLibrary}><Library size={20} /><span>Libreria</span></button><button className="rail-item" aria-label="Importa brano" onClick={onImport}><Upload size={20} /><span>Importa</span></button><button className="rail-item" aria-label="Statistiche" onClick={onProgress}><BarChart3 size={20} /><span>Progressi</span></button><div className="rail-spacer" /><button className="rail-item" aria-label="Impostazioni" onClick={onSetup}><Settings2 size={20} /><span>Setup</span></button></nav>
}

function Stat({ icon, value, label, accent = false }: { icon: React.ReactNode; value: string; label: string; accent?: boolean }) {
  return <div className={`stat ${accent ? 'accent' : ''}`}><span>{icon}</span><strong>{value}</strong><small>{label}</small></div>
}

function readStoredArray(key: string): string[] {
  try { const value = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] }
}

function readStoredReport(): SessionReportData | null {
  try { return JSON.parse(localStorage.getItem('riffpath-last-report') ?? 'null') } catch { return null }
}

function readStoredReports(): SessionReportData[] {
  try { const value = JSON.parse(localStorage.getItem('riffpath-session-history') ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] }
}

function readSpeedLadder(id: string): SpeedLadderState {
  try { const value = JSON.parse(localStorage.getItem('riffpath-speed-ladders-v1') || '{}')[id]; return value && [60, 70, 80, 90, 100].includes(value.step) ? value : { step: 60, consecutivePasses: 0, consecutiveFailures: 0 } } catch { return { step: 60, consecutivePasses: 0, consecutiveFailures: 0 } }
}
function saveSpeedLadder(id: string, state: SpeedLadderState) {
  let values: Record<string, SpeedLadderState> = {}; try { values = JSON.parse(localStorage.getItem('riffpath-speed-ladders-v1') || '{}') } catch { /* replace damaged state */ }
  localStorage.setItem('riffpath-speed-ladders-v1', JSON.stringify({ ...values, [id]: state }))
}

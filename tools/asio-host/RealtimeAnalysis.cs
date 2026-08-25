using System.Diagnostics;

readonly record struct NativePitch(double Frequency, double Confidence);
readonly record struct NativePolyphonicPitch(int Midi, string Note, double Frequency, double Strength);

readonly record struct RealtimeAnalysisFrame(
    float[] PitchSamples,
    float[] PolyphonicSamples,
    double AudioEndAtMs,
    double OnsetAtMs,
    bool Onset,
    float Level
);

sealed class RealtimeAnalysisBuffer
{
    public const int PitchWindowFrames = 4096;
    public const int PolyphonicWindowFrames = 8192;

    private readonly object sync = new();
    private readonly float[] ring = new float[PolyphonicWindowFrames];
    private int writeIndex;
    private int count;
    private float smoothedLevel;
    private bool pendingOnset;
    private double pendingOnsetAtMs;
    private int samplesSinceOnset;
    private double audioEndAtMs;

    public void Append(float[] samples, float level, bool onset, double capturedAtMs)
    {
        lock (sync) {
            foreach (var sample in samples) {
                ring[writeIndex] = sample;
                writeIndex = (writeIndex + 1) % ring.Length;
                count = Math.Min(ring.Length, count + 1);
            }
            smoothedLevel = smoothedLevel * .82f + level * .18f;
            audioEndAtMs = capturedAtMs;
            if (onset) {
                pendingOnset = true;
                pendingOnsetAtMs = capturedAtMs;
                samplesSinceOnset = samples.Length / 2;
            } else if (pendingOnset) {
                samplesSinceOnset += samples.Length;
            }
        }
    }

    public RealtimeAnalysisFrame Capture()
    {
        lock (sync) {
            var pitch = count >= PitchWindowFrames ? CopyLatest(PitchWindowFrames) : [];
            var polyphonic = count >= PolyphonicWindowFrames ? CopyLatest(PolyphonicWindowFrames) : [];
            var onsetReady = pendingOnset && samplesSinceOnset >= 1_536;
            var frame = new RealtimeAnalysisFrame(
                pitch,
                polyphonic,
                audioEndAtMs,
                pendingOnsetAtMs,
                onsetReady,
                smoothedLevel
            );
            if (onsetReady) {
                pendingOnset = false;
                samplesSinceOnset = 0;
            }
            return frame;
        }
    }

    private float[] CopyLatest(int length)
    {
        var result = new float[length];
        var start = (writeIndex - length + ring.Length) % ring.Length;
        var first = Math.Min(length, ring.Length - start);
        Array.Copy(ring, start, result, 0, first);
        if (first < length) Array.Copy(ring, 0, result, first, length - first);
        return result;
    }
}

sealed class AdaptiveOnsetDetector
{
    private float noiseFloor = .0025f;
    private float envelope;
    private double lastOnsetAtMs = -1_000;

    public bool Process(float peakLevel, double capturedAtMs)
    {
        var level = Math.Max(0, peakLevel);
        var floorTarget = Math.Min(level, Math.Max(.0025f, noiseFloor * 1.5f));
        var floorRate = level <= noiseFloor * 1.8f ? .025f : .0015f;
        noiseFloor += (floorTarget - noiseFloor) * floorRate;
        var threshold = Math.Max(.006f, noiseFloor * 3.1f);
        var attack = level >= threshold && level >= envelope * 1.38f + .0015f;
        var onset = attack && capturedAtMs - lastOnsetAtMs >= 72;
        if (onset) lastOnsetAtMs = capturedAtMs;
        envelope = Math.Max(level, envelope * .82f);
        return onset;
    }
}

static class PitchDetector
{
    public static NativePitch Detect(float[] samples, int sampleRate)
    {
        if (samples.Length < 1024) return new NativePitch(0, 0);
        double mean = 0, energy = 0;
        foreach (var sample in samples) mean += sample;
        mean /= samples.Length;
        foreach (var sample in samples) energy += (sample - mean) * (sample - mean);
        if (Math.Sqrt(energy / samples.Length) < .006) return new NativePitch(0, 0);

        const int minimumFrequency = 55;
        const int maximumFrequency = 1200;
        var minimumLag = sampleRate / maximumFrequency;
        var analysisLength = samples.Length / 2;
        var maximumLag = Math.Min(sampleRate / minimumFrequency, analysisLength - 1);
        if (maximumLag <= minimumLag) return new NativePitch(0, 0);
        var difference = new double[maximumLag + 1];
        var normalized = new double[maximumLag + 1];

        for (var lag = 1; lag <= maximumLag; lag++) {
            double sum = 0;
            for (var index = 0; index < analysisLength; index++) {
                var delta = (samples[index] - mean) - (samples[index + lag] - mean);
                sum += delta * delta;
            }
            difference[lag] = sum;
        }

        normalized[0] = 1;
        double runningSum = 0;
        for (var lag = 1; lag <= maximumLag; lag++) {
            runningSum += difference[lag];
            normalized[lag] = runningSum > 0 ? difference[lag] * lag / runningSum : 1;
        }

        var bestLag = -1;
        const double threshold = .16;
        for (var lag = minimumLag; lag < maximumLag; lag++) {
            if (normalized[lag] < threshold && normalized[lag] <= normalized[lag + 1]) {
                bestLag = lag;
                break;
            }
        }
        if (bestLag < 0) {
            var bestValue = 1d;
            for (var lag = minimumLag; lag <= maximumLag; lag++) {
                if (normalized[lag] < bestValue) { bestValue = normalized[lag]; bestLag = lag; }
            }
        }

        var confidence = bestLag > 0 ? 1 - normalized[bestLag] : 0;
        if (bestLag < 0 || confidence < .62) return new NativePitch(0, Math.Max(0, confidence));
        var left = normalized[Math.Max(minimumLag, bestLag - 1)];
        var center = normalized[bestLag];
        var right = normalized[Math.Min(maximumLag, bestLag + 1)];
        var divisor = left - 2 * center + right;
        var refinedLag = Math.Abs(divisor) > 1e-12 ? bestLag + (left - right) / (2 * divisor) : bestLag;
        return new NativePitch(sampleRate / refinedLag, confidence);
    }
}

static class PolyphonicDetector
{
    private static readonly string[] NoteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

    public static NativePolyphonicPitch[] Detect(float[] samples, int sampleRate, int minimumMidi = 40, int maximumMidi = 76)
    {
        if (samples.Length < 256 || Rms(samples) < .008) return [];
        double mean = 0;
        foreach (var sample in samples) mean += sample;
        mean /= samples.Length;
        var windowed = new float[samples.Length];
        double windowSum = 0;
        for (var index = 0; index < samples.Length; index++) {
            var window = .5 - .5 * Math.Cos(2 * Math.PI * index / (samples.Length - 1));
            windowed[index] = (float)((samples[index] - mean) * window);
            windowSum += window;
        }

        var amplitudes = new double[maximumMidi - minimumMidi + 1];
        for (var index = 0; index < amplitudes.Length; index++) {
            var frequency = MidiToFrequency(minimumMidi + index);
            amplitudes[index] = Math.Max(
                SpectralAmplitude(windowed, sampleRate, frequency * Math.Pow(2, -22d / 1200), windowSum),
                Math.Max(
                    SpectralAmplitude(windowed, sampleRate, frequency, windowSum),
                    SpectralAmplitude(windowed, sampleRate, frequency * Math.Pow(2, 22d / 1200), windowSum)
                )
            );
        }
        var sorted = amplitudes.Order().ToArray();
        var noiseFloor = sorted[(int)(sorted.Length * .45)];
        var peak = amplitudes.Max();
        if (peak <= 0) return [];

        var candidates = amplitudes
            .Select((amplitude, index) => new { Midi = minimumMidi + index, Amplitude = amplitude, Index = index })
            .Where(item => {
                var left = item.Index > 0 ? amplitudes[item.Index - 1] : 0;
                var right = item.Index + 1 < amplitudes.Length ? amplitudes[item.Index + 1] : 0;
                return item.Amplitude >= peak * .075
                    && item.Amplitude >= noiseFloor * 2.6
                    && item.Amplitude >= left * .82
                    && item.Amplitude >= right * .82;
            })
            .ToArray();

        return candidates
            .Where(candidate => !candidates.Any(lower =>
                candidate.Midi - lower.Midi == 19 && lower.Amplitude >= candidate.Amplitude * 1.8))
            .OrderByDescending(item => item.Amplitude)
            .Take(6)
            .Select(item => new NativePolyphonicPitch(
                item.Midi,
                MidiToNote(item.Midi),
                MidiToFrequency(item.Midi),
                Math.Round(item.Amplitude / peak, 3)
            ))
            .OrderBy(item => item.Midi)
            .ToArray();
    }

    private static double SpectralAmplitude(float[] samples, int sampleRate, double frequency, double windowSum)
    {
        double real = 0, imaginary = 0;
        var angular = 2 * Math.PI * frequency / sampleRate;
        var cosineStep = Math.Cos(angular);
        var sineStep = Math.Sin(angular);
        double cosine = 1, sine = 0;
        foreach (var sample in samples) {
            real += sample * cosine;
            imaginary -= sample * sine;
            var nextCosine = cosine * cosineStep - sine * sineStep;
            sine = sine * cosineStep + cosine * sineStep;
            cosine = nextCosine;
        }
        return windowSum > 0 ? Math.Sqrt(real * real + imaginary * imaginary) / windowSum : 0;
    }

    private static double Rms(float[] samples)
    {
        double total = 0;
        foreach (var sample in samples) total += sample * sample;
        return Math.Sqrt(total / samples.Length);
    }

    private static double MidiToFrequency(int midi) => 440 * Math.Pow(2, (midi - 69) / 12d);
    private static string MidiToNote(int midi) => $"{NoteNames[((midi % 12) + 12) % 12]}{midi / 12 - 1}";
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using NAudio.Wave;

static class LoopbackHost
{
    private const int SampleRate = 48_000;

    public static int Run(string[] args)
    {
        if (!OperatingSystem.IsWindows()) return Fail("Il loopback ASIO è disponibile solo su Windows.");
        var driver = Value(args, "--driver") ?? "Focusrite USB ASIO";
        var inputChannel = int.TryParse(Value(args, "--input"), out var input) ? Math.Max(1, input) : 2;
        var pulseCount = int.TryParse(Value(args, "--pulses"), out var pulses) ? Math.Clamp(pulses, 4, 12) : 8;

        try {
            using var session = new LoopbackSession(driver, inputChannel, pulseCount);
            var result = session.Run();
            AsioHost.Write(new {
                type = result.Type,
                passed = result.Passed,
                driver = result.Driver,
                sampleRate = result.SampleRate,
                pulseCount = result.PulseCount,
                detectedCount = result.DetectedCount,
                deltasMs = result.DeltasMs,
                offsetMs = result.OffsetMs,
                jitterMs = result.JitterMs,
                bufferMs = result.BufferMs,
                playbackLatencyMs = result.PlaybackLatencyMs,
            });
            return result.Passed ? 0 : 3;
        } catch (Exception error) {
            return Fail(error.Message);
        }
    }

    private static string? Value(string[] args, string key)
    {
        var index = Array.IndexOf(args, key);
        return index >= 0 && index + 1 < args.Length ? args[index + 1] : null;
    }

    private static int Fail(string message)
    {
        AsioHost.Write(new { type = "error", message });
        return 1;
    }
}

sealed class LoopbackSession : IDisposable
{
    private const int SampleRate = 48_000;
    private const int PulseSpacingFrames = 16_800; // 350 ms
    private const int FirstPulseFrames = 24_000; // 500 ms after start
    private const float DetectionThreshold = .008f;
    private readonly AsioOut asio;
    private readonly LoopbackWaveProvider output;
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly object sync = new();
    private readonly List<double> scheduledAtMs = [];
    private readonly List<double> detectedAtMs = [];
    private readonly int pulseCount;
    private float[] input = [];
    private bool disposed;

    public LoopbackSession(string driver, int inputChannel, int pulseCount)
    {
        this.pulseCount = pulseCount;
        asio = new AsioOut(driver) { AutoStop = false, InputChannelOffset = inputChannel - 1 };
        if (!asio.IsSampleRateSupported(SampleRate)) throw new InvalidOperationException("Il driver ASIO non supporta 48 kHz.");
        if (inputChannel > asio.DriverInputChannelCount) throw new InvalidOperationException($"Il driver espone solo {asio.DriverInputChannelCount} ingressi ASIO.");
        if (asio.DriverOutputChannelCount < 2) throw new InvalidOperationException("Il driver ASIO non espone un’uscita stereo.");
        output = new LoopbackWaveProvider(SampleRate, pulseCount, PulseSpacingFrames, FirstPulseFrames, OnPulseScheduled);
        asio.AudioAvailable += OnAudio;
        asio.InitRecordAndPlayback(output, 1, SampleRate);
    }

    public LoopbackResult Run()
    {
        asio.Play();
        // The final pulse is at 500 ms + (N-1)*350 ms. Leave enough time for
        // the return path and one extra ASIO buffer before collecting results.
        Thread.Sleep(FirstPulseFrames * 1_000 / SampleRate + (pulseCount - 1) * PulseSpacingFrames * 1_000 / SampleRate + 650);
        asio.Stop();

        List<double> scheduled;
        List<double> detected;
        lock (sync) {
            scheduled = [.. scheduledAtMs];
            detected = [.. detectedAtMs];
        }
        var deltas = scheduled.Zip(detected).Select(pair => pair.Second - pair.First).ToArray();
        var offset = Median(deltas);
        var deviations = deltas.Select(value => Math.Abs(value - offset)).ToArray();
        var mad = Median(deviations);
        var accepted = deltas.Where(value => Math.Abs(value - offset) <= Math.Max(4, mad * 3)).ToArray();
        var jitter = accepted.Length == 0 ? 0 : Math.Sqrt(accepted.Select(value => (value - offset) * (value - offset)).Average());
        var passed = accepted.Length >= Math.Max(4, pulseCount - 1) && offset >= 0 && offset <= 250 && jitter <= 8;
        return new LoopbackResult(
            Type: "loopback-result",
            Passed: passed,
            Driver: asio.DriverName,
            SampleRate,
            PulseCount: pulseCount,
            DetectedCount: detected.Count,
            DeltasMs: deltas.Select(value => Math.Round(value, 3)).ToArray(),
            OffsetMs: Math.Round(offset, 3),
            JitterMs: Math.Round(jitter, 3),
            BufferMs: Math.Round(asio.FramesPerBuffer * 1_000d / SampleRate, 3),
            PlaybackLatencyMs: Math.Round(asio.PlaybackLatency * 1_000d / SampleRate, 3)
        );
    }

    private void OnPulseScheduled(int index, double atMs)
    {
        lock (sync) scheduledAtMs.Add(atMs);
    }

    private void OnAudio(object? sender, AsioAudioAvailableEventArgs eventArgs)
    {
        var requiredInput = eventArgs.SamplesPerBuffer;
        if (input.Length != requiredInput) input = new float[requiredInput];
        eventArgs.GetAsInterleavedSamples(input);
        var peak = 0f;
        foreach (var sample in input) peak = Math.Max(peak, Math.Abs(sample));
        if (peak < DetectionThreshold) return;

        var now = clock.Elapsed.TotalMilliseconds;
        lock (sync) {
            if (detectedAtMs.Count >= scheduledAtMs.Count || detectedAtMs.Count >= pulseCount) return;
            var scheduled = scheduledAtMs[detectedAtMs.Count];
            if (now < scheduled || now - scheduled > 220) return;
            if (detectedAtMs.Count > 0 && now - detectedAtMs[^1] < 100) return;
            detectedAtMs.Add(now);
        }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        asio.AudioAvailable -= OnAudio;
        try { asio.Stop(); } catch { /* already stopped */ }
        asio.Dispose();
    }

    private static double Median(double[] values)
    {
        if (values.Length == 0) return 0;
        var sorted = values.Order().ToArray();
        var middle = sorted.Length / 2;
        return sorted.Length % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }
}

sealed record LoopbackResult(
    string Type,
    bool Passed,
    string Driver,
    int SampleRate,
    int PulseCount,
    int DetectedCount,
    double[] DeltasMs,
    double OffsetMs,
    double JitterMs,
    double BufferMs,
    double PlaybackLatencyMs
);

sealed class LoopbackWaveProvider : IWaveProvider
{
    private readonly int pulseCount;
    private readonly int spacingFrames;
    private readonly int firstPulseFrame;
    private readonly Action<int, double> onPulseScheduled;
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private long framesWritten;
    private int nextPulse;

    public LoopbackWaveProvider(int sampleRate, int pulseCount, int spacingFrames, int firstPulseFrame, Action<int, double> onPulseScheduled)
    {
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(sampleRate, 2);
        this.pulseCount = pulseCount;
        this.spacingFrames = spacingFrames;
        this.firstPulseFrame = firstPulseFrame;
        this.onPulseScheduled = onPulseScheduled;
    }

    public WaveFormat WaveFormat { get; }

    public int Read(byte[] buffer, int offset, int count)
    {
        var frames = count / (sizeof(float) * 2);
        var samples = MemoryMarshal.Cast<byte, float>(buffer.AsSpan(offset, frames * sizeof(float) * 2));
        for (var frame = 0; frame < frames; frame++) {
            var absoluteFrame = framesWritten + frame;
            var pulseFrame = firstPulseFrame + (long)nextPulse * spacingFrames;
            var inPulse = absoluteFrame >= pulseFrame && absoluteFrame < pulseFrame + 96;
            var amplitude = inPulse ? .22f * (1f - (absoluteFrame - pulseFrame) / 96f) : 0f;
            samples[frame * 2] = amplitude;
            samples[frame * 2 + 1] = 0;
            if (inPulse && absoluteFrame == pulseFrame) {
                onPulseScheduled(nextPulse, clock.Elapsed.TotalMilliseconds);
                nextPulse = Math.Min(pulseCount, nextPulse + 1);
            }
        }
        framesWritten += frames;
        return frames * sizeof(float) * 2;
    }
}

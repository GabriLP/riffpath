using System.Diagnostics;
using System.Text.Json;
using NAudio.Wave;

static class Program
{
    [STAThread]
    public static int Main(string[] args) => AsioHost.Run(args);
}

static class AsioHost
{
    private static readonly object OutputLock = new();

    public static int Run(string[] args)
    {
        if (!OperatingSystem.IsWindows()) return Fail("ASIO è disponibile solo su Windows.");
        if (args.Contains("--list")) {
            Write(new { type = "drivers", drivers = AsioOut.GetDriverNames() });
            return 0;
        }
        if (args.Contains("--loopback")) return LoopbackHost.Run(args);
        if (args.Contains("--self-test")) {
            var samples = Enumerable.Range(0, 16_384).Select(index => .2f * MathF.Sin(2 * MathF.PI * 82.4069f * index / 48_000)).ToArray();
            var rolling = new RealtimeAnalysisBuffer();
            for (var offset = 0; offset < samples.Length; offset += 192) {
                var chunk = samples.Skip(offset).Take(Math.Min(192, samples.Length - offset)).ToArray();
                rolling.Append(chunk, .2f, offset == 0, (offset + chunk.Length) * 1000d / 48_000);
            }
            var frame = rolling.Capture();
            var pitch = PitchDetector.Detect(frame.PitchSamples, 48_000);
            var standardStringErrorsCents = new[] { 40, 45, 50, 55, 59, 64 }.Select(midi => {
                var frequency = 440d * Math.Pow(2, (midi - 69) / 12d);
                var guitarLike = Enumerable.Range(0, RealtimeAnalysisBuffer.PitchWindowFrames).Select(index => {
                    var phase = 2 * Math.PI * frequency * index / 48_000;
                    return (float)(.28 * Math.Sin(phase) + .16 * Math.Sin(phase * 2) + .07 * Math.Sin(phase * 3));
                }).ToArray();
                var detected = PitchDetector.Detect(guitarLike, 48_000);
                return Math.Round(1200 * Math.Log2(detected.Frequency / frequency), 2);
            }).ToArray();
            var chordSamples = Enumerable.Range(0, RealtimeAnalysisBuffer.PolyphonicWindowFrames).Select(index =>
                .06f * new[] { 82.4069f, 123.4708f, 164.8138f }.Sum(frequency =>
                    MathF.Sin(2 * MathF.PI * frequency * index / 48_000)
                    + .32f * MathF.Sin(4 * MathF.PI * frequency * index / 48_000)
                    + .17f * MathF.Sin(6 * MathF.PI * frequency * index / 48_000))).ToArray();
            var chord = PolyphonicDetector.Detect(chordSamples, 48_000);
            var stereo = new float[samples.Length * 2];
            var processor = new ToneProcessor(48_000) { Enabled = true, Preset = "crunch", Volume = .25f };
            processor.Process(samples, stereo);
            var outputPeak = stereo.Max(value => Math.Abs(value));
            var quietInput = Enumerable.Range(0, 16_384).Select(index =>
                .002f * MathF.Sin(2 * MathF.PI * 997f * index / 48_000)).ToArray();
            var quietStereo = new float[quietInput.Length * 2];
            var quietProcessor = new ToneProcessor(48_000) { Enabled = true, Preset = "high-gain", Volume = .25f, NoiseReduction = 1f };
            quietProcessor.Process(quietInput, quietStereo);
            var quietInputRms = Math.Sqrt(quietInput.Average(value => value * value));
            var quietOutputRms = Math.Sqrt(quietStereo.Average(value => value * value));
            var chordMidis = chord.Select(value => value.Midi).ToArray();
            var onsetDetector = new AdaptiveOnsetDetector();
            var quietOnsets = Enumerable.Range(0, 40).Count(index => onsetDetector.Process(.003f, index * 4));
            var firstOnset = onsetDetector.Process(.08f, 200);
            var sustainedOnsets = Enumerable.Range(0, 30).Count(index => onsetDetector.Process(.055f, 204 + index * 4));
            Enumerable.Range(0, 40).ToList().ForEach(index => onsetDetector.Process(.002f, 330 + index * 4));
            var repeatedOnset = onsetDetector.Process(.09f, 510);
            var passed = Math.Abs(pitch.Frequency - 82.4069) < 1 && pitch.Confidence > .8
                && standardStringErrorsCents.All(error => Math.Abs(error) <= 2)
                && new[] { 40, 47, 52 }.All(chordMidis.Contains)
                && !chordMidis.Contains(66)
                && quietOnsets == 0 && firstOnset && sustainedOnsets == 0 && repeatedOnset
                && outputPeak > .001 && outputPeak <= 1
                && quietOutputRms < quietInputRms * .35;
            Write(new { type = "self-test", passed, chunkFrames = 192, analysisWindowFrames = frame.PitchSamples.Length,
                pitchHz = Math.Round(pitch.Frequency, 3), confidence = Math.Round(pitch.Confidence, 3), standardStringErrorsCents, chordMidis,
                onset = new { quietOnsets, firstOnset, sustainedOnsets, repeatedOnset }, outputPeak = Math.Round(outputPeak, 4),
                expander = new { quietInputRms = Math.Round(quietInputRms, 6), quietOutputRms = Math.Round(quietOutputRms, 6) } });
            return passed ? 0 : 2;
        }

        var driver = Value(args, "--driver") ?? "Focusrite USB ASIO";
        var inputChannel = int.TryParse(Value(args, "--input"), out var selected) ? Math.Max(1, selected) : 2;
        var preset = Value(args, "--preset") ?? "clean";
        var volume = float.TryParse(Value(args, "--volume"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var parsedVolume) ? parsedVolume : .35f;
        var noiseReduction = float.TryParse(Value(args, "--noise"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var parsedNoise) ? Math.Clamp(parsedNoise, 0, 1) : .85f;

        try {
            using var engine = new Engine(driver, inputChannel, preset, volume, noiseReduction);
            engine.Start();
            string? line;
            while ((line = Console.In.ReadLine()) is not null) {
                if (string.IsNullOrWhiteSpace(line)) continue;
                using var document = JsonDocument.Parse(line);
                var root = document.RootElement;
                var command = root.TryGetProperty("command", out var commandValue) ? commandValue.GetString() : null;
                if (command == "stop") break;
                if (command == "preset" && root.TryGetProperty("value", out var presetValue)) engine.Preset = presetValue.GetString() ?? "clean";
                if (command == "volume" && root.TryGetProperty("value", out var volumeValue)) engine.Volume = Math.Clamp(volumeValue.GetSingle(), 0, .85f);
                if (command == "noise" && root.TryGetProperty("value", out var noiseValue)) engine.NoiseReduction = Math.Clamp(noiseValue.GetSingle(), 0, 1);
                if (command == "monitor" && root.TryGetProperty("enabled", out var enabledValue)) engine.Enabled = enabledValue.GetBoolean();
                if (command == "tone-rig" && root.TryGetProperty("rig", out var rigValue)) engine.LoadToneRig(rigValue);
                if (command == "control-panel") engine.ShowControlPanel();
                if (command == "status") engine.PublishStatus();
            }
            return 0;
        } catch (Exception error) {
            return Fail(error.Message);
        }
    }

    public static void Write(object payload)
    {
        lock (OutputLock) Console.Out.WriteLine(JsonSerializer.Serialize(payload));
    }

    private static string? Value(string[] args, string key)
    {
        var index = Array.IndexOf(args, key);
        return index >= 0 && index + 1 < args.Length ? args[index + 1] : null;
    }

    private static int Fail(string message) { Write(new { type = "error", message }); return 1; }
}

sealed class Engine : IDisposable
{
    private const int SampleRate = 48_000;
    private readonly AsioOut asio;
    private readonly BufferedWaveProvider output;
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly ToneProcessor tone = new(SampleRate);
    private readonly RealtimeAnalysisBuffer analysis = new();
    private readonly AdaptiveOnsetDetector onsetDetector = new();
    private readonly CancellationTokenSource analysisCancellation = new();
    private Task? analysisTask;
    private byte[] bytes = [];
    private float[] input = [];
    private float[] stereo = [];
    private int sequence;
    private bool disposed;

    public string Preset { get => tone.Preset; set => tone.Preset = value; }
    public float Volume { get => tone.Volume; set => tone.Volume = value; }
    public float NoiseReduction { get => tone.NoiseReduction; set => tone.NoiseReduction = value; }
    public bool Enabled { get => tone.Enabled; set => tone.Enabled = value; }
    public void LoadToneRig(JsonElement rig) => tone.LoadRig(rig);

    public Engine(string driver, int inputChannel, string preset, float volume, float noiseReduction)
    {
        asio = new AsioOut(driver) { AutoStop = false, InputChannelOffset = inputChannel - 1 };
        if (!asio.IsSampleRateSupported(SampleRate)) throw new InvalidOperationException("Il driver ASIO non supporta 48 kHz.");
        if (inputChannel > asio.DriverInputChannelCount) throw new InvalidOperationException($"Il driver espone solo {asio.DriverInputChannelCount} ingressi ASIO.");
        if (asio.DriverOutputChannelCount < 2) throw new InvalidOperationException("Il driver ASIO non espone un’uscita stereo.");
        output = new BufferedWaveProvider(WaveFormat.CreateIeeeFloatWaveFormat(SampleRate, 2)) {
            DiscardOnBufferOverflow = true,
            BufferDuration = TimeSpan.FromMilliseconds(100),
        };
        tone.Preset = preset;
        tone.Volume = volume;
        tone.NoiseReduction = noiseReduction;
        tone.Enabled = false;
        asio.AudioAvailable += OnAudio;
        asio.DriverResetRequest += (_, _) => AsioHost.Write(new { type = "reset-request" });
        asio.InitRecordAndPlayback(output, 1, SampleRate);
    }

    public void Start()
    {
        asio.Play();
        analysisTask = Task.Run(() => AnalysisLoop(analysisCancellation.Token));
        PublishStatus();
    }

    public void PublishStatus() => AsioHost.Write(new {
        type = "ready", driver = asio.DriverName, sampleRate = SampleRate,
        bufferFrames = asio.FramesPerBuffer, bufferMs = Math.Round(asio.FramesPerBuffer * 1000d / SampleRate, 2),
        analysisWindowFrames = RealtimeAnalysisBuffer.PitchWindowFrames,
        polyphonicWindowFrames = RealtimeAnalysisBuffer.PolyphonicWindowFrames,
        telemetryHz = 20,
        playbackLatencyMs = Math.Round(asio.PlaybackLatency * 1000d / SampleRate, 2),
        inputChannels = asio.DriverInputChannelCount, outputChannels = asio.DriverOutputChannelCount,
        inputName = asio.AsioInputChannelName(asio.InputChannelOffset),
        outputs = Enumerable.Range(0, Math.Min(2, asio.DriverOutputChannelCount)).Select(asio.AsioOutputChannelName).ToArray(),
        enabled = tone.Enabled, preset = tone.Preset, volume = tone.Volume, noiseReduction = tone.NoiseReduction, hostTimeMs = clock.Elapsed.TotalMilliseconds,
    });

    public void ShowControlPanel()
    {
        try { asio.ShowControlPanel(); }
        catch (Exception error) { AsioHost.Write(new { type = "error", message = error.Message }); }
    }

    private void OnAudio(object? sender, AsioAudioAvailableEventArgs eventArgs)
    {
        var requiredInput = eventArgs.SamplesPerBuffer;
        if (input.Length != requiredInput) input = new float[requiredInput];
        eventArgs.GetAsInterleavedSamples(input);
        var requiredStereo = requiredInput * 2;
        if (stereo.Length != requiredStereo) stereo = new float[requiredStereo];
        var level = tone.Process(input, stereo);
        var requiredBytes = requiredStereo * sizeof(float);
        if (bytes.Length != requiredBytes) bytes = new byte[requiredBytes];
        Buffer.BlockCopy(stereo, 0, bytes, 0, requiredBytes);
        output.AddSamples(bytes, 0, requiredBytes);

        var capturedAtMs = clock.Elapsed.TotalMilliseconds;
        var onset = onsetDetector.Process(level, capturedAtMs);
        analysis.Append(input, level, onset, capturedAtMs);
    }

    private async Task AnalysisLoop(CancellationToken cancellationToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(50));
        try {
            while (await timer.WaitForNextTickAsync(cancellationToken)) {
                var frame = analysis.Capture();
                var startedAt = Stopwatch.GetTimestamp();
                var pitch = PitchDetector.Detect(frame.PitchSamples, SampleRate);
                var pitches = PolyphonicDetector.Detect(frame.PolyphonicSamples, SampleRate)
                    .Select(value => new { midi = value.Midi, note = value.Note, frequency = Math.Round(value.Frequency, 3), strength = value.Strength })
                    .ToArray();
                var analysisLatencyMs = Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;
                var pitchCenterAtMs = Math.Max(0, frame.AudioEndAtMs - frame.PitchSamples.Length * 500d / SampleRate);
                var capturedAtMs = frame.Onset ? frame.OnsetAtMs : pitchCenterAtMs;
                AsioHost.Write(new {
                    type = "telemetry", sequence = Interlocked.Increment(ref sequence),
                    capturedAtMs, analyzedAtMs = frame.AudioEndAtMs, onsetAtMs = frame.OnsetAtMs,
                    sentAtMs = clock.Elapsed.TotalMilliseconds,
                    level = Math.Round(frame.Level, 5), pitchHz = pitch.Frequency > 0 ? Math.Round(pitch.Frequency, 3) : 0,
                    confidence = Math.Round(pitch.Confidence, 3), onset = frame.Onset, pitches,
                    analysisLatencyMs = Math.Round(analysisLatencyMs, 3),
                });
            }
        } catch (OperationCanceledException) { }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        analysisCancellation.Cancel();
        try { analysisTask?.Wait(500); } catch (AggregateException) { }
        analysisCancellation.Dispose();
        asio.AudioAvailable -= OnAudio;
        asio.Stop();
        asio.Dispose();
    }
}

sealed class ToneProcessor(int sampleRate)
{
    private readonly float[] delay = new float[sampleRate];
    private float detectorEnvelope;
    private float noiseFloor = .0012f;
    private float expanderGain = .08f;
    private bool gateOpen;
    private int gateHoldSamples;
    private float highPassState;
    private float highPassPrevious;
    private float lowPassState;
    private int delayIndex;
    private string preset = "clean";
    private bool toneRigActive;
    private float rigInputGain = 1.4f;
    private float rigDrive = 4f;
    private float rigGate = .004f;
    private float rigFloorGain = .035f;
    private float rigLowCut = 72f;
    private float rigHighCut = 9_000f;
    private float rigOutputGain = .55f;
    private float rigDelayMix = .04f;
    private float rigDelaySeconds = .22f;
    private float rigFeedback = .14f;
    public string Preset { get => preset; set { preset = value; toneRigActive = false; } }
    public float Volume { get; set; } = .35f;
    public float NoiseReduction { get; set; } = .85f;
    public bool Enabled { get; set; }

    public void LoadRig(JsonElement rig)
    {
        var inputGain = 1.2f; var drive = 1.5f; var gate = .004f; var lowCut = 70f; var highCut = 10_500f; var delayMix = 0f; var delaySeconds = .2f; var feedback = .1f;
        if (rig.TryGetProperty("modules", out var modules) && modules.ValueKind == JsonValueKind.Array) foreach (var module in modules.EnumerateArray()) {
            if (module.TryGetProperty("enabled", out var enabled) && !enabled.GetBoolean()) continue;
            var type = module.TryGetProperty("type", out var typeValue) ? typeValue.GetString() : null;
            if (!module.TryGetProperty("parameters", out var parameters)) continue;
            if (type == "gate") gate = DecibelsToGain(Number(parameters, "thresholdDb", -56));
            if (type is "boost" or "overdrive" or "distortion" or "fuzz") drive = Number(parameters, "drive", .45f) * (type == "fuzz" ? 17f : type == "distortion" ? 12f : type == "overdrive" ? 7f : 2.5f);
            if (type == "amp") inputGain = .8f + Number(parameters, "gain", .45f) * 2.2f;
            if (type == "eq") { lowCut = Number(parameters, "lowCutHz", lowCut); highCut = Number(parameters, "highCutHz", highCut); }
            if (type == "wah") highCut = 5_000f + Number(parameters, "position", .5f) * 5_500f;
            if (type == "delay") { delayMix = Number(parameters, "mix", .08f); delaySeconds = Number(parameters, "timeMs", 220f) / 1_000f; feedback = Number(parameters, "feedback", .15f); }
        }
        var outputGain = .55f;
        if (rig.TryGetProperty("output", out var output)) outputGain = DecibelsToGain(Number(output, "gainDb", -4));
        rigInputGain = Math.Clamp(inputGain, .25f, 4f); rigDrive = Math.Clamp(drive, 0f, 20f); rigGate = Math.Clamp(gate, .0001f, .08f); rigFloorGain = .025f;
        rigLowCut = Math.Clamp(lowCut, 35f, 400f); rigHighCut = Math.Clamp(highCut, 2_000f, 18_000f); rigOutputGain = Math.Clamp(outputGain, .05f, 1f);
        rigDelayMix = Math.Clamp(delayMix, 0f, .65f); rigDelaySeconds = Math.Clamp(delaySeconds, .01f, .95f); rigFeedback = Math.Clamp(feedback, 0f, .8f);
        toneRigActive = true;
    }

    private static float Number(JsonElement source, string name, float fallback) => source.TryGetProperty(name, out var value) && value.TryGetSingle(out var number) ? number : fallback;
    private static float DecibelsToGain(float decibels) => MathF.Pow(10f, decibels / 20f);

    public float Process(float[] input, float[] stereo)
    {
        var (inputGain, drive, gate, floorGain, lowCut, highCut, outputGain, delayMix, delaySeconds, feedback) = toneRigActive
            ? (rigInputGain, rigDrive, rigGate, rigFloorGain, rigLowCut, rigHighCut, rigOutputGain, rigDelayMix, rigDelaySeconds, rigFeedback)
            : Preset switch {
            "high-gain" => (2.35f, 13.5f, .011f, .008f, 88f, 7100f, .4f, .018f, .19f, .10f),
            "crunch" => (1.75f, 4.8f, .006f, .025f, 78f, 8200f, .52f, .025f, .22f, .13f),
            _ => (1.05f, .35f, .004f, .065f, 70f, 11500f, .72f, .03f, .12f, .08f),
        };
        var hpAlpha = 1f / (1f + 2f * MathF.PI * lowCut / sampleRate);
        var lpAlpha = 1f - MathF.Exp(-2f * MathF.PI * highCut / sampleRate);
        var peak = 0f;
        for (var index = 0; index < input.Length; index++) {
            var dry = Math.Clamp(input[index], -1f, 1f);
            peak = Math.Max(peak, Math.Abs(dry));
            var level = Math.Abs(dry);
            detectorEnvelope += (level - detectorEnvelope) * (level > detectorEnvelope ? .09f : .00045f);
            if (!gateOpen && detectorEnvelope < gate * 1.8f) {
                var observedFloor = Math.Min(detectorEnvelope, gate * .65f);
                noiseFloor += (observedFloor - noiseFloor) * .00008f;
                noiseFloor = Math.Clamp(noiseFloor, .00025f, gate * .65f);
            }
            var openThreshold = Math.Max(gate, noiseFloor * 2.7f);
            var closeThreshold = Math.Max(gate * .58f, noiseFloor * 1.8f);
            if (detectorEnvelope >= openThreshold) {
                gateOpen = true;
                gateHoldSamples = sampleRate / 25;
            } else if (gateHoldSamples > 0) {
                gateHoldSamples--;
            } else if (detectorEnvelope < closeThreshold) {
                gateOpen = false;
            }
            var belowThresholdRatio = Math.Clamp(detectorEnvelope / Math.Max(openThreshold, .000001f), 0f, 1f);
            var targetGain = gateOpen
                ? 1f
                : floorGain + (1f - floorGain) * belowThresholdRatio * belowThresholdRatio;
            targetGain = 1f - Math.Clamp(NoiseReduction, 0f, 1f) * (1f - targetGain);
            expanderGain += (targetGain - expanderGain) * (targetGain > expanderGain ? .075f : .00055f);
            var highPassed = hpAlpha * (highPassState + dry - highPassPrevious);
            highPassState = highPassed;
            highPassPrevious = dry;
            var shaped = MathF.Tanh(highPassed * inputGain * (1f + drive)) / MathF.Tanh(1f + drive);
            lowPassState += (shaped - lowPassState) * lpAlpha;
            var delaySamples = Math.Clamp((int)(delaySeconds * sampleRate), 1, delay.Length - 1);
            var readIndex = (delayIndex - delaySamples + delay.Length) % delay.Length;
            var echo = delay[readIndex];
            var expanded = lowPassState * expanderGain;
            delay[delayIndex] = expanded + echo * feedback;
            delayIndex = (delayIndex + 1) % delay.Length;
            var cabinetAndRoom = expanded * (1f - delayMix) + echo * delayMix;
            var wet = Enabled ? cabinetAndRoom * outputGain * Volume : 0f;
            wet = MathF.Tanh(wet * 1.15f);
            stereo[index * 2] = wet;
            stereo[index * 2 + 1] = wet;
        }
        return peak;
    }
}

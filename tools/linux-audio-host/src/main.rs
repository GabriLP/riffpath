use serde::Serialize;
use serde_json::{json, Value};
use std::f32::consts::PI;
use std::io::{self, BufRead, Write};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

const SAMPLE_RATE: u32 = 48_000;
const PITCH_WINDOW: usize = 4096;
const POLYPHONIC_WINDOW: usize = 8192;
const RING_CAPACITY: usize = 65_536;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Pitch {
    midi: i32,
    note: String,
    frequency: f64,
    strength: f64,
}

struct BroadcastRing {
    samples: Box<[AtomicU32]>,
    write_index: AtomicUsize,
}

impl BroadcastRing {
    fn new() -> Self {
        let samples = (0..RING_CAPACITY).map(|_| AtomicU32::new(0)).collect::<Vec<_>>().into_boxed_slice();
        Self { samples, write_index: AtomicUsize::new(0) }
    }

    fn push(&self, sample: f32) {
        let index = self.write_index.load(Ordering::Relaxed);
        self.samples[index % RING_CAPACITY].store(sample.to_bits(), Ordering::Relaxed);
        self.write_index.store(index.wrapping_add(1), Ordering::Release);
    }

    fn latest(&self, length: usize) -> Vec<f32> {
        let end = self.write_index.load(Ordering::Acquire);
        if end < length { return Vec::new(); }
        let start = end - length;
        (start..end).map(|index| f32::from_bits(self.samples[index % RING_CAPACITY].load(Ordering::Relaxed))).collect()
    }

    fn read(&self, cursor: &mut usize, target_latency: usize) -> f32 {
        let end = self.write_index.load(Ordering::Acquire);
        if *cursor == 0 {
            if end < target_latency { return 0.0; }
            *cursor = end - target_latency;
        }
        if end.saturating_sub(*cursor) >= RING_CAPACITY {
            *cursor = end.saturating_sub(target_latency);
        }
        if *cursor >= end { return 0.0; }
        let sample = f32::from_bits(self.samples[*cursor % RING_CAPACITY].load(Ordering::Relaxed));
        *cursor = cursor.wrapping_add(1);
        sample
    }
}

struct Controls {
    enabled: AtomicBool,
    volume_bits: AtomicU32,
    noise_bits: AtomicU32,
    preset: AtomicU8,
    stopped: AtomicBool,
    xruns: AtomicU64,
}

impl Controls {
    fn new(preset: &str, volume: f32, noise: f32) -> Self {
        Self {
            enabled: AtomicBool::new(false),
            volume_bits: AtomicU32::new(volume.to_bits()),
            noise_bits: AtomicU32::new(noise.to_bits()),
            preset: AtomicU8::new(preset_id(preset)),
            stopped: AtomicBool::new(false),
            xruns: AtomicU64::new(0),
        }
    }
    fn volume(&self) -> f32 { f32::from_bits(self.volume_bits.load(Ordering::Relaxed)) }
    fn noise(&self) -> f32 { f32::from_bits(self.noise_bits.load(Ordering::Relaxed)) }
}

struct ToneProcessor {
    detector_envelope: f32,
    noise_floor: f32,
    expander_gain: f32,
    gate_open: bool,
    gate_hold_samples: usize,
    high_pass_state: f32,
    high_pass_previous: f32,
    low_pass_state: f32,
    delay: Vec<f32>,
    delay_index: usize,
}

impl ToneProcessor {
    fn new() -> Self {
        Self { detector_envelope: 0.0, noise_floor: 0.0012, expander_gain: 0.08, gate_open: false, gate_hold_samples: 0, high_pass_state: 0.0, high_pass_previous: 0.0, low_pass_state: 0.0, delay: vec![0.0; SAMPLE_RATE as usize], delay_index: 0 }
    }

    fn process(&mut self, dry: f32, controls: &Controls) -> f32 {
        let (input_gain, drive, gate, floor_gain, low_cut, high_cut, output_gain, delay_mix, delay_seconds, feedback) = match controls.preset.load(Ordering::Relaxed) {
            2 => (2.35, 13.5, 0.011, 0.008, 88.0, 7100.0, 0.4, 0.018, 0.19, 0.10),
            1 => (1.75, 4.8, 0.006, 0.025, 78.0, 8200.0, 0.52, 0.025, 0.22, 0.13),
            _ => (1.05, 0.35, 0.004, 0.065, 70.0, 11500.0, 0.72, 0.03, 0.12, 0.08),
        };
        let dry = dry.clamp(-1.0, 1.0);
        let level = dry.abs();
        self.detector_envelope += (level - self.detector_envelope) * if level > self.detector_envelope { 0.09 } else { 0.00045 };
        if !self.gate_open && self.detector_envelope < gate * 1.8 {
            let observed = self.detector_envelope.min(gate * 0.65);
            self.noise_floor = (self.noise_floor + (observed - self.noise_floor) * 0.00008).clamp(0.00025, gate * 0.65);
        }
        let open_threshold = gate.max(self.noise_floor * 2.7);
        let close_threshold = (gate * 0.58).max(self.noise_floor * 1.8);
        if self.detector_envelope >= open_threshold { self.gate_open = true; self.gate_hold_samples = SAMPLE_RATE as usize / 25; }
        else if self.gate_hold_samples > 0 { self.gate_hold_samples -= 1; }
        else if self.detector_envelope < close_threshold { self.gate_open = false; }
        let ratio = (self.detector_envelope / open_threshold.max(0.000001)).clamp(0.0, 1.0);
        let floor_target = if self.gate_open { 1.0 } else { floor_gain + (1.0 - floor_gain) * ratio * ratio };
        let target = 1.0 - controls.noise().clamp(0.0, 1.0) * (1.0 - floor_target);
        self.expander_gain += (target - self.expander_gain) * if target > self.expander_gain { 0.075 } else { 0.00055 };
        let hp_alpha = 1.0 / (1.0 + 2.0 * PI * low_cut / SAMPLE_RATE as f32);
        let high_passed = hp_alpha * (self.high_pass_state + dry - self.high_pass_previous);
        self.high_pass_state = high_passed;
        self.high_pass_previous = dry;
        let shaped = (high_passed * input_gain * (1.0 + drive)).tanh() / (1.0 + drive).tanh();
        let lp_alpha = 1.0 - (-2.0 * PI * high_cut / SAMPLE_RATE as f32).exp();
        self.low_pass_state += (shaped - self.low_pass_state) * lp_alpha;
        let delay_samples = ((delay_seconds * SAMPLE_RATE as f32) as usize).clamp(1, self.delay.len() - 1);
        let read_index = (self.delay_index + self.delay.len() - delay_samples) % self.delay.len();
        let echo = self.delay[read_index];
        let expanded = self.low_pass_state * self.expander_gain;
        self.delay[self.delay_index] = expanded + echo * feedback;
        self.delay_index = (self.delay_index + 1) % self.delay.len();
        if !controls.enabled.load(Ordering::Relaxed) { return 0.0; }
        ((expanded * (1.0 - delay_mix) + echo * delay_mix) * output_gain * controls.volume()).mul_add(1.15, 0.0).tanh()
    }
}

fn preset_id(value: &str) -> u8 { match value { "crunch" => 1, "high-gain" => 2, _ => 0 } }
fn preset_name(value: u8) -> &'static str { match value { 1 => "crunch", 2 => "high-gain", _ => "clean" } }

fn detect_pitch(samples: &[f32]) -> (f64, f64) {
    if samples.len() < 1024 { return (0.0, 0.0); }
    let mean = samples.iter().map(|&v| v as f64).sum::<f64>() / samples.len() as f64;
    let rms = (samples.iter().map(|&v| (v as f64 - mean).powi(2)).sum::<f64>() / samples.len() as f64).sqrt();
    if rms < 0.006 { return (0.0, 0.0); }
    let min_lag = SAMPLE_RATE as usize / 1200;
    let max_lag = (SAMPLE_RATE as usize / 55).min(samples.len() / 2 - 1);
    let analysis_len = samples.len() / 2;
    let mut normalized = vec![1.0; max_lag + 1];
    let mut running = 0.0;
    for lag in 1..=max_lag {
        let mut difference = 0.0;
        for index in 0..analysis_len {
            let delta = (samples[index] as f64 - mean) - (samples[index + lag] as f64 - mean);
            difference += delta * delta;
        }
        running += difference;
        normalized[lag] = if running > 0.0 { difference * lag as f64 / running } else { 1.0 };
    }
    let mut best = (min_lag..max_lag).find(|&lag| normalized[lag] < 0.16 && normalized[lag] <= normalized[lag + 1]);
    if best.is_none() { best = (min_lag..=max_lag).min_by(|&a, &b| normalized[a].total_cmp(&normalized[b])); }
    let Some(lag) = best else { return (0.0, 0.0); };
    let confidence = 1.0 - normalized[lag];
    if confidence < 0.62 { return (0.0, confidence.max(0.0)); }
    let left = normalized[lag.saturating_sub(1).max(min_lag)];
    let center = normalized[lag];
    let right = normalized[(lag + 1).min(max_lag)];
    let divisor = left - 2.0 * center + right;
    let refined = if divisor.abs() > 1e-12 { lag as f64 + (left - right) / (2.0 * divisor) } else { lag as f64 };
    (SAMPLE_RATE as f64 / refined, confidence)
}

fn detect_polyphonic(samples: &[f32]) -> Vec<Pitch> {
    if samples.len() < 256 { return Vec::new(); }
    let rms = (samples.iter().map(|v| (*v as f64).powi(2)).sum::<f64>() / samples.len() as f64).sqrt();
    if rms < 0.008 { return Vec::new(); }
    let mean = samples.iter().map(|&v| v as f64).sum::<f64>() / samples.len() as f64;
    let mut amplitudes = Vec::new();
    for midi in 40..=76 {
        let frequency = 440.0 * 2_f64.powf((midi as f64 - 69.0) / 12.0);
        let amplitude = [-22.0, 0.0, 22.0].iter().map(|cents| spectral_amplitude(samples, mean, frequency * 2_f64.powf(cents / 1200.0))).fold(0.0, f64::max);
        amplitudes.push((midi, amplitude));
    }
    let mut sorted = amplitudes.iter().map(|(_, value)| *value).collect::<Vec<_>>();
    sorted.sort_by(f64::total_cmp);
    let floor = sorted[sorted.len() * 45 / 100];
    let peak = sorted.last().copied().unwrap_or(0.0);
    if peak <= 0.0 { return Vec::new(); }
    let mut candidates = amplitudes.iter().enumerate().filter(|(index, (_, amplitude))| {
        let left = index.checked_sub(1).map(|i| amplitudes[i].1).unwrap_or(0.0);
        let right = amplitudes.get(index + 1).map(|value| value.1).unwrap_or(0.0);
        *amplitude >= peak * 0.075 && *amplitude >= floor * 2.6 && *amplitude >= left * 0.82 && *amplitude >= right * 0.82
    }).map(|(_, value)| *value).collect::<Vec<_>>();
    candidates.sort_by(|a, b| b.1.total_cmp(&a.1));
    candidates.truncate(6);
    candidates.sort_by_key(|value| value.0);
    candidates.into_iter().map(|(midi, amplitude)| Pitch { midi, note: midi_note(midi), frequency: round3(440.0 * 2_f64.powf((midi as f64 - 69.0) / 12.0)), strength: round3(amplitude / peak) }).collect()
}

fn spectral_amplitude(samples: &[f32], mean: f64, frequency: f64) -> f64 {
    let angular = 2.0 * std::f64::consts::PI * frequency / SAMPLE_RATE as f64;
    let mut real = 0.0; let mut imaginary = 0.0; let mut window_sum = 0.0;
    for (index, &sample) in samples.iter().enumerate() {
        let window = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * index as f64 / (samples.len() - 1) as f64).cos();
        let phase = angular * index as f64;
        let value = (sample as f64 - mean) * window;
        real += value * phase.cos(); imaginary -= value * phase.sin(); window_sum += window;
    }
    (real * real + imaginary * imaginary).sqrt() / window_sum.max(1.0)
}

fn midi_note(midi: i32) -> String {
    const NAMES: [&str; 12] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    format!("{}{}", NAMES[midi.rem_euclid(12) as usize], midi / 12 - 1)
}
fn round3(value: f64) -> f64 { (value * 1000.0).round() / 1000.0 }

fn write_json(value: Value) { let mut stdout = io::stdout().lock(); let _ = writeln!(stdout, "{value}"); let _ = stdout.flush(); }
fn arg_value(args: &[String], key: &str) -> Option<String> { args.iter().position(|value| value == key).and_then(|index| args.get(index + 1)).cloned() }

fn self_test() -> bool {
    let samples = (0..PITCH_WINDOW).map(|index| 0.2 * (2.0 * PI * 82.4069 * index as f32 / SAMPLE_RATE as f32).sin()).collect::<Vec<_>>();
    let (pitch, confidence) = detect_pitch(&samples);
    let controls = Controls::new("crunch", 0.25, 1.0); controls.enabled.store(true, Ordering::Relaxed);
    let mut processor = ToneProcessor::new();
    let output_peak = samples.iter().map(|&sample| processor.process(sample, &controls).abs()).fold(0.0, f32::max);
    let passed = (pitch - 82.4069).abs() < 1.0 && confidence > 0.8 && output_peak > 0.001 && output_peak <= 1.0;
    write_json(json!({ "type": "self-test", "passed": passed, "engine": "riffpath-pipewire", "pitchHz": round3(pitch), "confidence": round3(confidence), "outputPeak": round3(output_peak as f64) }));
    passed
}

fn run_linux(args: &[String]) -> Result<(), String> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    let host_id = cpal::available_hosts().into_iter().find(|id| id.name().eq_ignore_ascii_case("pipewire")).ok_or("Backend PipeWire CPAL non disponibile")?;
    let host = cpal::host_from_id(host_id).map_err(|error| format!("PipeWire: {error}"))?;
    let input_device = host.default_input_device().ok_or("Nessun ingresso PipeWire predefinito")?;
    let output_device = host.default_output_device().ok_or("Nessuna uscita PipeWire predefinita")?;
    let input_name = input_device.to_string();
    let output_name = output_device.to_string();
    if args.iter().any(|value| value == "--list") {
        write_json(json!({ "type": "drivers", "backend": "pipewire", "drivers": [format!("PipeWire · {input_name} → {output_name}")] }));
        return Ok(());
    }
    let input_supported = input_device.supported_input_configs().map_err(|error| error.to_string())?.find(|range| range.sample_format() == cpal::SampleFormat::F32 && range.min_sample_rate() <= SAMPLE_RATE && range.max_sample_rate() >= SAMPLE_RATE).ok_or("L'ingresso PipeWire non espone float32 a 48 kHz")?;
    let output_supported = output_device.supported_output_configs().map_err(|error| error.to_string())?.find(|range| range.sample_format() == cpal::SampleFormat::F32 && range.min_sample_rate() <= SAMPLE_RATE && range.max_sample_rate() >= SAMPLE_RATE).ok_or("L'uscita PipeWire non espone float32 a 48 kHz")?;
    let input_channels = input_supported.channels();
    let output_channels = output_supported.channels();
    let buffer_frames = std::env::var("RIFFPATH_AUDIO_BUFFER_FRAMES").ok().and_then(|value| value.parse::<u32>().ok()).unwrap_or(128).clamp(64, 1024);
    let input_config = cpal::StreamConfig { channels: input_channels, sample_rate: SAMPLE_RATE, buffer_size: cpal::BufferSize::Fixed(buffer_frames) };
    let output_config = cpal::StreamConfig { channels: output_channels, sample_rate: SAMPLE_RATE, buffer_size: cpal::BufferSize::Fixed(buffer_frames) };
    let selected_channel = arg_value(args, "--input").and_then(|value| value.parse::<usize>().ok()).unwrap_or(1).saturating_sub(1).min(input_channels.saturating_sub(1) as usize);
    let preset = arg_value(args, "--preset").unwrap_or_else(|| "clean".into());
    let volume = arg_value(args, "--volume").and_then(|v| v.parse().ok()).unwrap_or(0.35);
    let noise = arg_value(args, "--noise").and_then(|v| v.parse().ok()).unwrap_or(0.85);
    let controls = Arc::new(Controls::new(&preset, volume, noise));
    let dry_ring = Arc::new(BroadcastRing::new());
    let monitor_ring = Arc::new(BroadcastRing::new());
    let started = Instant::now();

    let input_controls = controls.clone(); let input_dry = dry_ring.clone(); let input_monitor = monitor_ring.clone();
    let mut tone = ToneProcessor::new();
    let input_stream = input_device.build_input_stream(input_config, move |data: &[f32], _| {
        for frame in data.chunks(input_channels as usize) {
            let dry = frame.get(selected_channel).copied().unwrap_or(0.0);
            input_dry.push(dry);
            input_monitor.push(tone.process(dry, &input_controls));
        }
    }, { let controls = controls.clone(); move |_| { controls.xruns.fetch_add(1, Ordering::Relaxed); } }, None).map_err(|error| format!("Ingresso PipeWire: {error}"))?;

    let target_latency = buffer_frames as usize * 2; let mut monitor_cursor = 0usize;
    let output_stream = output_device.build_output_stream(output_config, move |data: &mut [f32], _| {
        for frame in data.chunks_mut(output_channels as usize) {
            let sample = monitor_ring.read(&mut monitor_cursor, target_latency);
            frame.fill(sample);
        }
    }, { let controls = controls.clone(); move |_| { controls.xruns.fetch_add(1, Ordering::Relaxed); } }, None).map_err(|error| format!("Uscita PipeWire: {error}"))?;

    input_stream.play().map_err(|error| error.to_string())?;
    output_stream.play().map_err(|error| error.to_string())?;
    let buffer_ms = buffer_frames as f64 * 1000.0 / SAMPLE_RATE as f64;
    write_json(json!({ "type": "ready", "backend": "pipewire", "driver": format!("PipeWire · {input_name} → {output_name}"), "sampleRate": SAMPLE_RATE, "bufferFrames": buffer_frames, "bufferMs": round3(buffer_ms), "analysisWindowFrames": PITCH_WINDOW, "polyphonicWindowFrames": POLYPHONIC_WINDOW, "telemetryHz": 20, "playbackLatencyMs": round3(buffer_ms * 3.0), "inputChannels": input_channels, "outputChannels": output_channels, "inputName": input_name, "outputs": [output_name], "enabled": false, "preset": preset, "volume": volume, "noiseReduction": noise, "hostTimeMs": started.elapsed().as_secs_f64() * 1000.0 }));

    let analysis_controls = controls.clone(); let analysis_ring = dry_ring.clone();
    let analysis_thread = thread::spawn(move || {
        let mut sequence = 0_u64; let mut previous_level = 0.0_f64; let mut last_onset = -1000.0_f64;
        while !analysis_controls.stopped.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(50));
            let analysis_started = Instant::now();
            let pitch_samples = analysis_ring.latest(PITCH_WINDOW);
            let poly_samples = analysis_ring.latest(POLYPHONIC_WINDOW);
            let level = if pitch_samples.is_empty() { 0.0 } else { pitch_samples.iter().map(|v| v.abs() as f64).fold(0.0, f64::max) };
            let now = started.elapsed().as_secs_f64() * 1000.0;
            let onset = level > 0.006 && level > previous_level * 1.38 + 0.0015 && now - last_onset >= 72.0;
            if onset { last_onset = now; }
            previous_level = level.max(previous_level * 0.82);
            let (pitch, confidence) = detect_pitch(&pitch_samples);
            let pitches = detect_polyphonic(&poly_samples);
            sequence += 1;
            let latency = analysis_started.elapsed().as_secs_f64() * 1000.0;
            write_json(json!({ "type": "telemetry", "sequence": sequence, "capturedAtMs": now - PITCH_WINDOW as f64 * 500.0 / SAMPLE_RATE as f64, "analyzedAtMs": now, "onsetAtMs": if onset { now } else { last_onset.max(0.0) }, "sentAtMs": started.elapsed().as_secs_f64() * 1000.0, "level": round3(level), "pitchHz": round3(pitch), "confidence": round3(confidence), "onset": onset, "pitches": pitches, "analysisLatencyMs": round3(latency), "xruns": analysis_controls.xruns.load(Ordering::Relaxed) }));
        }
    });

    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(command) = serde_json::from_str::<Value>(&line) else { continue; };
        match command.get("command").and_then(Value::as_str) {
            Some("stop") => break,
            Some("monitor") => controls.enabled.store(command.get("enabled").and_then(Value::as_bool).unwrap_or(false), Ordering::Relaxed),
            Some("preset") => controls.preset.store(preset_id(command.get("value").and_then(Value::as_str).unwrap_or("clean")), Ordering::Relaxed),
            Some("volume") => controls.volume_bits.store((command.get("value").and_then(Value::as_f64).unwrap_or(0.35) as f32).clamp(0.0, 0.85).to_bits(), Ordering::Relaxed),
            Some("noise") => controls.noise_bits.store((command.get("value").and_then(Value::as_f64).unwrap_or(0.85) as f32).clamp(0.0, 1.0).to_bits(), Ordering::Relaxed),
            Some("control-panel") => write_json(json!({ "type": "error", "message": "PipeWire non espone un pannello driver; usa wpctl o qpwgraph." })),
            Some("status") => write_json(json!({ "type": "status", "backend": "pipewire", "enabled": controls.enabled.load(Ordering::Relaxed), "preset": preset_name(controls.preset.load(Ordering::Relaxed)), "xruns": controls.xruns.load(Ordering::Relaxed) })),
            _ => {}
        }
    }
    controls.stopped.store(true, Ordering::Relaxed);
    let _ = analysis_thread.join();
    drop(input_stream); drop(output_stream);
    Ok(())
}

fn main() {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    if args.iter().any(|value| value == "--self-test") { std::process::exit(if self_test() { 0 } else { 2 }); }
    if cfg!(not(target_os = "linux")) { write_json(json!({ "type": "error", "message": "L'host PipeWire può essere eseguito solo su Linux" })); std::process::exit(1); }
    if let Err(message) = run_linux(&args) { write_json(json!({ "type": "error", "message": message })); std::process::exit(1); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detects_low_e() {
        let samples = (0..PITCH_WINDOW).map(|index| 0.2 * (2.0 * PI * 82.4069 * index as f32 / SAMPLE_RATE as f32).sin()).collect::<Vec<_>>();
        let (frequency, confidence) = detect_pitch(&samples);
        assert!((frequency - 82.4069).abs() < 1.0);
        assert!(confidence > 0.8);
    }
    #[test]
    fn ring_keeps_independent_readers() {
        let ring = BroadcastRing::new();
        for index in 0..256 { ring.push(index as f32); }
        let mut first = 0; let mut second = 0;
        assert_eq!(ring.read(&mut first, 128), 128.0);
        assert_eq!(ring.read(&mut second, 64), 192.0);
    }
}

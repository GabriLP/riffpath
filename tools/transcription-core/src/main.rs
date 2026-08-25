use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{self, Read};
use std::path::Path;

const DEFAULT_TUNING: [i16; 6] = [64, 59, 55, 50, 45, 40];
const MAX_ASSIGNMENTS: usize = 64;
const BASIC_PITCH_SAMPLES: usize = 43_844;
const BASIC_PITCH_HOP: usize = BASIC_PITCH_SAMPLES - 30 * 256;
const BASIC_PITCH_BINS: usize = 88;
const BASIC_PITCH_CONTOUR_BINS: usize = BASIC_PITCH_BINS * 3;
const BASIC_PITCH_OUTPUT_FRAMES: usize = 172;
const BASIC_PITCH_TRIM_FRAMES: usize = 15;
const CONTOUR_TOLERANCE_BINS: isize = 25;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InputNote {
    pitch_midi: i16,
    start_time_seconds: f64,
    duration_seconds: f64,
    onset_group: Option<i64>,
    confidence: Option<f64>,
    technique: Option<String>,
    link_id: Option<i64>,
    bend_semitones: Option<f64>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preference {
    pitch_midi: i16,
    string: u8,
    fret: u8,
    weight: f64,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Evidence {
    note_index: usize,
    string: u8,
    fret: u8,
    weight: f64,
    source: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    notes: Vec<InputNote>,
    tuning: Option<Vec<i16>>,
    max_fret: Option<u8>,
    capo: Option<u8>,
    preferences: Option<Vec<Preference>>,
    evidence: Option<Vec<Evidence>>,
}

#[derive(Clone, Copy, Serialize, PartialEq, Eq)]
struct Position {
    string: u8,
    fret: u8,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OutputNote {
    note_index: usize,
    string: Option<u8>,
    fret: Option<u8>,
    assignment_confidence: f64,
    evidence_sources: Vec<String>,
    review_reason: Option<&'static str>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Response {
    version: &'static str,
    engine: &'static str,
    notes: Vec<OutputNote>,
    playable_notes: usize,
    evidence_applied: usize,
}

#[derive(Clone)]
struct Assignment {
    positions: Vec<Position>,
    cost: f64,
    center_fret: f64,
    center_string: f64,
}

struct Group {
    indices: Vec<usize>,
    assignments: Vec<Assignment>,
}

fn candidates(pitch: i16, tuning: &[i16], max_fret: u8, capo: u8) -> Vec<Position> {
    tuning.iter().enumerate().filter_map(|(index, open)| {
        let fret = pitch - open - capo as i16;
        (fret >= 0 && fret <= max_fret as i16).then_some(Position { string: index as u8 + 1, fret: fret as u8 })
    }).collect()
}

fn assignment_cost(indices: &[usize], positions: &[Position], request: &Request) -> Assignment {
    let fretted: Vec<f64> = positions.iter().filter(|p| p.fret > 0).map(|p| p.fret as f64).collect();
    let min = fretted.iter().copied().fold(f64::INFINITY, f64::min);
    let max = fretted.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let span = if fretted.is_empty() { 0.0 } else { max - min };
    let center_fret = if fretted.is_empty() { 0.0 } else { fretted.iter().sum::<f64>() / fretted.len() as f64 };
    let center_string = positions.iter().map(|p| p.string as f64).sum::<f64>() / positions.len() as f64;
    let stretch = if span <= 4.0 { span * 0.35 } else { 1.4 + (span - 4.0) * 3.0 };
    let high = positions.iter().map(|p| p.fret.saturating_sub(12) as f64 * 0.3).sum::<f64>();
    let open_bonus = positions.iter().filter(|p| p.fret == 0).count() as f64 * -0.18;
    let crossing = positions.windows(2).filter(|pair| pair[1].string >= pair[0].string).count() as f64 * 2.5;
    let mut learned = 0.0;
    for (local, position) in positions.iter().enumerate() {
        let note_index = indices[local];
        let note = &request.notes[note_index];
        if note.bend_semitones.unwrap_or(0.0) > 0.0 && position.fret == 0 { learned -= 3.5; }
        for preference in request.preferences.as_deref().unwrap_or(&[]) {
            if preference.pitch_midi == request.notes[note_index].pitch_midi && preference.string == position.string && preference.fret == position.fret {
                learned += (preference.weight * 0.4).min(2.5);
            }
        }
        for evidence in request.evidence.as_deref().unwrap_or(&[]) {
            if evidence.note_index == note_index && evidence.string == position.string && evidence.fret == position.fret {
                learned += evidence.weight.clamp(0.0, 5.0) * 1.4;
            }
        }
    }
    Assignment { positions: positions.to_vec(), cost: stretch + high + open_bonus + crossing - learned, center_fret, center_string }
}

fn build_assignments(indices: &[usize], request: &Request, tuning: &[i16], max_fret: u8, capo: u8) -> Vec<Assignment> {
    if indices.is_empty() || indices.len() > tuning.len() { return vec![]; }
    let options: Vec<Vec<Position>> = indices.iter().map(|&i| candidates(request.notes[i].pitch_midi, tuning, max_fret, capo)).collect();
    if options.iter().any(Vec::is_empty) { return vec![]; }
    let mut result = Vec::new();
    fn visit(local: usize, options: &[Vec<Position>], used: &mut HashSet<u8>, positions: &mut Vec<Position>, result: &mut Vec<Vec<Position>>) {
        if local == options.len() { result.push(positions.clone()); return; }
        for position in &options[local] {
            if used.insert(position.string) {
                positions.push(*position);
                visit(local + 1, options, used, positions, result);
                positions.pop();
                used.remove(&position.string);
            }
        }
    }
    let mut combinations = Vec::new();
    visit(0, &options, &mut HashSet::new(), &mut Vec::new(), &mut combinations);
    for positions in combinations { result.push(assignment_cost(indices, &positions, request)); }
    result.sort_by(|a, b| a.cost.total_cmp(&b.cost));
    result.truncate(MAX_ASSIGNMENTS);
    result
}

fn transition(before: &Assignment, after: &Assignment, before_group: &Group, after_group: &Group, request: &Request) -> f64 {
    let fret_move = (before.center_fret - after.center_fret).abs();
    let string_move = (before.center_string - after.center_string).abs();
    let mut technique_penalty = 0.0;
    for (before_local, before_index) in before_group.indices.iter().enumerate() {
        for (after_local, after_index) in after_group.indices.iter().enumerate() {
            let before_note = &request.notes[*before_index];
            let after_note = &request.notes[*after_index];
            let explicit_link = before_note.link_id.is_some() && before_note.link_id == after_note.link_id;
            let technique_link = before_note.technique.as_deref().is_some_and(|value| matches!(value, "slide" | "hammer-on" | "pull-off" | "legato"));
            if (explicit_link || technique_link) && before.positions[before_local].string != after.positions[after_local].string { technique_penalty += 9.0; }
        }
    }
    fret_move * 0.72 + string_move * 0.16 + (fret_move - 5.0).max(0.0) * 1.8 + technique_penalty
}

fn optimize(request: &Request) -> Response {
    let tuning = request.tuning.as_deref().filter(|v| !v.is_empty()).unwrap_or(&DEFAULT_TUNING);
    let max_fret = request.max_fret.unwrap_or(24).clamp(1, 36);
    let capo = request.capo.unwrap_or(0).min(12);
    let mut grouped: HashMap<i64, Vec<usize>> = HashMap::new();
    for (index, note) in request.notes.iter().enumerate() {
        let fallback = 1_000_000 + index as i64;
        grouped.entry(note.onset_group.unwrap_or(fallback)).or_default().push(index);
    }
    let mut groups: Vec<Group> = grouped.into_values().map(|mut indices| {
        indices.sort_by_key(|&i| request.notes[i].pitch_midi);
        let assignments = build_assignments(&indices, request, tuning, max_fret, capo);
        Group { indices, assignments }
    }).collect();
    groups.sort_by(|a, b| request.notes[a.indices[0]].start_time_seconds.total_cmp(&request.notes[b.indices[0]].start_time_seconds));

    let playable: Vec<&Group> = groups.iter().filter(|g| !g.assignments.is_empty()).collect();
    let mut chosen: Vec<usize> = vec![0; playable.len()];
    if !playable.is_empty() {
        let mut costs: Vec<Vec<f64>> = playable.iter().map(|g| vec![f64::INFINITY; g.assignments.len()]).collect();
        let mut previous: Vec<Vec<usize>> = playable.iter().map(|g| vec![usize::MAX; g.assignments.len()]).collect();
        for (i, assignment) in playable[0].assignments.iter().enumerate() { costs[0][i] = assignment.cost; }
        for group in 1..playable.len() {
            for (current_index, current) in playable[group].assignments.iter().enumerate() {
                for (before_index, before) in playable[group - 1].assignments.iter().enumerate() {
                    let candidate = costs[group - 1][before_index] + current.cost + transition(before, current, playable[group - 1], playable[group], request);
                    if candidate < costs[group][current_index] { costs[group][current_index] = candidate; previous[group][current_index] = before_index; }
                }
            }
        }
        let mut cursor = costs.last().unwrap().iter().enumerate().min_by(|a, b| a.1.total_cmp(b.1)).map(|v| v.0).unwrap_or(0);
        for group in (0..playable.len()).rev() {
            chosen[group] = cursor;
            if group > 0 { cursor = previous[group][cursor]; }
        }
    }

    let mut position_by_note: HashMap<usize, (Position, f64)> = HashMap::new();
    for (group_index, group) in playable.iter().enumerate() {
        let selected = &group.assignments[chosen[group_index]];
        let runner_cost = group.assignments.iter().enumerate().filter(|(i, _)| *i != chosen[group_index]).map(|(_, a)| a.cost).fold(f64::INFINITY, f64::min);
        let margin = if runner_cost.is_finite() { runner_cost - selected.cost } else { 4.0 };
        let confidence = (0.55 + margin.max(0.0).min(4.0) * 0.1).min(0.95);
        for (local, &note_index) in group.indices.iter().enumerate() { position_by_note.insert(note_index, (selected.positions[local], confidence)); }
    }

    let mut evidence_applied = 0;
    let notes = request.notes.iter().enumerate().map(|(note_index, note)| {
        if let Some((position, assignment_confidence)) = position_by_note.get(&note_index) {
            let sources: Vec<String> = request.evidence.as_deref().unwrap_or(&[]).iter().filter(|e| e.note_index == note_index && e.string == position.string && e.fret == position.fret).filter_map(|e| e.source.clone()).collect();
            if !sources.is_empty() { evidence_applied += 1; }
            let input_confidence = note.confidence.unwrap_or(0.5).clamp(0.0, 1.0);
            let duration_signal = (note.duration_seconds / 0.12).clamp(0.0, 1.0);
            OutputNote { note_index, string: Some(position.string), fret: Some(position.fret), assignment_confidence: ((assignment_confidence + input_confidence + duration_signal) / 3.0 * 1000.0).round() / 1000.0, evidence_sources: sources, review_reason: None }
        } else {
            OutputNote { note_index, string: None, fret: None, assignment_confidence: 0.0, evidence_sources: vec![], review_reason: Some("unplayable") }
        }
    }).collect::<Vec<_>>();
    Response { version: "1", engine: "riffpath-rust-dp", playable_notes: position_by_note.len(), evidence_applied, notes }
}

fn create_onnx_session(model_path: &Path) -> Result<(ort::session::Session, &'static str), String> {
    use ort::session::Session;
    #[cfg(windows)]
    let accelerated = {
        use ort::ep::{DirectML, ExecutionProvider};
        DirectML::default().is_available().unwrap_or(false).then(|| {
            Session::builder().ok()?
                .with_execution_providers([DirectML::default().build().error_on_failure()]).ok()?
                .commit_from_file(model_path).ok()
        }).flatten()
    };
    #[cfg(not(windows))]
    let accelerated: Option<Session> = None;
    match accelerated {
        Some(session) => (session, "directml"),
        None => (Session::builder()
            .map_err(|error| format!("ONNX builder: {error}"))?
            .commit_from_file(model_path)
            .map_err(|error| format!("ONNX model: {error}"))?, "cpu"),
    }.pipe(Ok)
}

trait Pipe: Sized { fn pipe<T>(self, f: impl FnOnce(Self) -> T) -> T { f(self) } }
impl<T> Pipe for T {}

fn probe_onnx_model(model_path: &Path) -> Result<serde_json::Value, String> {
    use ort::value::Tensor;
    let (mut session, provider) = create_onnx_session(model_path)?;
    let input_name = session.inputs().first().map(|input| input.name().to_owned()).ok_or("ONNX model without inputs")?;
    let input = Tensor::from_array(([1_usize, BASIC_PITCH_SAMPLES, 1_usize], vec![0_f32; BASIC_PITCH_SAMPLES]))
        .map_err(|error| format!("ONNX input: {error}"))?;
    let outputs = session.run(ort::inputs![input_name.as_str() => input])
        .map_err(|error| format!("ONNX inference: {error}"))?;
    let shapes = outputs.iter().map(|(name, output)| {
        let shape = output.try_extract_tensor::<f32>()
            .map(|(shape, _)| shape.iter().copied().collect::<Vec<_>>())
            .unwrap_or_default();
        serde_json::json!({ "name": name, "shape": shape })
    }).collect::<Vec<_>>();
    Ok(serde_json::json!({
        "passed": outputs.len() == 3,
        "engine": "basic-pitch-onnx-rust",
        "provider": provider,
        "sampleRate": 22_050,
        "windowSamples": BASIC_PITCH_SAMPLES,
        "outputs": shapes
    }))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InferredNote {
    pitch_midi: i16,
    start_time_seconds: f64,
    duration_seconds: f64,
    amplitude: f32,
    confidence: f32,
    pitch_bends: Vec<i8>,
}

fn model_frame_time(frame: usize) -> f64 {
    const SAMPLE_RATE: f64 = 22_050.0;
    const FFT_HOP: f64 = 256.0;
    const WINDOW_OFFSET: f64 = (FFT_HOP / SAMPLE_RATE) * (172.0 - 43_844.0 / FFT_HOP) + 0.0018;
    frame as f64 * FFT_HOP / SAMPLE_RATE - WINDOW_OFFSET * (frame / BASIC_PITCH_OUTPUT_FRAMES) as f64
}

fn pitch_bends_for_note(contours: &[Vec<f32>], start: usize, end: usize, pitch: usize) -> Vec<i8> {
    let center = (pitch * 3) as isize;
    contours[start..end].iter().map(|row| {
        let mut best = (0_isize, f32::NEG_INFINITY);
        for delta in -CONTOUR_TOLERANCE_BINS..=CONTOUR_TOLERANCE_BINS {
            let index = center + delta;
            if index < 0 || index >= row.len() as isize { continue; }
            let gaussian = (-0.5 * (delta as f32 / 5.0).powi(2)).exp();
            let score = row[index as usize] * gaussian;
            if score > best.1 { best = (delta, score); }
        }
        best.0.clamp(i8::MIN as isize, i8::MAX as isize) as i8
    }).collect()
}

fn extract_notes(mut frames: Vec<Vec<f32>>, onsets: Vec<Vec<f32>>, contours: Vec<Vec<f32>>) -> Vec<InferredNote> {
    if frames.is_empty() { return vec![]; }
    let frame_count = frames.len();
    let onset_max = onsets.iter().flatten().copied().fold(0_f32, f32::max);
    let mut frame_diff = vec![vec![0_f32; BASIC_PITCH_BINS]; frame_count];
    let mut diff_max = 0_f32;
    for time in 2..frame_count {
        for pitch in 0..BASIC_PITCH_BINS {
            let diff = (frames[time][pitch] - frames[time - 1][pitch])
                .min(frames[time][pitch] - frames[time - 2][pitch]).max(0.0);
            frame_diff[time][pitch] = diff;
            diff_max = diff_max.max(diff);
        }
    }
    let scale = if diff_max > 0.0 { onset_max / diff_max } else { 0.0 };
    let mut starts = Vec::new();
    for time in 1..frame_count.saturating_sub(1) {
        for pitch in 14..=68 {
            let inferred = onsets[time][pitch].max(frame_diff[time][pitch] * scale);
            let before = onsets[time - 1][pitch].max(frame_diff[time - 1][pitch] * scale);
            let after = onsets[time + 1][pitch].max(frame_diff[time + 1][pitch] * scale);
            if inferred > 0.35 && inferred > before && inferred > after { starts.push((time, pitch)); }
        }
    }
    starts.reverse();
    let mut notes = Vec::new();
    for (start, pitch) in starts {
        if start >= frame_count - 1 { continue; }
        let mut end = start + 1;
        let mut below = 0;
        while end < frame_count - 1 && below < 11 {
            if frames[end][pitch] < 0.25 { below += 1; } else { below = 0; }
            end += 1;
        }
        end = end.saturating_sub(below);
        if end.saturating_sub(start) <= 5 { continue; }
        let amplitude = frames[start..end].iter().map(|row| row[pitch]).sum::<f32>() / (end - start) as f32;
        let onset_strength = onsets[start][pitch].max(frame_diff[start][pitch] * scale);
        let persistence = frames[start..end].iter().filter(|row| row[pitch] >= 0.32).count() as f32 / (end - start) as f32;
        let peak = frames[start..end].iter().map(|row| row[pitch]).fold(0_f32, f32::max);
        // Independent evidence from the onset head, sustained frame head and
        // temporal persistence. Downstream code can now distinguish a loud
        // harmonic from a confidently identified fundamental.
        let confidence = (onset_strength * 0.45 + peak * 0.3 + persistence * 0.25).clamp(0.0, 1.0);
        let pitch_bends = if contours.len() >= end {
            pitch_bends_for_note(&contours, start, end, pitch)
        } else {
            vec![]
        };
        for row in &mut frames[start..end] {
            row[pitch] = 0.0;
            if pitch > 0 { row[pitch - 1] = 0.0; }
            if pitch + 1 < BASIC_PITCH_BINS { row[pitch + 1] = 0.0; }
        }
        notes.push(InferredNote { pitch_midi: pitch as i16 + 21, start_time_seconds: model_frame_time(start).max(0.0), duration_seconds: (model_frame_time(end) - model_frame_time(start)).max(0.0), amplitude, confidence, pitch_bends });
    }
    notes.sort_by(|a, b| a.start_time_seconds.total_cmp(&b.start_time_seconds).then(a.pitch_midi.cmp(&b.pitch_midi)));
    notes
}

fn transcribe_onnx(model_path: &Path, samples: &[f32]) -> Result<serde_json::Value, String> {
    use ort::value::Tensor;
    let (mut session, provider) = create_onnx_session(model_path)?;
    let mut padded = vec![0_f32; 15 * 256];
    padded.extend_from_slice(samples);
    let expected_frames = samples.len() * 86 / 22_050;
    let mut frames = Vec::with_capacity(expected_frames);
    let mut onsets = Vec::with_capacity(expected_frames);
    let mut contours = Vec::with_capacity(expected_frames);
    for start in (0..padded.len()).step_by(BASIC_PITCH_HOP) {
        if frames.len() >= expected_frames { break; }
        let mut window = vec![0_f32; BASIC_PITCH_SAMPLES];
        let count = (padded.len() - start).min(BASIC_PITCH_SAMPLES);
        window[..count].copy_from_slice(&padded[start..start + count]);
        let input_name = session.inputs()[0].name().to_owned();
        let input = Tensor::from_array(([1_usize, BASIC_PITCH_SAMPLES, 1_usize], window)).map_err(|error| error.to_string())?;
        let output = session.run(ort::inputs![input_name.as_str() => input]).map_err(|error| format!("ONNX inference: {error}"))?;
        let (_, contour_values) = output.get("StatefulPartitionedCall:0").ok_or("Missing contour output")?.try_extract_tensor::<f32>().map_err(|error| error.to_string())?;
        let (_, note_values) = output.get("StatefulPartitionedCall:1").ok_or("Missing note output")?.try_extract_tensor::<f32>().map_err(|error| error.to_string())?;
        let (_, onset_values) = output.get("StatefulPartitionedCall:2").ok_or("Missing onset output")?.try_extract_tensor::<f32>().map_err(|error| error.to_string())?;
        for time in BASIC_PITCH_TRIM_FRAMES..BASIC_PITCH_OUTPUT_FRAMES - BASIC_PITCH_TRIM_FRAMES {
            if frames.len() >= expected_frames { break; }
            let offset = time * BASIC_PITCH_BINS;
            frames.push(note_values[offset..offset + BASIC_PITCH_BINS].to_vec());
            onsets.push(onset_values[offset..offset + BASIC_PITCH_BINS].to_vec());
            let contour_offset = time * BASIC_PITCH_CONTOUR_BINS;
            contours.push(contour_values[contour_offset..contour_offset + BASIC_PITCH_CONTOUR_BINS].to_vec());
        }
    }
    let notes = extract_notes(frames, onsets, contours);
    Ok(serde_json::json!({ "engine": "basic-pitch-onnx-rust", "provider": provider, "notes": notes }))
}

fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    if let Some(index) = args.iter().position(|arg| arg == "--transcribe") {
        let Some(path) = args.get(index + 1) else { eprintln!("Missing ONNX model path"); std::process::exit(2); };
        let mut bytes = Vec::new();
        if io::stdin().read_to_end(&mut bytes).is_err() || bytes.len() % 4 != 0 || bytes.len() > 22_050 * 60 * 90 * 4 {
            eprintln!("Invalid raw float32 audio"); std::process::exit(2);
        }
        let samples = bytes.chunks_exact(4).map(|chunk| f32::from_le_bytes(chunk.try_into().unwrap())).collect::<Vec<_>>();
        match transcribe_onnx(Path::new(path), &samples) {
            Ok(result) => println!("{result}"),
            Err(error) => { eprintln!("{error}"); std::process::exit(2); }
        }
        return;
    }
    if let Some(index) = args.iter().position(|arg| arg == "--onnx-self-test") {
        let Some(path) = args.get(index + 1) else { eprintln!("Missing ONNX model path"); std::process::exit(2); };
        match probe_onnx_model(Path::new(path)) {
            Ok(result) => {
                let passed = result.get("passed").and_then(|value| value.as_bool()).unwrap_or(false);
                println!("{result}");
                if !passed { std::process::exit(1); }
            }
            Err(error) => { eprintln!("{error}"); std::process::exit(2); }
        }
        return;
    }
    if std::env::args().any(|arg| arg == "--self-test") {
        let request = Request { notes: vec![40, 42, 43, 45].into_iter().enumerate().map(|(i, pitch)| InputNote { pitch_midi: pitch, start_time_seconds: i as f64 * 0.5, duration_seconds: 0.4, onset_group: Some(i as i64), confidence: Some(0.9), technique: None, link_id: None, bend_semitones: None }).collect(), tuning: None, max_fret: None, capo: None, preferences: None, evidence: None };
        let result = optimize(&request);
        let passed = result.notes.iter().map(|n| (n.string, n.fret)).collect::<Vec<_>>() == vec![(Some(6), Some(0)), (Some(6), Some(2)), (Some(6), Some(3)), (Some(6), Some(5))];
        println!("{}", serde_json::json!({"passed": passed, "engine": result.engine, "notes": result.notes}));
        if !passed { std::process::exit(1); }
        return;
    }
    let mut input = String::new();
    if io::stdin().read_to_string(&mut input).is_err() { eprintln!("Cannot read stdin"); std::process::exit(2); }
    match serde_json::from_str::<Request>(&input) {
        Ok(request) if request.notes.len() <= 20_000 => println!("{}", serde_json::to_string(&optimize(&request)).unwrap()),
        Ok(_) => { eprintln!("Too many notes"); std::process::exit(2); }
        Err(error) => { eprintln!("Invalid request: {error}"); std::process::exit(2); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(pitches: &[i16]) -> Request {
        Request { notes: pitches.iter().enumerate().map(|(i, pitch)| InputNote { pitch_midi: *pitch, start_time_seconds: i as f64, duration_seconds: 0.5, onset_group: Some(i as i64), confidence: Some(0.8), technique: None, link_id: None, bend_semitones: None }).collect(), tuning: None, max_fret: None, capo: None, preferences: None, evidence: None }
    }

    #[test]
    fn keeps_a_low_riff_on_one_string() {
        let output = optimize(&request(&[40, 42, 43, 45]));
        assert_eq!(output.notes.iter().map(|n| (n.string, n.fret)).collect::<Vec<_>>(), vec![(Some(6), Some(0)), (Some(6), Some(2)), (Some(6), Some(3)), (Some(6), Some(5))]);
    }

    #[test]
    fn evidence_can_select_an_equivalent_position() {
        let mut input = request(&[60]);
        input.evidence = Some(vec![Evidence { note_index: 0, string: 3, fret: 5, weight: 3.0, source: Some("reference.gp5".into()) }]);
        let output = optimize(&input);
        assert_eq!((output.notes[0].string, output.notes[0].fret), (Some(3), Some(5)));
        assert_eq!(output.evidence_applied, 1);
    }

    #[test]
    fn capo_changes_the_open_string_pitch() {
        let mut input = request(&[42]);
        input.capo = Some(2);
        let output = optimize(&input);
        assert_eq!((output.notes[0].string, output.notes[0].fret), (Some(6), Some(0)));
    }
}

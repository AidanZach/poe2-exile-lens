use serde_json::{json, Value};

pub fn item(text: &str) -> Result<Value, String> {
    let lines: Vec<_> = text
        .lines()
        .map(str::trim)
        .filter(|x| !x.is_empty())
        .collect();
    let rarity_index = lines
        .iter()
        .position(|x| x.starts_with("Rarity: "))
        .ok_or("Paste an English item copied from the game (must contain Rarity:)")?;
    let mut names = Vec::new();
    for line in lines.iter().skip(rarity_index + 1) {
        if line.starts_with("--------") {
            break;
        }
        names.push(*line);
    }
    let item_level = lines
        .iter()
        .find_map(|x| x.strip_prefix("Item Level: "))
        .and_then(|x| x.parse::<u32>().ok());
    let modifiers: Vec<_> = lines
        .iter()
        .filter(|line| {
            let x = line.to_lowercase();
            [
                " to maximum life",
                "resistance",
                "movement speed",
                " to level of",
                "increased",
                "adds ",
                "spirit",
            ]
            .iter()
            .any(|term| x.contains(term))
                && !x.contains(':')
        })
        .copied()
        .collect();
    Ok(
        json!({"schema_version":1,"rarity":lines[rarity_index].trim_start_matches("Rarity: "),"name":names.first(),"base_type":names.last(),"item_level":item_level,"notable_lines":modifiers,"price":null,"valuation_status":"unknown_without_market_comparables","corrupted":lines.contains(&"Corrupted"),"unidentified":lines.contains(&"Unidentified")}),
    )
}

pub fn benchmark(request: &Value) -> Result<Value, String> {
    let values = request["frame_times_ms"]
        .as_array()
        .ok_or("frame_times_ms must be an array")?;
    let mut frames: Vec<f64> = values
        .iter()
        .map(|x| {
            x.as_f64()
                .filter(|n| n.is_finite() && *n > 0.0 && *n <= 60000.0)
                .ok_or("Every frame time must be a positive number <= 60000 ms")
        })
        .collect::<Result<_, _>>()?;
    if frames.len() < 2 {
        return Err("At least two frames are required".into());
    }
    frames.sort_by(f64::total_cmp);
    let quantile = |q: f64| {
        let pos = (frames.len() - 1) as f64 * q;
        let lo = pos.floor() as usize;
        let hi = pos.ceil() as usize;
        frames[lo] + (frames[hi] - frames[lo]) * (pos - lo as f64)
    };
    let worst_count = ((frames.len() as f64 * 0.01).ceil() as usize).max(1);
    let worst_mean = frames[frames.len() - worst_count..].iter().sum::<f64>() / worst_count as f64;
    Ok(
        json!({"schema_version":1,"samples":frames.len(),"duration_seconds":frames.iter().sum::<f64>()/1000.0,"average_fps":1000.0*frames.len() as f64/frames.iter().sum::<f64>(),"median_fps":1000.0/quantile(0.5),"one_percent_low_fps":1000.0/worst_mean,"p95_frame_ms":quantile(0.95),"p99_frame_ms":quantile(0.99),"method":"Interpolated frame-time percentiles; 1% low = 1000 / mean of slowest ceil(N*0.01) frame times.","gpu_utilization":null,"cpu_utilization":null,"vram_bytes":null}),
    )
}

pub fn layout(request: &Value) -> Result<Value, String> {
    let rotation = request.get("rotation").and_then(Value::as_i64).unwrap_or(0);
    if rotation % 90 != 0 {
        return Err("rotation must be a multiple of 90 degrees".into());
    }
    let turns = rotation.rem_euclid(360) / 90;
    let mirror = request
        .get("mirror")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let points = request["points"]
        .as_array()
        .ok_or("points must be an array")?;
    let transformed: Result<Vec<_>,String> = points.iter().map(|p| {
        let mut x = p["x"].as_f64().ok_or("point x required")?;
        let mut y = p["y"].as_f64().ok_or("point y required")?;
        if !(0.0..=1.0).contains(&x) || !(0.0..=1.0).contains(&y) { return Err("Coordinates must be normalized to [0,1]".into()); }
        if mirror { x = 1.0 - x; }
        for _ in 0..turns { (x,y) = (1.0-y,x); }
        Ok(json!({"x":x,"y":y,"label":p.get("label"),"evidence":"template_only","confidence":null}))
    }).collect();
    Ok(json!({"points":transformed?,"match_status":"unknown","rotation":rotation,"mirror":mirror}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn benchmark_has_defined_units_and_rejects_zero() {
        let result = benchmark(&json!({"frame_times_ms":[10,10,10,50]})).unwrap();
        assert_eq!(result["average_fps"], 50.0);
        assert_eq!(result["one_percent_low_fps"], 20.0);
        assert!(benchmark(&json!({"frame_times_ms":[0,10]})).is_err());
    }
    #[test]
    fn item_does_not_invent_value() {
        let result = item("Rarity: Rare\nDoom Step\nBoots\n--------\nItem Level: 22\n+20 to maximum Life\n20% increased Movement Speed").unwrap();
        assert!(result["price"].is_null());
        assert_eq!(result["base_type"], "Boots");
        assert_eq!(result["notable_lines"].as_array().unwrap().len(), 2);
    }
    #[test]
    fn layout_rotation_mirror_and_bounds() {
        let result =
            layout(&json!({"rotation":90,"mirror":true,"points":[{"x":0.2,"y":0.3}]})).unwrap();
        assert!((result["points"][0]["x"].as_f64().unwrap() - 0.7).abs() < 1e-9);
        assert!(layout(&json!({"points":[{"x":2,"y":0}]})).is_err());
    }
}

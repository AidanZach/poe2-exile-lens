mod archive;
mod parser;
mod paths;
mod tools;

use serde_json::{json, Value};
use std::io::{self, Read};

fn run() -> Result<Value, String> {
    let command = std::env::args().nth(1).unwrap_or_default();
    let max_input = if command == "archive" || command == "archive-build" {
        32 * 1024 * 1024
    } else {
        8 * 1024 * 1024
    };
    let mut input = String::new();
    io::stdin()
        .take(max_input as u64 + 1)
        .read_to_string(&mut input)
        .map_err(|e| e.to_string())?;
    if input.len() > max_input {
        return Err("Input exceeds command budget".into());
    }
    let request: Value = serde_json::from_str(&input).map_err(|e| e.to_string())?;
    match command.as_str() {
        "archive" => archive::inspect(&request),
        "archive-build" => archive::build(&request),
        "parse-log" => {
            let lines = request["lines"]
                .as_array()
                .ok_or("lines must be an array")?;
            let events: Vec<_> = lines
                .iter()
                .enumerate()
                .filter_map(|(index, line)| {
                    parser::parse(line.as_str()?)
                        .map(|event| json!({"line_index":index,"event":event}))
                })
                .collect();
            Ok(json!({"schema_version":1,"events":events}))
        }
        "item" => tools::item(request["text"].as_str().ok_or("text is required")?),
        "benchmark" => tools::benchmark(&request),
        "layout" => tools::layout(&request),
        "vendor-regex" => {
            let terms = request["terms"]
                .as_array()
                .ok_or("terms must be an array")?;
            let terms: Vec<_> = terms
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|x| !x.is_empty())
                .map(regex::escape)
                .collect();
            if terms.is_empty() {
                return Err("At least one term is required".into());
            }
            let pattern = terms.join("|");
            Ok(
                json!({"characters":pattern.chars().count(),"pattern":pattern,"semantics":"Matches any supplied literal term; verify the game's search box limits."}),
            )
        }
        _ => Err(
            "Commands: parse-log, item, benchmark, layout, vendor-regex. Send JSON on stdin."
                .into(),
        ),
    }
}

fn main() {
    match run() {
        Ok(value) => println!("{value}"),
        Err(error) => {
            eprintln!("{}", json!({"error":error}));
            std::process::exit(1);
        }
    }
}

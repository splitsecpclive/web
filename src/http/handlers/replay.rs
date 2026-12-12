//! A match's replay, decoded by the game server. The page never receives a
//! packet, a station URL or an address, only car frames.

use laravel::http::Download;
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde::Serialize;

use uuid::Uuid;

use crate::game_api;

#[laravel::query]
pub struct CellQuery {
    cell: Option<f32>,
}

async fn decoded(id: &str, cell: Option<f32>) -> laravel::Result<(Uuid, game_api::Replay)> {
    let id = game_api::match_id(id);
    let cell = cell.unwrap_or(512.0).clamp(0.0, 100_000.0);
    let replay = game_api::replay(id, cell).await.map_err(|error| {
        tracing::warn!("Game API: {}", error.message());
        std::io::Error::other("That replay is not available.")
    })?;
    Ok((id, replay))
}

pub async fn show(Params(id): Params<String>, Query(CellQuery { cell }): Query<CellQuery>) -> laravel::Result<Page> {
    let replay = match decoded(&id, cell).await {
        Ok((_, replay)) => replay,
        // No finished replay (yet): the match may still be being raced.
        Err(error) => {
            return match crate::http::handlers::live::show(game_api::match_id(&id)).await {
                Ok(page) => Ok(page),
                Err(_) => Err(error),
            };
        }
    };
    // The map built from every recorded match on the track, for tracks with no committed model.
    let roads = match replay.track {
        Some(track) => game_api::roads(track).await,
        None => None,
    };
    Ok(inertia::render("Replay", props! { replay, roads }))
}

/// The downloadable replay: what the viewer receives, marked with its format and version, so the
/// replay player (`resources/js/lib/replayFile.ts`) can open it again. Each file carries its whole
/// JSON Schema, so it stays readable without this site. The raw `.race` file is never
/// served: besides car updates it holds the games' join messages, station addresses included.
#[derive(Serialize)]
struct ReplayFile<'a> {
    format: &'static str,
    version: u32,
    schema: serde_json::Value,
    #[serde(flatten)]
    replay: &'a game_api::Replay,
}

pub const FORMAT: &str = "splitsecpclive-replay";
/// Bumped, with a new schema file, when readers of the last version could misread a file.
pub const VERSION: u32 = 2;

/// `resources/schemas/replay-v2.json`, built in. Version 1 files (with a
/// sequential numeric `id`) are still read by the player.
pub fn schema() -> serde_json::Value {
    serde_json::from_str(include_str!("../../../resources/schemas/replay-v2.json")).expect("the replay schema is JSON")
}

pub async fn download(Params(id): Params<String>) -> laravel::Result<Download> {
    let (id, replay) = decoded(&id, None).await?;
    let file = ReplayFile {
        format: FORMAT,
        version: VERSION,
        schema: schema(),
        replay: &replay,
    };
    let json = serde_json::to_string(&file).map_err(std::io::Error::other)?;
    Ok(Download::new(format!("splitsecpclive-match-{id}.json"), json))
}

/// Plays a replay file from the visitor's computer, read in the browser.
pub async fn player() -> laravel::Result<Page> {
    Ok(inertia::render("ReplayPlayer", props! {}))
}

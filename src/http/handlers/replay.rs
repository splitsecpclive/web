//! A match's replay, decoded by the game server. The page never receives a
//! packet, a station URL or an address, only car frames.

use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::game_api;

#[laravel::query]
pub struct CellQuery {
    cell: Option<f32>,
}

pub async fn show(Params(id): Params<String>, Query(CellQuery { cell }): Query<CellQuery>) -> laravel::Result<Page> {
    let id = id.parse::<i64>().unwrap_or_default();
    let cell = cell.unwrap_or(512.0).clamp(0.0, 100_000.0);
    let replay = game_api::replay(id, cell).await.map_err(|error| {
        tracing::warn!("Game API: {}", error.message());
        std::io::Error::other("That replay is not available.")
    })?;

    Ok(inertia::render("Replay", props! { replay }))
}

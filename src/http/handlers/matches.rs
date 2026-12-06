//! The public match history page: what was played, with whom and in what car.
//! The game server owns the rows; the page gets them over its private API.

use laravel::inertia::{self, Page, props};

use crate::game_api;

pub async fn show() -> laravel::Result<Page> {
    let matches = game_api::matches(50).await.map_err(|error| {
        tracing::warn!("Game API: {}", error.message());
        std::io::Error::other("The game server is unavailable. Please try again later.")
    })?;

    Ok(inertia::render("Matches", props! { matches }))
}

//! The public match history page: what was played, with whom and in what car.
//! The game server owns the rows; the page gets them over its private API, one page at a time.

use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::game_api;

/// Matches on one page.
pub const PER_PAGE: u32 = 25;

#[laravel::query]
pub struct PageQuery {
    page: Option<u32>,
}

pub async fn show(Query(PageQuery { page }): Query<PageQuery>) -> laravel::Result<Page> {
    // Far past any real history; keeps the offset in range.
    let page = page.unwrap_or(1).clamp(1, 10_000);
    let listed = game_api::matches(PER_PAGE, (page - 1) * PER_PAGE)
        .await
        .map_err(|error| {
            tracing::warn!("Game API: {}", error.message());
            std::io::Error::other("The game server is unavailable. Please try again later.")
        })?;
    let pages = listed
        .total
        .map(|total| (total.max(0) as u32).div_ceil(PER_PAGE).max(1));
    // Matches under way right now (public ones only: the game server lists
    // nothing else). A failure here never hides the history.
    let live_matches = match game_api::live_list().await {
        Ok(matches) => matches,
        Err(error) => {
            tracing::warn!("Game API: {}", error.message());
            Vec::new()
        }
    };

    // Open public lobbies, so a race shows before it starts.
    let live_lobbies = match game_api::public_lobbies().await {
        Ok(lobbies) => lobbies,
        Err(error) => {
            tracing::warn!("Game API: {}", error.message());
            Vec::new()
        }
    };

    Ok(inertia::render(
        "Matches",
        props! { matches => listed.matches, total => listed.total, page, pages, live_matches, live_lobbies },
    ))
}

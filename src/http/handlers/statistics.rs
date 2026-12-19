//! The public statistics page: totals only, no names. The game server owns the
//! numbers and serves them over its private API.

use std::time::Duration;

use laravel::http::Json;
use laravel::http::sse::{Event, EventStream, Sender};
use laravel::inertia::{self, Page, props};

use crate::game_api;

#[derive(serde::Serialize)]
struct ModeCounts {
    public: i32,
    private: i32,
}

#[derive(serde::Serialize)]
struct Modes {
    race: ModeCounts,
    elimination: ModeCounts,
    survival: ModeCounts,
}

#[derive(serde::Serialize, Clone)]
pub(crate) struct Peer {
    label: String,
    online: bool,
    players: u32,
    lobbies: u32,
}

#[derive(serde::Serialize)]
pub(crate) struct Now {
    players: i32,
    lobbies: i32,
    #[serde(rename = "lobbyPlayers")]
    lobby_players: i32,
    modes: Modes,
    capacity: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    peers: Option<Vec<Peer>>,
}

pub(crate) fn view(now: game_api::Now) -> Now {
    Now {
        players: now.players,
        lobbies: now.lobbies,
        lobby_players: now.lobby_players,
        modes: Modes {
            race: ModeCounts {
                public: now.modes.race.public,
                private: now.modes.race.private,
            },
            elimination: ModeCounts {
                public: now.modes.elimination.public,
                private: now.modes.elimination.private,
            },
            survival: ModeCounts {
                public: now.modes.survival.public,
                private: now.modes.survival.private,
            },
        },
        capacity: now.capacity,
        peers: now.peers.map(|peers| {
            peers
                .into_iter()
                .map(|peer| Peer {
                    label: peer.label,
                    online: peer.online,
                    players: peer.players,
                    lobbies: peer.lobbies,
                })
                .collect()
        }),
    }
}

#[derive(serde::Serialize)]
struct Day {
    day: String,
    players: i64,
    #[serde(rename = "peakPlayers")]
    peak_players: i32,
    #[serde(rename = "signIns")]
    sign_ins: i32,
    lobbies: i32,
    #[serde(rename = "newAccounts")]
    new_accounts: i64,
}

pub async fn show() -> laravel::Result<Page> {
    let statistics = game_api::statistics().await.map_err(|error| {
        tracing::warn!("Game API: {}", error.message());
        std::io::Error::other("The game server is unavailable. Please try again later.")
    })?;
    let now = statistics.now.map(view);
    let days: Vec<Day> = statistics
        .days
        .into_iter()
        .map(|day| Day {
            day: day.day,
            players: day.players,
            peak_players: day.peak_players,
            sign_ins: day.sign_ins,
            lobbies: day.lobbies,
            new_accounts: day.new_accounts,
        })
        .collect();

    Ok(inertia::render("Statistics", props! { now, days }))
}

/// The page's numbers as they change. The initial page load already has them;
/// this sends them again after each change, without reloading the page.
async fn stream(sse: Sender) -> laravel::Result<()> {
    loop {
        match game_api::now().await {
            Ok(Some(now)) => sse.send(Event::new("now", Json(view(now)))).await?,
            Ok(None) => {}
            Err(error) => tracing::warn!("Game API: {}", error.message()),
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
    }
}

pub async fn events() -> EventStream {
    EventStream::channel(stream)
}

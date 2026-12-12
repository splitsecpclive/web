//! Watching a match while it is raced: one held poll per match against the
//! game server, shared by every viewer of that match, relayed to browsers
//! over SSE. The poll waits server-side and is released by the next batch,
//! so nothing here polls: a viewer joining costs a broadcast subscription,
//! not another upstream request.
//!
//! Only decoded positions, events and names ever reach the browser, exactly
//! as in a replay. A private match's UUID is its capability: anyone with
//! the link may watch, but private matches are advertised nowhere while
//! they run (the game server's live list holds public matches only).

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use laravel::http::Json;
use laravel::http::sse::{Event, EventStream, Sender};
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::game_api;

/// How long one upstream poll is held for the next batch.
const WAIT_MS: u32 = 900;
/// Broadcast backlog per viewer: a viewer slower than this is sent a fresh
/// snapshot instead of the batches it missed.
const BUFFER: usize = 64;

#[derive(Clone)]
struct SnapshotData {
    /// The poll sequence the snapshot was taken at.
    seq: u64,
    snapshot: game_api::LiveSnapshot,
    players: Vec<game_api::MatchPlayer>,
}

#[derive(Clone)]
enum LiveMsg {
    Snapshot(Arc<SnapshotData>),
    Batch(game_api::LiveBatch),
    Meta(Vec<game_api::MatchPlayer>),
    Ended(Option<Uuid>),
}

struct Manager {
    tx: broadcast::Sender<LiveMsg>,
    snapshot: Mutex<Option<Arc<SnapshotData>>>,
}

static MANAGERS: OnceLock<Mutex<HashMap<Uuid, Arc<Manager>>>> = OnceLock::new();

fn managers() -> &'static Mutex<HashMap<Uuid, Arc<Manager>>> {
    MANAGERS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The shared upstream poller of a match, started on its first viewer.
fn ensure(id: Uuid) -> Arc<Manager> {
    let mut managers = managers().lock().expect("live managers lock");
    if let Some(manager) = managers.get(&id) {
        return Arc::clone(manager);
    }
    let (tx, _) = broadcast::channel(BUFFER);
    let manager = Arc::new(Manager {
        tx,
        snapshot: Mutex::new(None),
    });
    managers.insert(id, Arc::clone(&manager));
    drop(managers);
    let running = Arc::clone(&manager);
    tokio::spawn(async move { run(id, running).await });
    manager
}

fn forget(id: Uuid, manager: &Arc<Manager>) {
    let mut managers = managers().lock().expect("live managers lock");
    if managers.get(&id).is_some_and(|current| Arc::ptr_eq(current, manager)) {
        managers.remove(&id);
    }
}

/// Chains held polls until the match ends or the game server stops
/// answering, publishing each batch once for all viewers. A snapshot is
/// kept for late joiners; players are republished only when they change.
async fn run(id: Uuid, manager: Arc<Manager>) {
    let mut since: u64 = 0;
    let mut failures = 0;
    let mut players_seen: Vec<(i32, String, Option<String>)> = Vec::new();
    loop {
        match game_api::live_poll(id, since, WAIT_MS).await {
            Ok(poll) => {
                failures = 0;
                if poll.reset
                    && let Some(snapshot) = poll.snapshot.clone()
                {
                    let data = Arc::new(SnapshotData {
                        seq: poll.seq,
                        snapshot,
                        players: poll.players.clone(),
                    });
                    *manager.snapshot.lock().expect("live snapshot lock") = Some(Arc::clone(&data));
                    let _ = manager.tx.send(LiveMsg::Snapshot(data));
                }
                let players_now: Vec<(i32, String, Option<String>)> = poll
                    .players
                    .iter()
                    .map(|player| (player.pid, player.name.clone(), player.car.clone()))
                    .collect();
                if players_now != players_seen {
                    players_seen = players_now;
                    let _ = manager.tx.send(LiveMsg::Meta(poll.players.clone()));
                }
                let mut ended_next = None;
                for batch in &poll.batches {
                    since = batch.seq;
                    if let Some(meta) = &batch.meta
                        && meta.phase == "ended"
                    {
                        ended_next = meta.next;
                    }
                    let _ = manager.tx.send(LiveMsg::Batch(batch.clone()));
                }
                since = since.max(poll.seq);
                if poll.ended {
                    let _ = manager.tx.send(LiveMsg::Ended(ended_next));
                    break;
                }
            }
            Err(game_api::Error::Refused { .. }) => {
                // No longer live (ended and pruned, or never was): the
                // viewers finish, and a reconnect starts a fresh poller.
                let _ = manager.tx.send(LiveMsg::Ended(None));
                break;
            }
            Err(error) => {
                tracing::warn!("Live poll for match {id}: {}", error.message());
                failures += 1;
                if failures >= 3 {
                    let _ = manager.tx.send(LiveMsg::Ended(None));
                    break;
                }
                // The one sleep allowed here: waiting out a game-server
                // restart before asking again, rather than spinning on it.
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
    forget(id, &manager);
}

fn snapshot_event(data: &SnapshotData) -> Event {
    Event::new(
        "snapshot",
        Json(serde_json::json!({
            "snapshot": data.snapshot,
            "players": data.players,
        })),
    )
    .id(data.seq.to_string())
}

async fn stream(sse: Sender, manager: Arc<Manager>) -> laravel::Result<()> {
    let mut rx = manager.tx.subscribe();
    let mut sent_at: Option<u64> = None;
    let initial = { manager.snapshot.lock().expect("live snapshot lock").clone() };
    if let Some(data) = initial {
        sse.send(snapshot_event(&data)).await?;
        sent_at = Some(data.seq);
    }
    loop {
        match rx.recv().await {
            Ok(LiveMsg::Snapshot(data)) => {
                if sent_at == Some(data.seq) {
                    continue;
                }
                sse.send(snapshot_event(&data)).await?;
                sent_at = Some(data.seq);
            }
            Ok(LiveMsg::Batch(batch)) => {
                if sent_at.is_some_and(|at| batch.seq <= at) {
                    continue;
                }
                sse.send(Event::new("batch", Json(batch.clone())).id(batch.seq.to_string()))
                    .await?;
            }
            Ok(LiveMsg::Meta(players)) => {
                sse.send(Event::new("meta", Json(serde_json::json!({ "players": players }))))
                    .await?;
            }
            Ok(LiveMsg::Ended(next)) => {
                sse.send(Event::new("ended", Json(serde_json::json!({ "next": next }))))
                    .await?;
                break;
            }
            Err(broadcast::error::RecvError::Lagged(_)) => {
                // Slower than the backlog: resync from the snapshot instead
                // of the batches in between.
                let current = { manager.snapshot.lock().expect("live snapshot lock").clone() };
                match current {
                    Some(data) => {
                        sse.send(snapshot_event(&data)).await?;
                        sent_at = Some(data.seq);
                    }
                    None => break,
                }
            }
            Err(broadcast::error::RecvError::Closed) => break,
        }
    }
    Ok(())
}

/// The live page's stream. A browser reconnect sends the last event ID it
/// saw; the snapshot covers the gap, so it is not consulted.
pub async fn events(Params(id): Params<String>) -> EventStream {
    let id = game_api::match_id(&id);
    let manager = ensure(id);
    EventStream::channel(move |sse| stream(sse, manager))
}

/// The live page itself, reached from the replay page when there is no
/// finished replay yet: meta and the map so far as props, the frames over
/// the stream above.
pub async fn show(id: Uuid) -> laravel::Result<Page> {
    let poll = game_api::live_poll(id, 0, 0).await.map_err(|error| {
        tracing::warn!("Game API: {}", error.message());
        std::io::Error::other("That match is not available.")
    })?;
    let snapshot = poll
        .snapshot
        .ok_or_else(|| std::io::Error::other("That match is not available."))?;
    Ok(inertia::render(
        "LiveReplay",
        props! { id, players => poll.players, track => snapshot.track, roads => snapshot.roads },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// A game API stand-in speaking just the live poll: a snapshot, one
    /// batch, then held empty polls.
    fn standin() -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else {
                    continue;
                };
                std::thread::spawn(move || {
                    let mut buf = [0u8; 4096];
                    let count = stream.read(&mut buf).unwrap_or(0);
                    let request = String::from_utf8_lossy(&buf[..count]);
                    let since: u64 = request
                        .split("since=")
                        .nth(1)
                        .and_then(|rest| rest.split('&').next())
                        .and_then(|value| value.trim_end_matches(" HTTP/1.1").parse().ok())
                        .unwrap_or(0);
                    let frame = |t: u32| {
                        serde_json::json!({
                            "t": t, "sender": 5000, "car": 7,
                            "x": 1.0, "y": 2.0, "z": 3.0,
                            "steering": 127, "place": 2, "extra": 0,
                        })
                    };
                    let body = match since {
                        0 => serde_json::json!({
                            "seq": 1, "ended": false, "reset": true,
                            "snapshot": {
                                "id": "123e4567-e89b-42d3-a456-426614174000",
                                "track": 4, "mode": 0, "phase": "racing",
                                "frames": [frame(0)], "events": [], "cars": [],
                            },
                            "batches": [], "players": [],
                        }),
                        1 => {
                            std::thread::sleep(Duration::from_millis(50));
                            serde_json::json!({
                                "seq": 2, "ended": false, "reset": false,
                                "batches": [{ "seq": 2, "frames": [frame(250)], "events": [] }],
                                "players": [],
                            })
                        }
                        _ => {
                            std::thread::sleep(Duration::from_millis(200));
                            serde_json::json!({
                                "seq": since, "ended": false, "reset": false,
                                "batches": [], "players": [],
                            })
                        }
                    };
                    let body = body.to_string();
                    let _ = write!(
                        stream,
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                });
            }
        });
        format!("http://{address}")
    }

    #[tokio::test]
    async fn viewers_share_one_upstream_poll() {
        crate::game_api::set_test_server(standin(), "test".into());
        let id = Uuid::from_u128(99);
        let manager = ensure(id);
        let mut rx = manager.tx.subscribe();
        let mut saw_snapshot = manager.snapshot.lock().expect("live snapshot lock").is_some();
        let mut saw_batch = false;
        let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
        while !(saw_snapshot && saw_batch) {
            let message = tokio::time::timeout_at(deadline, rx.recv())
                .await
                .expect("live messages in time")
                .expect("live message");
            match message {
                LiveMsg::Snapshot(_) => saw_snapshot = true,
                LiveMsg::Batch(batch) => {
                    assert_eq!(batch.seq, 2);
                    assert_eq!(batch.frames[0].t, 250);
                    saw_batch = true;
                }
                _ => {}
            }
        }
        assert!(saw_snapshot && saw_batch);
    }
}

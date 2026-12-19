//! The game server's private API: game accounts, blocks and statistics. The
//! game server owns those tables now; the website never touches them directly.
//! See `docs/game-web-split.md` in the game server repository.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Deserialize, Serialize)]
pub struct Account {
    pub pid: i32,
    pub username: String,
}

#[derive(Debug, Deserialize)]
pub struct Created {
    pub pid: i32,
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct Password {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Block {
    pub pid: i32,
    pub blocked_pid: i32,
    pub account: String,
    pub blocked: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ModeCounts {
    pub public: i32,
    pub private: i32,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Modes {
    pub race: ModeCounts,
    pub elimination: ModeCounts,
    pub survival: ModeCounts,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct Peer {
    pub label: String,
    pub online: bool,
    pub players: u32,
    pub lobbies: u32,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Now {
    pub players: i32,
    pub lobbies: i32,
    pub lobby_players: i32,
    pub modes: Modes,
    pub capacity: i32,
    /// Other community servers' live numbers, absent while peering is off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub peers: Option<Vec<Peer>>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Day {
    pub day: String,
    pub players: i64,
    pub peak_players: i32,
    pub sign_ins: i32,
    pub lobbies: i32,
    pub new_accounts: i64,
}

#[derive(Debug, Deserialize)]
pub struct Statistics {
    pub now: Option<Now>,
    pub days: Vec<Day>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct MatchPlayer {
    pub pid: i32,
    pub name: String,
    pub car: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Match {
    pub id: Uuid,
    pub lobby: i32,
    pub host: String,
    pub mode: Option<i16>,
    pub visibility: Option<i16>,
    pub track: Option<i16>,
    #[serde(rename = "startedAt")]
    pub started_at: String,
    #[serde(rename = "hasReplay")]
    pub has_replay: bool,
    pub players: Vec<MatchPlayer>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ReplayFrame {
    pub t: u32,
    pub sender: u32,
    pub car: u32,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub steering: u8,
    pub place: u8,
    pub extra: u8,
}

/// One decoded race event. `car` and `by` are the game's car numbers (0-7).
#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ReplayEvent {
    pub t: u32,
    pub kind: String,
    pub car: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<u8>,
}

/// A car number as the game uses it, and the object ID the updates carry.
#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ReplayCar {
    pub number: u8,
    pub object: u32,
    /// The game that runs the car: its player's or one of its AI cars.
    pub sender: u32,
    /// Who drives it, only when the games said so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub driver: Option<u32>,
    /// Known to be an AI car.
    #[serde(default)]
    pub ai: bool,
    /// An AI car's driver, as the games picked them, when the race recorded
    /// what they were picked from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Replay {
    pub id: Uuid,
    pub cell: f32,
    /// The track byte from the tunnel, 0-14; absent when the host never sent it.
    #[serde(default)]
    pub track: Option<i16>,
    pub players: Vec<MatchPlayer>,
    pub frames: Vec<ReplayFrame>,
    #[serde(default)]
    pub events: Vec<ReplayEvent>,
    #[serde(default)]
    pub cars: Vec<ReplayCar>,
}

/// One page of the match history.
#[derive(Deserialize)]
pub struct Matches {
    pub matches: Vec<Match>,
    /// Every ended match; absent from a game server older than paging.
    #[serde(default)]
    pub total: Option<i64>,
}

#[derive(Deserialize)]
struct Accounts {
    accounts: Vec<Account>,
}

#[derive(Deserialize)]
struct Blocks {
    blocks: Vec<Block>,
}

/// A refusal the website may show, or a failure it may not.
#[derive(Debug)]
pub enum Error {
    /// The API answered 400, 404 or 409; the message is for the player, and
    /// `code` is a fixed word (`taken`, `too_many`, `invalid`, `not_found`).
    Refused { code: String, message: String },
    /// The API is down, misconfigured, or answered 5xx.
    Unavailable(String),
}

impl Error {
    pub fn message(&self) -> &str {
        match self {
            Error::Refused { message, .. } | Error::Unavailable(message) => message,
        }
    }
}

/// A server in this process, for tests: the website's tests run without the
/// game server, against a stand-in that speaks this API.
static TEST_SERVER: std::sync::OnceLock<(String, String)> = std::sync::OnceLock::new();

/// Points the client at a stand-in server, once per process. A deployment uses
/// `GAME_API_URL` and `GAME_API_TOKEN` instead.
#[doc(hidden)]
pub fn set_test_server(url: String, token: String) {
    let _ = TEST_SERVER.set((url, token));
}

fn base() -> Result<String, Error> {
    if let Some((url, _)) = TEST_SERVER.get() {
        return Ok(url.clone());
    }
    std::env::var("GAME_API_URL")
        .ok()
        .filter(|url| !url.is_empty())
        .ok_or_else(|| Error::Unavailable("the game server is not configured".to_string()))
}

fn token() -> Result<String, Error> {
    if let Some((_, token)) = TEST_SERVER.get() {
        return Ok(token.clone());
    }
    std::env::var("GAME_API_TOKEN")
        .ok()
        .filter(|token| !token.is_empty())
        .ok_or_else(|| Error::Unavailable("the game server is not configured".to_string()))
}

pub async fn accounts(user_id: i64) -> Result<Vec<Account>, Error> {
    let path = format!("/api/v1/accounts?user_id={user_id}");
    Ok(get::<Accounts>(&path).await?.accounts)
}

pub async fn blocks(user_id: i64) -> Result<Vec<Block>, Error> {
    let path = format!("/api/v1/blocks?user_id={user_id}");
    Ok(get::<Blocks>(&path).await?.blocks)
}

pub async fn create(user_id: i64, username: String, password: Option<String>) -> Result<Created, Error> {
    post(
        "/api/v1/accounts",
        &serde_json::json!({
            "user_id": user_id,
            "username": username,
            "password": password,
        }),
    )
    .await
}

pub async fn claim(user_id: i64, username: String, password: String) -> Result<Account, Error> {
    post(
        "/api/v1/accounts/claim",
        &serde_json::json!({
            "user_id": user_id,
            "username": username,
            "password": password,
        }),
    )
    .await
}

pub async fn claim_key(user_id: i64, tag: String, password: String) -> Result<Account, Error> {
    post(
        "/api/v1/accounts/claim-key",
        &serde_json::json!({
            "user_id": user_id,
            "tag": tag,
            "password": password,
        }),
    )
    .await
}

pub async fn reset_password(user_id: i64, pid: i32, password: Option<String>) -> Result<Password, Error> {
    post(
        &format!("/api/v1/accounts/{pid}/password"),
        &serde_json::json!({ "user_id": user_id, "password": password }),
    )
    .await
}

pub async fn unblock(user_id: i64, pid: i32, blocked_pid: i32) -> Result<(), Error> {
    let _: serde_json::Value = post(
        "/api/v1/blocks/unblock",
        &serde_json::json!({
            "user_id": user_id,
            "pid": pid,
            "blocked_pid": blocked_pid,
        }),
    )
    .await?;
    Ok(())
}

/// The user deleted one game account: renamed to `Deleted #<pid>` and locked, as below.
pub async fn anonymize_account(user_id: i64, pid: i32) -> Result<(), Error> {
    let _: serde_json::Value = post(
        &format!("/api/v1/accounts/{pid}/anonymize"),
        &serde_json::json!({ "user_id": user_id }),
    )
    .await?;
    Ok(())
}

/// Everything the game server holds about a user's game accounts, for their data export.
pub async fn data(user_id: i64) -> Result<serde_json::Value, Error> {
    get(&format!("/api/v1/data?user_id={user_id}")).await
}

/// The user deleted their account: the game server renames their game accounts to `Deleted #<pid>`,
/// locks them and drops their blocks, keeping the match history whole.
pub async fn anonymize(user_id: i64) -> Result<(), Error> {
    let _: serde_json::Value = post("/api/v1/accounts/anonymize", &serde_json::json!({ "user_id": user_id })).await?;
    Ok(())
}

pub async fn statistics() -> Result<Statistics, Error> {
    get("/api/v1/statistics").await
}

/// Recent matches, newest first, for the public history page.
/// The UUID a pre-UUID sequential match number converts to, matching
/// migration `0007_match_uuid.sql` in the game server and `replay::legacy_uuid`
/// there: old `/matches/123` links keep working by resolving the number here.
pub fn legacy_uuid(value: u64) -> Uuid {
    let mut bytes = [0u8; 16];
    bytes[6] = 0x40;
    bytes[8] = 0x80;
    bytes[10..16].copy_from_slice(&(value & 0x0000_ffff_ffff_ffff).to_be_bytes()[2..]);
    Uuid::from_bytes(bytes)
}

/// A match path segment as a UUID: itself, or a legacy sequential number.
pub fn match_id(text: &str) -> Uuid {
    text.parse::<Uuid>()
        .ok()
        .or_else(|| text.parse::<u64>().ok().map(legacy_uuid))
        .unwrap_or_default()
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct LiveMeta {
    pub track: Option<i16>,
    pub mode: Option<i16>,
    pub phase: String,
    #[serde(default)]
    pub next: Option<Uuid>,
    #[serde(default)]
    pub roads: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct LiveBatch {
    pub seq: u64,
    pub frames: Vec<ReplayFrame>,
    #[serde(default)]
    pub events: Vec<ReplayEvent>,
    #[serde(default)]
    pub cars: Option<Vec<ReplayCar>>,
    #[serde(default)]
    pub meta: Option<LiveMeta>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct LiveSnapshot {
    pub id: Uuid,
    pub track: Option<i16>,
    pub mode: Option<i16>,
    pub phase: String,
    #[serde(default)]
    pub next: Option<Uuid>,
    pub frames: Vec<ReplayFrame>,
    #[serde(default)]
    pub events: Vec<ReplayEvent>,
    #[serde(default)]
    pub cars: Vec<ReplayCar>,
    #[serde(default)]
    pub roads: Option<serde_json::Value>,
}

/// One held poll of a match under way: the batches after `seq`'s predecessor,
/// or a snapshot when `reset` is set (a new viewer, or one that fell behind).
#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct LivePoll {
    pub seq: u64,
    pub ended: bool,
    #[serde(default)]
    pub reset: bool,
    #[serde(default)]
    pub snapshot: Option<LiveSnapshot>,
    #[serde(default)]
    pub batches: Vec<LiveBatch>,
    #[serde(default)]
    pub players: Vec<MatchPlayer>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct LiveListMatch {
    pub id: Uuid,
    pub track: Option<i16>,
    pub mode: Option<i16>,
    pub visibility: Option<i16>,
    #[serde(rename = "startedAt")]
    pub started_at: String,
    pub players: Vec<MatchPlayer>,
}

#[derive(Deserialize)]
struct LiveList {
    matches: Vec<LiveListMatch>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct PublicLobbyPlayer {
    pub name: String,
    pub standin: bool,
}

/// An open public lobby, so a race can be seen before it starts.
#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct PublicLobby {
    pub id: u32,
    /// "race", "elimination" or "survival" when the game server knows it.
    pub mode: Option<String>,
    pub min: u16,
    pub max: u16,
    pub players: Vec<PublicLobbyPlayer>,
    /// The lobby's last match, only while it is in the live list.
    #[serde(rename = "matchId")]
    pub match_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct PublicLobbies {
    lobbies: Vec<PublicLobby>,
}

/// Open public lobbies, for the history page's live section.
pub async fn public_lobbies() -> Result<Vec<PublicLobby>, Error> {
    Ok(get::<PublicLobbies>("/api/v1/lobbies/public").await?.lobbies)
}

/// The batches after `since` of a match under way, waiting up to `wait_ms`
/// for the next one. One call is one held request on the game server,
/// released by the next batch; callers chain them.
pub async fn live_poll(id: Uuid, since: u64, wait_ms: u32) -> Result<LivePoll, Error> {
    let path = format!("/api/v1/matches/{id}/live?since={since}&wait_ms={wait_ms}");
    let timeout = Duration::from_millis(u64::from(wait_ms)) + Duration::from_secs(5);
    get_with_timeout(&path, timeout).await
}

/// Public matches under way, for the history page's live section.
pub async fn live_list() -> Result<Vec<LiveListMatch>, Error> {
    Ok(get::<LiveList>("/api/v1/matches/live").await?.matches)
}

/// The newest ended matches, `limit` of them after skipping `offset`.
pub async fn matches(limit: u32, offset: u32) -> Result<Matches, Error> {
    get(&format!("/api/v1/matches?limit={limit}&offset={offset}")).await
}

/// One match's decoded frames, without raw packets or addresses. `cell` is the
/// half-float wrap size; 0 leaves the positions raw.
pub async fn replay(id: Uuid, cell: f32) -> Result<Replay, Error> {
    get(&format!("/api/v1/matches/{id}/replay?cell={cell}")).await
}

/// The road map the game server has built so far for a track, as JSON (its schema belongs to the
/// server: nodes with edges and a confidence, links, the map's own confidence). `None` until a
/// match on that track has been folded in, or when the API cannot answer: the viewer then draws
/// no map.
pub async fn roads(track: i16) -> Option<serde_json::Value> {
    get(&format!("/api/v1/tracks/{track}/roads")).await.ok()
}

#[derive(Deserialize)]
struct NowOnly {
    now: Option<Now>,
}

/// Only the current numbers, for the page's live updates.
pub async fn now() -> Result<Option<Now>, Error> {
    Ok(get::<NowOnly>("/api/v1/statistics/now").await?.now)
}

async fn get<T: DeserializeOwned + Send + 'static>(path: &str) -> Result<T, Error> {
    get_with_timeout(path, TIMEOUT).await
}

/// A held live poll waits server-side, so its read timeout is the caller's.
async fn get_with_timeout<T: DeserializeOwned + Send + 'static>(path: &str, timeout: Duration) -> Result<T, Error> {
    let path = path.to_string();
    tokio::task::spawn_blocking(move || request("GET", &path, None, timeout))
        .await
        .map_err(|error| Error::Unavailable(error.to_string()))?
}

async fn post<T: DeserializeOwned + Send + 'static>(path: &str, body: &serde_json::Value) -> Result<T, Error> {
    let path = path.to_string();
    let body = serde_json::to_vec(body).map_err(|error| Error::Unavailable(error.to_string()))?;
    tokio::task::spawn_blocking(move || request("POST", &path, Some(body), TIMEOUT))
        .await
        .map_err(|error| Error::Unavailable(error.to_string()))?
}

fn request<T: DeserializeOwned>(
    method: &str,
    path: &str,
    body: Option<Vec<u8>>,
    timeout: Duration,
) -> Result<T, Error> {
    let base = base()?;
    let base = base.trim_end_matches('/');
    let Some(raw) = base.strip_prefix("http://") else {
        return Err(Error::Unavailable(
            "GAME_API_URL must start with http:// (the API is not HTTPS)".to_string(),
        ));
    };
    let (host, port) = match raw.rsplit_once(':') {
        Some((host, port)) if !host.is_empty() => (
            host,
            port.parse::<u16>()
                .map_err(|_| Error::Unavailable("GAME_API_URL has no valid port".to_string()))?,
        ),
        _ => (raw, 80),
    };
    let mut stream = TcpStream::connect((host, port))
        .map_err(|error| Error::Unavailable(format!("cannot reach the game server: {error}")))?;
    stream
        .set_read_timeout(Some(timeout))
        .and_then(|()| stream.set_write_timeout(Some(timeout)))
        .map_err(|error| Error::Unavailable(error.to_string()))?;

    let body = body.unwrap_or_default();
    let token = token()?;
    write!(
        stream,
        "{method} {path} HTTP/1.1\r\nHost: {host}:{port}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    )
    .and_then(|()| stream.write_all(&body))
    .map_err(|error| Error::Unavailable(format!("cannot call the game server: {error}")))?;

    let mut reply = Vec::new();
    stream
        .read_to_end(&mut reply)
        .map_err(|error| Error::Unavailable(format!("cannot read the game server's answer: {error}")))?;
    let end = reply
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .ok_or_else(|| Error::Unavailable("the game server's answer is malformed".to_string()))?;
    let head = std::str::from_utf8(&reply[..end])
        .map_err(|_| Error::Unavailable("the game server's answer is malformed".to_string()))?;
    let status: u16 = head
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|status| status.parse().ok())
        .ok_or_else(|| Error::Unavailable("the game server's answer has no status".to_string()))?;
    let body = &reply[end + 4..];
    if (200..300).contains(&status) {
        return serde_json::from_slice(body)
            .map_err(|error| Error::Unavailable(format!("the game server's answer is not JSON: {error}")));
    }
    let value = serde_json::from_slice::<serde_json::Value>(body).ok();
    let message = value
        .as_ref()
        .and_then(|value| value.get("error")?.as_str().map(str::to_string))
        .unwrap_or_else(|| "the game server refused the request".to_string());
    let code = value
        .as_ref()
        .and_then(|value| value.get("code")?.as_str().map(str::to_string))
        .unwrap_or_else(|| "refused".to_string());
    if matches!(status, 400 | 404 | 409) {
        Err(Error::Refused { code, message })
    } else {
        Err(Error::Unavailable(format!("status {status}: {message}")))
    }
}

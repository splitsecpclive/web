//! Keeping linked Discord and Steam profiles current. The name and picture are read when an account
//! is linked or signs in; pictures move when their owners change them, so the old URL stops
//! loading. A [`RefreshProfile`](crate::jobs::refresh_profile::RefreshProfile) job reads one again
//! when its picture fails to load in the browser, and the daily [`refresh_stale`] queues one for
//! every profile not read in [`STALE_DAYS`].
//!
//! Discord only answers a server about another user with a bot token (`DISCORD_BOT_TOKEN`, from
//! the same application's Bot page; the bot needs no server and no intents). Without it, Discord
//! profiles are only refreshed when their owner signs in with Discord again. Steam's public profile
//! needs no key.

use laravel::db;
use laravel::http::client;
use serde::{Deserialize, Serialize};

use crate::http::handlers::steam;
use crate::jobs::refresh_profile::RefreshProfile;
use crate::models::User;

/// A profile read longer ago than this is read again.
pub const STALE_DAYS: i64 = 7;
/// At most this many refreshes are queued a day per provider, to stay well inside Discord's limits.
const BATCH: i64 = 200;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Discord,
    Steam,
}

impl Provider {
    pub fn key(self) -> &'static str {
        match self {
            Provider::Discord => "discord",
            Provider::Steam => "steam",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        match key {
            "discord" => Some(Provider::Discord),
            "steam" => Some(Provider::Steam),
            _ => None,
        }
    }
}

/// A Discord picture: the user's own, or the placeholder Discord shows without one, which it picks
/// from the ID (`(id >> 22) % 6` on the unique-username system).
pub fn discord_avatar(id: &str, hash: Option<&str>) -> String {
    match hash.filter(|hash| !hash.is_empty() && hash.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')) {
        Some(hash) => format!("https://cdn.discordapp.com/avatars/{id}/{hash}.png?size=64"),
        None => {
            let index = id.parse::<u64>().map(|id| (id >> 22) % 6).unwrap_or(0);
            format!("https://cdn.discordapp.com/embed/avatars/{index}.png")
        }
    }
}

fn bot_token() -> Option<String> {
    std::env::var("DISCORD_BOT_TOKEN")
        .ok()
        .filter(|token| !token.trim().is_empty())
}

/// Whether profiles of this provider can be read without their owner.
pub fn can_refresh(provider: Provider) -> bool {
    provider == Provider::Steam || bot_token().is_some()
}

/// Reads the user's profile at the provider again and stores the name and picture. A profile the
/// provider no longer has keeps its name and loses its picture; a failure to reach the provider is
/// an error, so the job tries again later and nothing is overwritten.
pub async fn refresh(user_id: i64, provider: Provider) -> laravel::Result<()> {
    match provider {
        Provider::Discord => match bot_token() {
            Some(token) => refresh_discord(user_id, &token).await,
            None => Ok(()),
        },
        Provider::Steam => refresh_steam(user_id).await,
    }
}

/// [`refresh`] for Discord, with the bot token given (tests pass their own).
pub async fn refresh_discord(user_id: i64, token: &str) -> laravel::Result<()> {
    let Some(id) = User::find(user_id).await?.and_then(|user| user.discord_id) else {
        return Ok(());
    };
    if !id.bytes().all(|b| b.is_ascii_digit()) {
        return Ok(());
    }
    let response = client::get(format!("https://discord.com/api/v10/users/{id}"))
        .header("authorization", format!("Bot {token}"))
        .await?;
    if response.status() == 404 {
        db::query!("UPDATE users SET discord_avatar = NULL, discord_synced_at = now() WHERE id = {user_id} AND discord_id = {id}")
            .update()
            .await?;
        return Ok(());
    }
    let user: serde_json::Value = response.ensure_successful()?.json()?;
    let name = user["global_name"]
        .as_str()
        .or(user["username"].as_str())
        .map(|name| name.chars().take(64).collect::<String>());
    let avatar = discord_avatar(&id, user["avatar"].as_str());
    db::query!(
        "UPDATE users SET discord_name = COALESCE({name}, discord_name), discord_avatar = {avatar}, discord_synced_at = now()
         WHERE id = {user_id} AND discord_id = {id}"
    )
    .update()
    .await?;
    Ok(())
}

pub async fn refresh_steam(user_id: i64) -> laravel::Result<()> {
    let Some(id) = User::find(user_id).await?.and_then(|user| user.steam_id) else {
        return Ok(());
    };
    let Some(public) = steam::profile(&id).await else {
        return Err(std::io::Error::other("Steam's public profile could not be read").into());
    };
    let (name, avatar) = (public.name, public.avatar);
    db::query!(
        "UPDATE users SET steam_name = COALESCE({name}, steam_name), steam_avatar = {avatar}, steam_synced_at = now()
         WHERE id = {user_id} AND steam_id = {id}"
    )
    .update()
    .await?;
    Ok(())
}

#[derive(db::FromRow)]
struct Due {
    id: i64,
}

/// Daily: queues a refresh for every linked profile not read in [`STALE_DAYS`], oldest first.
pub async fn refresh_stale() -> laravel::Result<()> {
    let days = STALE_DAYS;
    for provider in [Provider::Discord, Provider::Steam] {
        if !can_refresh(provider) {
            continue;
        }
        let due: Vec<Due> = match provider {
            Provider::Discord => {
                db::query!(
                    "SELECT id FROM users WHERE discord_id IS NOT NULL AND delete_after IS NULL
                     AND (discord_synced_at IS NULL OR discord_synced_at < now() - make_interval(days => {days}::int))
                     ORDER BY discord_synced_at NULLS FIRST LIMIT {BATCH}"
                )
                .select_as::<Due>()
                .await?
            }
            Provider::Steam => {
                db::query!(
                    "SELECT id FROM users WHERE steam_id IS NOT NULL AND delete_after IS NULL
                     AND (steam_synced_at IS NULL OR steam_synced_at < now() - make_interval(days => {days}::int))
                     ORDER BY steam_synced_at NULLS FIRST LIMIT {BATCH}"
                )
                .select_as::<Due>()
                .await?
            }
        };
        for Due { id } in due {
            RefreshProfile { user_id: id, provider }.dispatch().await?;
        }
    }
    Ok(())
}

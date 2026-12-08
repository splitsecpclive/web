//! Keeping linked Discord and Steam profiles current.

mod support;

use app::jobs::refresh_profile::RefreshProfile;
use app::models::User;
use app::profiles::{self, Provider};
use laravel::db;
use laravel::http::client;
use laravel::queue;
use laravel::testing::prelude::*;
use serde_json::json;
use support::*;

const STEAM_XML: &str = "<?xml version=\"1.0\"?><profile><steamID64>76561197960287930</steamID64>\
    <steamID><![CDATA[New Name]]></steamID>\
    <avatarMedium><![CDATA[https://avatars.steamstatic.com/new_medium.jpg]]></avatarMedium></profile>";

/// Each test user's own IDs: both are unique across accounts.
fn discord_id(user: &User) -> String {
    (80_351_110_224_000_000u64 + user.id).to_string()
}

fn steam_id(user: &User) -> String {
    (76_561_197_960_000_000u64 + user.id).to_string()
}

async fn link(user: &User, provider: Provider, synced_days_ago: Option<i64>) -> laravel::Result<()> {
    let id = user.id as i64;
    let (discord, steam) = (discord_id(user), steam_id(user));
    match provider {
        Provider::Discord => {
            db::query!(
                "UPDATE users SET discord_id = {discord}, discord_name = 'Old', discord_avatar = 'https://cdn.discordapp.com/avatars/1/old.png?size=64',
                 discord_synced_at = now() - make_interval(days => {synced_days_ago}::int) WHERE id = {id}"
            )
            .update()
            .await?;
        }
        Provider::Steam => {
            db::query!(
                "UPDATE users SET steam_id = {steam}, steam_name = 'Old', steam_avatar = 'https://avatars.steamstatic.com/old_medium.jpg',
                 steam_synced_at = now() - make_interval(days => {synced_days_ago}::int) WHERE id = {id}"
            )
            .update()
            .await?;
        }
    }
    Ok(())
}

#[laravel::test]
async fn a_discord_profile_is_read_again_with_the_bot_token(app: Application) -> laravel::Result<()> {
    let _ = &app;
    let http = client::fake().with("discord.com/api/v10/users/*", |request: &client::Request| {
        if request.has_header("authorization", "Bot test-token") {
            client::response().json(json!({ "username": "racer", "global_name": "Racer", "avatar": "abc123" }))
        } else {
            client::response().status(401)
        }
    });
    let user = user().await?;
    link(&user, Provider::Discord, Some(30)).await?;

    profiles::refresh_discord(user.id as i64, "test-token").await?;
    http.assert_sent_count(1);
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.discord_name.as_deref(), Some("Racer"));
    assert_eq!(
        stored.discord_avatar.as_deref(),
        Some(
            format!(
                "https://cdn.discordapp.com/avatars/{}/abc123.png?size=64",
                discord_id(&user)
            )
            .as_str()
        )
    );
    Ok(())
}

#[laravel::test]
async fn a_discord_user_without_a_picture_gets_discords_placeholder(app: Application) -> laravel::Result<()> {
    let _ = &app;
    let _http = client::fake().with(
        "discord.com/api/v10/users/*",
        json!({ "username": "racer", "global_name": null, "avatar": null }),
    );
    let user = user().await?;
    link(&user, Provider::Discord, None).await?;
    profiles::refresh_discord(user.id as i64, "t").await?;
    let stored = User::find(user.id).await?.unwrap();
    // Discord's rule for the placeholder: (id >> 22) % 6.
    let index = (discord_id(&user).parse::<u64>().unwrap() >> 22) % 6;
    assert_eq!(
        stored.discord_avatar,
        Some(format!("https://cdn.discordapp.com/embed/avatars/{index}.png"))
    );
    assert_eq!(stored.discord_name.as_deref(), Some("racer"));
    Ok(())
}

#[laravel::test]
async fn a_failed_lookup_keeps_what_was_stored(app: Application) -> laravel::Result<()> {
    let _ = &app;
    let _http = client::fake()
        .with("discord.com/*", 429)
        .with("steamcommunity.com/*", client::failed_connection());
    let user = user().await?;
    link(&user, Provider::Discord, Some(30)).await?;
    link(&user, Provider::Steam, Some(30)).await?;

    assert!(profiles::refresh_discord(user.id as i64, "t").await.is_err());
    assert!(profiles::refresh_steam(user.id as i64).await.is_err());
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.discord_name.as_deref(), Some("Old"));
    assert_eq!(
        stored.steam_avatar.as_deref(),
        Some("https://avatars.steamstatic.com/old_medium.jpg")
    );
    Ok(())
}

#[laravel::test]
async fn a_steam_profile_is_read_again(app: Application) -> laravel::Result<()> {
    let _ = &app;
    let _http = client::fake().with("steamcommunity.com/profiles/*", STEAM_XML);
    let user = user().await?;
    link(&user, Provider::Steam, Some(30)).await?;
    profiles::refresh_steam(user.id as i64).await?;
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.steam_name.as_deref(), Some("New Name"));
    assert_eq!(
        stored.steam_avatar.as_deref(),
        Some("https://avatars.steamstatic.com/new_medium.jpg")
    );
    Ok(())
}

#[laravel::test]
async fn a_broken_picture_queues_one_refresh_an_hour(app: Application) -> laravel::Result<()> {
    let queue = queue::fake();
    let user = user().await?;
    link(&user, Provider::Steam, Some(0)).await?;
    let user = User::find(user.id).await?.unwrap();

    app.post("/profiles/steam/refresh")
        .acting_as(&user)
        .await
        .assert_status(204);
    app.post("/profiles/steam/refresh")
        .acting_as(&user)
        .await
        .assert_status(204);
    queue.assert_pushed_times::<RefreshProfile>(1);
    queue.assert_pushed_where::<RefreshProfile>(|job| job.user_id == user.id as i64 && job.provider == Provider::Steam);

    // Nothing linked, nothing to refresh; an unknown provider is not a page.
    app.post("/profiles/discord/refresh")
        .acting_as(&user)
        .await
        .assert_status(204);
    queue.assert_pushed_times::<RefreshProfile>(1);
    app.post("/profiles/myspace/refresh")
        .acting_as(&user)
        .await
        .assert_status(404);
    Ok(())
}

#[laravel::test]
async fn stale_profiles_are_queued_daily(app: Application) -> laravel::Result<()> {
    let _ = &app;
    let queue = queue::fake();
    let stale = user().await?;
    let fresh = user().await?;
    link(&stale, Provider::Steam, Some(30)).await?;
    link(&fresh, Provider::Steam, Some(1)).await?;

    profiles::refresh_stale().await?;
    queue.assert_pushed_where::<RefreshProfile>(|job| job.user_id == stale.id as i64);
    queue.assert_not_pushed_where::<RefreshProfile>(|job| job.user_id == fresh.id as i64);
    Ok(())
}

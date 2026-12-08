//! Signing in with an account elsewhere (Discord, Steam): finding the website account linked to
//! it, or making one, and keeping at least one way to sign in when a link is removed.

use laravel::auth::Auth;
use laravel::db;
use laravel::model::create;
use laravel::prelude::*;
use laravel::session::Session;

use crate::http::handlers::{dashboard, two_factor};
use crate::models::User;

/// Where an account comes from.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Discord,
    Steam,
}

impl Kind {
    fn label(self) -> &'static str {
        match self {
            Kind::Discord => "Discord",
            Kind::Steam => "Steam",
        }
    }

    /// What a made-up username starts with when the account's own name leaves nothing usable.
    fn fallback(self) -> &'static str {
        match self {
            Kind::Discord => "discord",
            Kind::Steam => "steam",
        }
    }
}

/// The account at the provider, as the website keeps it.
pub struct Linked {
    pub kind: Kind,
    pub id: String,
    /// The username a new website account starts from.
    pub username: Option<String>,
    /// The name shown beside the link.
    pub display: Option<String>,
    pub avatar: Option<String>,
}

async fn find(kind: Kind, id: &str) -> laravel::Result<Option<User>> {
    let filter = match kind {
        Kind::Discord => User::discord_id.eq(id),
        Kind::Steam => User::steam_id.eq(id),
    };
    User::query().filter(filter).first().await
}

/// Stores the link on a user, unless another user has that account. False when one does.
async fn store(user_id: i64, linked: &Linked) -> laravel::Result<bool> {
    let (id, name, avatar) = (&linked.id, &linked.display, &linked.avatar);
    let updated = match linked.kind {
        Kind::Discord => {
            db::query!(
                "UPDATE users SET discord_id = {id}, discord_name = {name}, discord_avatar = {avatar},
                 discord_synced_at = now()
                 WHERE id = {user_id}
                 AND NOT EXISTS (SELECT 1 FROM users WHERE discord_id = {id} AND id <> {user_id})"
            )
            .update()
            .await?
        }
        Kind::Steam => {
            db::query!(
                "UPDATE users SET steam_id = {id}, steam_name = {name}, steam_avatar = {avatar},
                 steam_synced_at = CASE WHEN {avatar} IS NULL AND {name} IS NULL THEN NULL ELSE now() END
                 WHERE id = {user_id}
                 AND NOT EXISTS (SELECT 1 FROM users WHERE steam_id = {id} AND id <> {user_id})"
            )
            .update()
            .await?
        }
    };
    Ok(updated > 0)
}

/// A website username made from the provider's name. Usernames chosen at sign-up follow stricter
/// rules; these keep whatever the provider allows, except `@` (so an email never matches one),
/// control characters and anything past 32 characters, and get a number when taken.
async fn free_username(kind: Kind, wanted: Option<&str>) -> laravel::Result<String> {
    let cleaned: String = wanted
        .unwrap_or_default()
        .chars()
        .filter(|c| *c != '@' && !c.is_control())
        .take(32)
        .collect();
    let base = match cleaned.trim() {
        base if base.chars().count() >= 2 => base.to_string(),
        _ => kind.fallback().to_string(),
    };
    for number in 1..1000 {
        let candidate = if number == 1 && base != kind.fallback() {
            base.clone()
        } else {
            // Room for the number within 32 characters.
            let suffix = number.to_string();
            let head: String = base.chars().take(32 - suffix.len()).collect();
            format!("{head}{suffix}")
        };
        let taken = User::query()
            .filter(db::raw!("lower(name) = lower({candidate})"))
            .exists()
            .await?;
        if !taken {
            return Ok(candidate);
        }
    }
    Err(std::io::Error::other("no free username").into())
}

/// Signs a guest in with the provider's account: the website account linked to it, or a new one
/// with no password and no email. Goes through the two-factor check like a password sign-in.
pub async fn sign_in(auth: &Auth<User>, session: &Session, linked: Linked) -> laravel::Result<Redirect> {
    let user = match find(linked.kind, &linked.id).await? {
        Some(user) => {
            // Keeps the shown name and picture current.
            store(user.id as i64, &linked).await?;
            user
        }
        None => {
            let name = free_username(linked.kind, linked.username.as_deref()).await?;
            let user = create!(User { name: &name }).await?;
            if !store(user.id as i64, &linked).await? {
                // Someone linked the same account at the same moment.
                return Ok(Redirect::to("/login").with("status", "Please try signing in again."));
            }
            user
        }
    };

    if two_factor::challenge_needed(session, &user, true).await? {
        return Ok(redirect!(two_factor::show_challenge));
    }
    auth.login(&user).remember(true).await?;
    Ok(Redirect::intended(dashboard::show, ()))
}

/// Links the provider's account to the signed-in user.
pub async fn link(user: &User, linked: Linked) -> laravel::Result<Redirect> {
    let label = linked.kind.label();
    let message = if store(user.id as i64, &linked).await? {
        format!("{label} is linked.")
    } else {
        format!("That {label} account is linked to another website account.")
    };
    Ok(redirect!(dashboard::show).with("status", message))
}

/// Removes a link, unless it is the account's only way to sign in.
pub async fn unlink(user: &User, kind: Kind) -> laravel::Result<Redirect> {
    let user_id = user.id as i64;
    let passkeys = db::query!("SELECT count(*) FROM passkeys WHERE user_id = {user_id}")
        .scalar::<i64>()
        .await?;
    let other = match kind {
        Kind::Discord => user.steam_id.is_some(),
        Kind::Steam => user.discord_id.is_some(),
    };
    let label = kind.label();
    if user.password.is_none() && passkeys.unwrap_or(0) == 0 && !other {
        let message = format!("Set a password or add a passkey first: {label} is your only way to sign in.");
        return Ok(redirect!(dashboard::show).with("status", message));
    }
    match kind {
        Kind::Discord => {
            db::query!(
                "UPDATE users SET discord_id = NULL, discord_name = NULL, discord_avatar = NULL WHERE id = {user_id}"
            )
            .update()
            .await?
        }
        Kind::Steam => {
            db::query!("UPDATE users SET steam_id = NULL, steam_name = NULL, steam_avatar = NULL WHERE id = {user_id}")
                .update()
                .await?
        }
    };
    Ok(redirect!(dashboard::show).with("status", format!("{label} is unlinked.")))
}

//! The user's own data: changing the username or email, downloading all of it, deleting a game account, and deleting the whole
//! account. Deleting the account only schedules it: the user is signed out, `delete_after` is set
//! 14 days ahead and, if the account has an email, a link to keep it is sent. Signing in again
//! shows the scheduled deletion and lets them cancel it. The hourly [`purge`] then removes it: the
//! game server renames the user's game accounts to `Deleted #<pid>` and locks them, so the public
//! match history stays whole, and everything else about the user is deleted.

use laravel::auth::{Auth, Authenticated};
use laravel::http::Download;
use laravel::inertia::{self, props};
use laravel::mail;
use laravel::model::update;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::session::Session;
use laravel::time::Timestamp;
use laravel::url;
use laravel::validation::{ValidRequest, invalid};
use laravel::{crypt, db};

use crate::game_api;
use crate::http::handlers::{auth as auth_handlers, dashboard, passkeys, two_factor};
use crate::mail::{DeletionScheduled, EmailChanged};
use crate::models::User;

/// How long a deleted account can still be restored.
pub const GRACE_DAYS: u64 = 14;

#[laravel::input]
#[validate(authenticated)]
pub struct DeleteAccount {
    /// The username, typed again, so no stray click deletes an account.
    #[validate(required)]
    confirm_name: String,
    password: Option<String>,
    code: Option<String>,
    passkey: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct ChangeDetails {
    /// The same rule as at sign-up.
    #[validate(
        required,
        regex(r"\A[A-Za-z0-9 _-]{2,32}\z").message("Use 2 to 32 letters, digits, spaces, dashes or underscores.")
    )]
    name: String,
    /// Blank removes it.
    #[transform(lowercase)]
    #[validate(email)]
    email: Option<String>,
    password: Option<String>,
    code: Option<String>,
    passkey: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DeleteGameAccount {
    pid: i32,
    password: Option<String>,
    code: Option<String>,
    passkey: Option<String>,
}

/// Confirms a sensitive change with whatever the account has: a two-factor or recovery code, or one
/// of its passkeys, any one of which will do. The website password counts only for an account with
/// neither: once there is a second factor, the password alone must not be enough. An account with
/// none of them (made through Discord or Steam, never given a password) has only its session.
pub async fn confirm_identity(
    auth: &Auth<User>,
    session: &Session,
    user: &User,
    password: Option<&str>,
    code: Option<&str>,
    passkey: Option<&str>,
) -> laravel::Result<()> {
    let user_id = user.id as i64;
    let has_code = two_factor::enabled(user_id).await?;
    let has_passkey = passkeys::has_any(user_id).await?;
    if user.password.is_none() && !has_code && !has_passkey {
        return Ok(());
    }

    let limit = Limit::per_minute(5);
    let key = format!("confirm:{user_id}");
    rate_limit::check(&key, limit).await??;
    rate_limit::hit(&key, limit).await?;

    let confirmed = if let Some(answer) = given(passkey).filter(|_| has_passkey) {
        if !passkeys::confirms(session, user, answer).await? {
            invalid!(passkey => "That passkey did not confirm it is you.");
        }
        true
    } else if let Some(code) = given(code).filter(|_| has_code) {
        if !two_factor::accepts(user, code).await? {
            invalid!(code => "That code is not right.");
        }
        true
    } else if let Some(password) = given(password).filter(|_| password_alone(user, has_code, has_passkey)) {
        auth_handlers::confirm_password(auth, user, Some(password)).await?;
        true
    } else {
        false
    };
    if !confirmed {
        if password_alone(user, has_code, has_passkey) {
            invalid!(password => "Confirm with your password.");
        }
        if has_code {
            invalid!(code => "Confirm with a two-factor code or a passkey.");
        }
        invalid!(passkey => "Confirm with one of your passkeys.");
    }
    rate_limit::clear(&key).await?;
    Ok(())
}

/// Which proofs [`confirm_identity`] can take from this user, for the forms.
pub async fn confirm_with(user: &User) -> laravel::Result<serde_json::Value> {
    let user_id = user.id as i64;
    let code = two_factor::enabled(user_id).await?;
    let passkey = passkeys::has_any(user_id).await?;
    Ok(serde_json::json!({
        "password": password_alone(user, code, passkey),
        "code": code,
        "passkey": passkey,
    }))
}

/// Whether the website password confirms by itself: only without a second factor.
fn password_alone(user: &User, has_code: bool, has_passkey: bool) -> bool {
    user.password.is_some() && !has_code && !has_passkey
}

/// A field the form filled in, if any.
fn given(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

#[derive(db::FromRow)]
struct Due {
    id: i64,
}

#[derive(db::FromRow)]
struct StoredSession {
    ip_address: Option<String>,
    user_agent: Option<String>,
    last_activity: Timestamp,
}

fn failed(error: game_api::Error) -> std::io::Error {
    tracing::warn!("Game API: {}", error.message());
    std::io::Error::other("The game server is unavailable. Please try again later.")
}

/// Every piece of data the website and the game server hold about the user, as one JSON file.
/// Secrets are left out (password hash, two-factor secret, recovery codes, passkey keys), as
/// they are only ever used to check a sign-in and are no use to anyone outside it.
pub async fn data(user: Authenticated<User>) -> laravel::Result<Download> {
    let user_id = user.id as i64;
    let game = game_api::data(user_id).await.map_err(failed)?;
    let passkeys = passkeys::listed(user_id).await?;
    let two_factor = two_factor::enabled(user_id).await?;
    let open = |value: Option<String>| value.and_then(|value| crypt::decrypt_string(&value).ok());
    let sessions: Vec<serde_json::Value> = db::query!(
        "SELECT ip_address, user_agent, last_activity FROM sessions WHERE user_id = {user_id} ORDER BY last_activity"
    )
    .select_as::<StoredSession>()
    .await?
    .into_iter()
    .map(|session| {
        serde_json::json!({
            "ipAddress": open(session.ip_address),
            "userAgent": open(session.user_agent),
            "lastActivity": session.last_activity,
        })
    })
    .collect();

    let export = serde_json::json!({
        "exportedAt": Timestamp::from(laravel::now()),
        "website": {
            "id": user.id,
            "username": user.name,
            "email": user.email.as_deref().map(String::as_str),
            "createdAt": user.created_at,
            "updatedAt": user.updated_at,
            "deleteAfter": user.delete_after,
            "hasPassword": user.password.is_some(),
            "twoFactorEnabled": two_factor,
            "passkeys": passkeys,
            "discord": user.discord_id.as_ref().map(|id| serde_json::json!({
                "id": id,
                "name": user.discord_name,
                "avatar": user.discord_avatar,
            })),
            "steam": user.steam_id.as_ref().map(|id| serde_json::json!({
                "id": id,
                "name": user.steam_name,
                "avatar": user.steam_avatar,
            })),
            "sessions": sessions,
        },
        "game": game,
    });
    let json = serde_json::to_string_pretty(&export).map_err(std::io::Error::other)?;
    Ok(Download::new(format!("splitsecpclive-data-{}.json", user.id), json))
}

/// Deletes one game account at once: the game server renames it to `Deleted #<pid>` and locks
/// it, and whoever plays on it is signed out. Its matches stay in the history under that name.
pub async fn delete_game_account(
    user: Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<DeleteGameAccount>,
) -> laravel::Result<Redirect> {
    confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;
    match game_api::anonymize_account(user.id as i64, form.pid).await {
        Ok(()) => Ok(redirect!(dashboard::show).with("status", "The game account is deleted.")),
        Err(game_api::Error::Refused { .. }) => laravel::abort!(404),
        Err(error) => Err(failed(error).into()),
    }
}

/// The date an account scheduled for deletion goes, for people.
fn day(moment: Timestamp) -> String {
    moment.strftime("%B %-d, %Y").to_string()
}

/// The username and email, in one form confirmed once; whichever changed is saved.
///
/// A new username signs in from then on. Free in any case, like at sign-up, except that the user's
/// own name may change case. A new email is for password resets and account notices, and a blank
/// one removes it. The old address, if any, is told, so a change made by someone else does not go
/// unnoticed; the new one is not named in that mail.
pub async fn update_details(
    Authenticated(mut user): Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<ChangeDetails>,
) -> laravel::Result<Redirect> {
    let user_id = user.id as i64;
    let name = form.name.trim().to_string();
    let renamed = name != user.name;
    let email = form
        .email
        .as_deref()
        .map(str::trim)
        .filter(|email| !email.is_empty())
        .map(str::to_string);
    let hash = email.as_deref().map(User::hash_email);
    let email_changed = hash != user.email_hash;
    if !renamed && !email_changed {
        invalid!(name => "Nothing has changed.");
    }
    if renamed {
        let taken = User::query()
            .filter(db::raw!("lower(name) = lower({name}) AND id <> {user_id}"))
            .exists()
            .await?;
        if taken {
            invalid!(name => "That username is taken.");
        }
    }
    if let Some(hash) = hash.as_ref().filter(|_| email_changed) {
        let taken = User::query()
            .filter(User::email_hash.eq(hash.clone()))
            .filter(db::raw!("id <> {user_id}"))
            .exists()
            .await?;
        if taken {
            invalid!(email => "That email is already used by another account.");
        }
    }
    confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;

    let mut said = Vec::new();
    if renamed {
        update!(user { name: &name }).await?;
        tracing::info!("Account {user_id} renamed");
        said.push(format!("Your username is now {name}."));
    }
    if email_changed {
        let old = user.email.as_deref().map(|email| email.to_string());
        update!(user {
            email: email.as_deref(),
            email_hash: hash.as_deref()
        })
        .await?;
        if let Some(old) = old {
            let mail = EmailChanged {
                name: user.name.clone(),
                removed: email.is_none(),
            };
            mail::to((old.as_str(), user.name.as_str())).queue(mail).await?;
        }
        tracing::info!("Account {user_id} changed its email");
        said.push(
            if email.is_some() {
                "Your email is changed."
            } else {
                "Your email is removed."
            }
            .to_string(),
        );
    }
    Ok(redirect!(two_factor::show).with("status", said.join(" ")))
}

/// Schedules the account for deletion and signs the user out everywhere.
pub async fn destroy(
    user: Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<DeleteAccount>,
) -> laravel::Result<Redirect> {
    if form.confirm_name.trim() != user.name {
        invalid!(confirm_name => "Type your username exactly as it is shown.");
    }
    confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;

    let user_id = user.id as i64;
    let now: Timestamp = laravel::now().into();
    let delete_after = now
        .checked_add(std::time::Duration::from_secs(GRACE_DAYS * 24 * 60 * 60))
        .map_err(std::io::Error::other)?;
    db::query!("UPDATE users SET delete_after = {delete_after} WHERE id = {user_id}")
        .update()
        .await?;
    if let Some(email) = user.email.as_deref() {
        let url = url::temporary_signed_route(restore, delete_after, user.id)?;
        let mail = DeletionScheduled {
            name: user.name.clone(),
            date: day(delete_after),
            url,
        };
        mail::to((email.as_str(), user.name.as_str())).queue(mail).await?;
    }

    auth.logout().await?;
    db::query!("DELETE FROM sessions WHERE user_id = {user_id}")
        .update()
        .await?;
    tracing::info!("Account {user_id} scheduled for deletion");

    let how = if user.email.is_some() {
        "Sign in again, or use the link we emailed you, to keep it."
    } else {
        "Sign in again to keep it."
    };
    Ok(Redirect::to("/").with(
        "status",
        format!("Your account will be deleted on {}. {how}", day(delete_after)),
    ))
}

/// What a signed-in user whose account is scheduled for deletion sees instead of the site.
pub async fn scheduled(user: Authenticated<User>) -> laravel::Result<Response> {
    let Some(delete_after) = user.delete_after else {
        return Ok(redirect!(dashboard::show).into_response());
    };
    Ok(inertia::render(
        "ScheduledDeletion",
        props! { date => day(delete_after), username => user.name.clone() },
    )
    .into_response())
}

/// Cancels the scheduled deletion, from the page signing in shows.
pub async fn cancel(user: Authenticated<User>) -> laravel::Result<Redirect> {
    let user_id = user.id as i64;
    db::query!("UPDATE users SET delete_after = NULL WHERE id = {user_id}")
        .update()
        .await?;
    Ok(redirect!(dashboard::show).with("status", "Your account is no longer scheduled for deletion."))
}

/// The emailed link: keeps the account without signing in. Only a valid, unexpired signature
/// gets here (`ValidateSignature`).
pub async fn restore(Params(id): Params<u64>) -> laravel::Result<Redirect> {
    let user_id = id as i64;
    let restored = db::query!("UPDATE users SET delete_after = NULL WHERE id = {user_id} AND delete_after IS NOT NULL")
        .update()
        .await?;
    let status = if restored == 1 {
        "Your account is kept. You can sign in as before."
    } else {
        "This account is not scheduled for deletion."
    };
    Ok(Redirect::to("/login").with("status", status))
}

/// Removes the accounts whose grace period is over. Run hourly (`src/console/mod.rs`). The game
/// server must anonymize the game accounts first: when it cannot be reached, the account waits
/// for the next run.
pub async fn purge() -> laravel::Result<()> {
    let now: Timestamp = laravel::now().into();
    let due = db::query!("SELECT id FROM users WHERE delete_after IS NOT NULL AND delete_after <= {now}")
        .select_as::<Due>()
        .await?;
    for Due { id: user_id } in due {
        if let Err(error) = game_api::anonymize(user_id).await {
            tracing::warn!(
                "Account {user_id} not deleted yet, the game API failed: {}",
                error.message()
            );
            continue;
        }
        // Passkeys go with the row (ON DELETE CASCADE); sessions carry no foreign key.
        db::query!("DELETE FROM sessions WHERE user_id = {user_id}")
            .update()
            .await?;
        db::query!("DELETE FROM users WHERE id = {user_id} AND delete_after <= {now}")
            .update()
            .await?;
        tracing::info!("Account {user_id} deleted");
    }
    Ok(())
}

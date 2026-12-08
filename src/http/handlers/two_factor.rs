//! Two-factor sign-in with an authenticator app, for website accounts only: the
//! game cannot ask for a code.

use std::time::{SystemTime, UNIX_EPOCH};

use laravel::auth::{Auth, Authenticated};
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::session::Session;
use laravel::validation::{ValidRequest, invalid};
use laravel::{crypt, db};
use sha2::{Digest, Sha256};
use totp_rs::{Builder, Secret, Totp};

use crate::http::handlers::{dashboard, passkeys};
use crate::models::User;

/// A password was right, and a code is still owed.
const PENDING_USER: &str = "two_factor_user";
const PENDING_REMEMBER: &str = "two_factor_remember";
const PENDING_SINCE: &str = "two_factor_since";
const PENDING_SECONDS: u64 = 600;
const RECOVERY_CODES: usize = 8;

#[derive(db::FromRow)]
struct Settings {
    totp_secret: Option<String>,
    totp_enabled: bool,
    totp_recovery: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct Confirmation {
    /// Checked by [`confirm_identity`](crate::http::handlers::account::confirm_identity).
    password: Option<String>,
    code: Option<String>,
    passkey: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct Confirm {
    #[validate(required, max_length(10))]
    code: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct Challenge {
    #[validate(required, max_length(32))]
    code: String,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

async fn settings(user_id: i64) -> laravel::Result<Settings> {
    let found = db::query!("SELECT totp_secret, totp_enabled, totp_recovery FROM users WHERE id = {user_id}")
        .select_as::<Settings>()
        .await?
        .into_iter()
        .next();
    found.ok_or_else(|| std::io::Error::other("the signed-in user is gone").into())
}

fn authenticator(encrypted: &str, account: &str) -> laravel::Result<Totp> {
    let secret = Secret::try_from_base32(crypt::decrypt_string(encrypted)?).map_err(std::io::Error::other)?;
    let totp = Builder::new()
        .with_secret(secret)
        .with_issuer(Some(laravel::config().app.name.replace(':', " ")))
        .with_account_name(account.replace(':', " "))
        .build()
        .map_err(std::io::Error::other)?;
    Ok(totp)
}

/// Accepts a current code from the authenticator, once.
async fn use_code(user_id: i64, totp: &Totp, code: &str) -> laravel::Result<bool> {
    let code: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    let Some(step) = totp.check(&code, now()) else {
        return Ok(false);
    };
    let step = i64::try_from(step).unwrap_or(i64::MAX);
    let used = db::query!("UPDATE users SET totp_last_step = {step} WHERE id = {user_id} AND totp_last_step < {step}")
        .update()
        .await?;
    Ok(used == 1)
}

fn hashed(code: &str) -> String {
    let code: String = code
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect();
    Sha256::digest(code).iter().map(|b| format!("{b:02x}")).collect()
}

/// Accepts a recovery code and forgets it.
async fn use_recovery_code(user_id: i64, stored: &str, code: &str) -> laravel::Result<bool> {
    let wanted = hashed(code);
    if !stored.split(' ').any(|hash| hash == wanted) {
        return Ok(false);
    }
    let left: Vec<&str> = stored.split(' ').filter(|hash| *hash != wanted).collect();
    let left = left.join(" ");
    // Only if nothing else used a code meanwhile.
    let used = db::query!("UPDATE users SET totp_recovery = {left} WHERE id = {user_id} AND totp_recovery = {stored}")
        .update()
        .await?;
    Ok(used == 1)
}

fn recovery_code() -> String {
    // 32 characters, so that every byte maps evenly.
    const ALPHABET: &[u8] = b"abcdefghijkmnpqrstuvwxyz23456789";
    let mut bytes = [0; 10];
    getrandom::fill(&mut bytes).expect("the OS random generator failed");
    let code: String = bytes
        .iter()
        .map(|b| char::from(ALPHABET[usize::from(b % 32)]))
        .collect();
    format!("{}-{}", &code[..5], &code[5..])
}

/// Whether the user has two-factor sign-in on, so a code can confirm a sensitive change.
pub async fn enabled(user_id: i64) -> laravel::Result<bool> {
    Ok(settings(user_id).await?.totp_enabled)
}

/// Accepts an authenticator or recovery code to confirm a sensitive change; false if two-factor
/// sign-in is off or the code is wrong.
pub async fn accepts(user: &User, code: &str) -> laravel::Result<bool> {
    let user_id = user.id as i64;
    let settings = settings(user_id).await?;
    let (true, Some(secret)) = (settings.totp_enabled, settings.totp_secret.as_deref()) else {
        return Ok(false);
    };
    let totp = authenticator(secret, &user.name)?;
    Ok(use_code(user_id, &totp, code).await? || use_recovery_code(user_id, &settings.totp_recovery, code).await?)
}

/// Called by sign-in once the password is right: true if a code is needed first.
pub async fn challenge_needed(session: &Session, user: &User, remember: bool) -> laravel::Result<bool> {
    let user_id = user.id as i64;
    if !settings(user_id).await?.totp_enabled {
        return Ok(false);
    }
    session.put(PENDING_USER, user_id);
    session.put(PENDING_REMEMBER, remember);
    session.put(PENDING_SINCE, now());
    Ok(true)
}

fn pending(session: &Session) -> Option<i64> {
    let since: u64 = session.get(PENDING_SINCE)?;
    (now().saturating_sub(since) < PENDING_SECONDS)
        .then(|| session.get(PENDING_USER))
        .flatten()
}

pub async fn show_challenge(session: Session) -> laravel::Result<Response> {
    if pending(&session).is_none() {
        return Ok(Redirect::to("/login").into_response());
    }
    Ok(inertia::render("auth/TwoFactor", ()).into_response())
}

pub async fn challenge(auth: Auth<User>, session: Session, form: ValidRequest<Challenge>) -> laravel::Result<Redirect> {
    let Some(user_id) = pending(&session) else {
        return Ok(Redirect::to("/login").with("status", "Please sign in again."));
    };
    let limit = Limit::per_minute(5);
    let key = format!("two-factor:{user_id}");
    rate_limit::check(&key, limit).await??;
    rate_limit::hit(&key, limit).await?;

    let user = User::find(user_id as u64).await?;
    let (Some(user), settings) = (user, settings(user_id).await?) else {
        return Ok(Redirect::to("/login"));
    };
    let Some(secret) = settings.totp_secret.as_deref() else {
        return Ok(Redirect::to("/login"));
    };
    let totp = authenticator(secret, &user.name)?;
    if !use_code(user_id, &totp, &form.code).await?
        && !use_recovery_code(user_id, &settings.totp_recovery, &form.code).await?
    {
        invalid!(code => "That code is not right.");
    }

    let remember: bool = session.get(PENDING_REMEMBER).unwrap_or_default();
    for item in [PENDING_USER, PENDING_REMEMBER, PENDING_SINCE] {
        session.forget(item);
    }
    rate_limit::clear(&key).await?;
    auth.login(&user).remember(remember).await?;

    Ok(Redirect::intended(dashboard::show, ()))
}

pub async fn show(user: Authenticated<User>, session: Session) -> laravel::Result<Page> {
    let settings = settings(user.id as i64).await?;
    // The secret is only shown while it is being set up.
    let setup = match settings.totp_secret.as_deref() {
        Some(secret) if !settings.totp_enabled => {
            let totp = authenticator(secret, &user.name)?;
            Some(serde_json::json!({
                "secret": totp.secret().to_base32(),
                "qr": totp.to_qr_base64().map_err(std::io::Error::other)?,
            }))
        }
        _ => None,
    };
    let codes_left = settings.totp_recovery.split_whitespace().count();
    let recovery_codes: Option<String> = session.get("recovery_codes");

    let passkeys = passkeys::listed(user.id as i64).await?;

    Ok(inertia::render(
        "Security",
        props! {
            passkeys,
            // Accounts made through Discord or Steam have none until their owner sets one.
            hasPassword => user.password.is_some(),
            // Typed again to delete the account.
            username => user.name.clone(),
            // Decrypted for this page only, to show and edit.
            email => user.email.as_deref().map(|email| email.to_string()),
            confirmWith => crate::http::handlers::account::confirm_with(&user).await?,
            enabled => settings.totp_enabled,
            setup,
            codesLeft => codes_left,
            recoveryCodes => recovery_codes,
        },
    ))
}

/// Confirmed like other changes: an account with passkeys must not let a leaked password set up
/// someone else's authenticator.
pub async fn start(
    user: Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<Confirmation>,
) -> laravel::Result<Redirect> {
    crate::http::handlers::account::confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;
    let user_id = user.id as i64;
    let secret = crypt::encrypt_string(&Secret::generate().to_base32())?;
    db::query!("UPDATE users SET totp_secret = {secret} WHERE id = {user_id} AND NOT totp_enabled")
        .update()
        .await?;

    Ok(redirect!(show))
}

pub async fn confirm(user: Authenticated<User>, form: ValidRequest<Confirm>) -> laravel::Result<Redirect> {
    let user_id = user.id as i64;
    let limit = Limit::per_minute(5);
    let key = format!("two-factor:{user_id}");
    rate_limit::check(&key, limit).await??;
    rate_limit::hit(&key, limit).await?;

    let settings = settings(user_id).await?;
    let Some(secret) = settings.totp_secret.as_deref().filter(|_| !settings.totp_enabled) else {
        return Ok(redirect!(show));
    };
    if !use_code(user_id, &authenticator(secret, &user.name)?, &form.code).await? {
        invalid!(code => "That code is not right.");
    }

    let (codes, stored) = new_recovery_codes();
    db::query!("UPDATE users SET totp_enabled = true, totp_recovery = {stored} WHERE id = {user_id}")
        .update()
        .await?;
    rate_limit::clear(&key).await?;

    Ok(redirect!(show)
        .with("status", "Two-factor sign-in is on.")
        .with("recovery_codes", codes.join(" ")))
}

/// A fresh set of recovery codes: the codes to show once, and their hashes to store.
fn new_recovery_codes() -> (Vec<String>, String) {
    let codes: Vec<String> = (0..RECOVERY_CODES).map(|_| recovery_code()).collect();
    let stored: Vec<String> = codes.iter().map(|code| hashed(code)).collect();
    (codes, stored.join(" "))
}

/// Replaces every recovery code with a new set, shown once; the old ones stop working. Confirmed
/// like turning two-factor off, so a code from the old set (or the app, or a passkey) will do.
pub async fn regenerate_recovery_codes(
    user: Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<Confirmation>,
) -> laravel::Result<Redirect> {
    let user_id = user.id as i64;
    if !settings(user_id).await?.totp_enabled {
        return Ok(redirect!(show));
    }
    crate::http::handlers::account::confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;
    let (codes, stored) = new_recovery_codes();
    db::query!("UPDATE users SET totp_recovery = {stored} WHERE id = {user_id} AND totp_enabled")
        .update()
        .await?;
    tracing::info!("Account {user_id} made new recovery codes");
    Ok(redirect!(show)
        .with("status", "New recovery codes are made; the old ones no longer work.")
        .with("recovery_codes", codes.join(" ")))
}

/// Turning it off takes a code or a passkey, never the password alone: a leaked password must not
/// be enough to remove the second factor that guards against it.
pub async fn disable(
    user: Authenticated<User>,
    auth: Auth<User>,
    session: Session,
    form: ValidRequest<Confirmation>,
) -> laravel::Result<Redirect> {
    crate::http::handlers::account::confirm_identity(
        &auth,
        &session,
        &user,
        form.password.as_deref(),
        form.code.as_deref(),
        form.passkey.as_deref(),
    )
    .await?;
    let user_id = user.id as i64;
    db::query!("UPDATE users SET totp_secret = NULL, totp_enabled = false, totp_recovery = '' WHERE id = {user_id}")
        .update()
        .await?;

    Ok(redirect!(show).with("status", "Two-factor sign-in is off."))
}

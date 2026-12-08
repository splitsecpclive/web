//! Website sign-up, sign-in and password resets. These are separate from game
//! accounts and their passwords.

use laravel::auth::{Auth, Authenticated, Passwords};
use laravel::hash::Password;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::session::Session;
use laravel::validation::{Field, RuleError, ValidRequest, ValidationRule, invalid};

use crate::http::handlers::{dashboard, two_factor};
use crate::models::User;

#[laravel::input]
#[validate(anyone)]
pub struct SignUp {
    #[validate(
        required,
        regex(r"\A[A-Za-z0-9 _-]{2,32}\z").message("Use 2 to 32 letters, digits, spaces, dashes or underscores."),
        FreeUsername
    )]
    name: String,
    /// Optional: only for password resets.
    #[transform(lowercase)]
    #[validate(email, FreeEmail)]
    email: Option<String>,
    #[validate(required, password)]
    password: Password,
}

#[laravel::input]
#[validate(anyone)]
pub struct Login {
    /// A username or an email address.
    #[validate(required)]
    login: String,
    #[validate(required)]
    password: Password,
    #[serde(default)]
    remember: bool,
}

#[laravel::input]
#[validate(anyone)]
pub struct ForgotPassword {
    #[transform(lowercase)]
    #[validate(required, email)]
    email: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct ResetPassword {
    #[validate(required)]
    token: String,
    #[validate(required, email)]
    email: String,
    #[validate(required, password)]
    password: Password,
}

#[laravel::input]
#[validate(authenticated)]
pub struct SetPassword {
    /// Checked by [`confirm_password`], which needs none for an account without a password.
    current_password: Option<String>,
    #[validate(required, password)]
    password: Password,
}

#[laravel::query]
pub struct ResetLink {
    #[default]
    email: String,
}

/// Confirms a sensitive change with the user's current password, if they have one. An account
/// made through Discord or Steam has none until its owner sets one: its session is the proof.
pub async fn confirm_password(auth: &Auth<User>, user: &User, password: Option<&str>) -> laravel::Result<()> {
    if user.password.is_none() {
        return Ok(());
    }
    let password = Password::from(password.unwrap_or_default().to_string());
    if !auth.check_password(&password).await? {
        invalid!(password => "The password is incorrect.");
    }
    Ok(())
}

/// Sets the website password, or changes it, which needs the current one. An account made through
/// Discord or Steam can then sign in with its username too.
pub async fn set_password(
    user: Authenticated<User>,
    auth: Auth<User>,
    form: ValidRequest<SetPassword>,
) -> laravel::Result<Redirect> {
    let had = user.password.is_some();
    if had
        && !auth
            .check_password(&Password::from(form.current_password.clone().unwrap_or_default()))
            .await?
    {
        invalid!(current_password => "The password is incorrect.");
    }
    auth.update_password(&form.password).await?;
    let message = if had {
        "Your password is changed."
    } else {
        "Your password is set."
    };
    Ok(redirect!(two_factor::show).with("status", message))
}

/// A username nobody has yet, in any case: the database's unique index is on `lower(name)`.
struct FreeUsername;

impl ValidationRule for FreeUsername {
    async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
        let Some(name) = field.value.and_then(|value| value.as_str()) else {
            return Ok(());
        };
        let name = name.trim();
        let taken = User::query()
            .filter(laravel::db::raw!("lower(name) = lower({name})"))
            .exists()
            .await?;
        if taken {
            return Err(field.reject("That username is taken."));
        }
        Ok(())
    }
}

/// An email no account has yet, found by its hash: the column itself is encrypted.
struct FreeEmail;

impl ValidationRule for FreeEmail {
    async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
        let Some(email) = field
            .value
            .and_then(|value| value.as_str())
            .filter(|email| !email.trim().is_empty())
        else {
            return Ok(());
        };
        let taken = User::query()
            .filter(User::email_hash.eq(User::hash_email(email)))
            .exists()
            .await?;
        if taken {
            return Err(field.reject("That email is already used by another account."));
        }
        Ok(())
    }
}

pub async fn show_register() -> Page {
    inertia::render("auth/Register", ())
}

pub async fn register(auth: Auth<User>, Valid(form): Valid<SignUp>) -> laravel::Result<Redirect> {
    // A blank email field means none.
    let email = form.email.filter(|email| !email.trim().is_empty());
    let email_hash = email.as_deref().map(User::hash_email);
    let user = create!(User {
        name: form.name.trim(),
        email: email,
        email_hash: email_hash,
        password: &form.password,
    })
    .await?;

    auth.login(&user).await?;

    Ok(redirect!(dashboard::show))
}

#[laravel::auth::page(login)]
pub async fn show_login() -> Page {
    inertia::render("auth/Login", ())
}

pub async fn login(auth: Auth<User>, session: Session, login: ValidRequest<Login>) -> laravel::Result<Redirect> {
    let limit = Limit::per_minute(5);
    let key = format!("login:{}|{}", login.login.trim().to_lowercase(), login.request().ip());

    rate_limit::check(&key, limit).await??;

    let Some(user) = auth.validate(&login.login, &login.password).await? else {
        rate_limit::hit(&key, limit).await?;
        invalid!(login => "These credentials do not match our records.");
    };

    rate_limit::clear(&key).await?;

    if two_factor::challenge_needed(&session, &user, login.remember).await? {
        return Ok(redirect!(two_factor::show_challenge));
    }
    auth.login(&user).remember(login.remember).await?;

    Ok(Redirect::intended(dashboard::show, ()))
}

pub async fn logout(auth: Auth<User>) -> laravel::Result<Redirect> {
    auth.logout().await?;

    Ok(Redirect::to("/"))
}

pub async fn show_forgot_password() -> Page {
    inertia::render("auth/ForgotPassword", ())
}

pub async fn send_reset_link(
    passwords: Passwords<User>,
    Valid(form): Valid<ForgotPassword>,
) -> laravel::Result<Redirect> {
    passwords.send_reset_link(&form.email).await?;

    // The same answer either way, so it never tells whether an account exists.
    Ok(Redirect::back().with("status", "If that email has an account, we've sent it a reset link."))
}

#[laravel::auth::page(reset_password)]
pub async fn show_reset_password(Params(token): Params<String>, Query(ResetLink { email }): Query<ResetLink>) -> Page {
    inertia::render("auth/ResetPassword", props! { "token" => token, "email" => email })
}

pub async fn reset_password(
    passwords: Passwords<User>,
    Valid(form): Valid<ResetPassword>,
) -> laravel::Result<Redirect> {
    passwords.reset(&form.email, &form.token, &form.password).await?;

    Ok(redirect!(show_login).with("status", "Your password has been reset."))
}

//! Signing in with Discord, or linking it to the signed-in user. Only the `identify` scope: the
//! Discord ID, username and avatar.

use laravel::auth::social;
use laravel::auth::{Auth, Authenticated};
use laravel::prelude::*;
use laravel::session::Session;

use crate::http::handlers::external::{self, Kind, Linked};
use crate::models::User;

const PROVIDER: &str = "discord";

pub async fn redirect() -> laravel::Result<Redirect> {
    social::redirect(PROVIDER)
}

pub async fn callback(auth: Auth<User>, session: Session) -> laravel::Result<Redirect> {
    let signed_in = auth.user().await?;
    let back = if signed_in.is_some() { "/dashboard" } else { "/login" };
    let profile = match social::user(PROVIDER).await {
        Ok(profile) => profile,
        Err(social::Error::Denied) => return Ok(Redirect::to(back)),
        Err(social::Error::InvalidState) => {
            return Ok(Redirect::to(back).with("status", "Discord did not answer this sign-in: please try again."));
        }
        Err(error) => return Err(error.into()),
    };
    let linked = Linked {
        kind: Kind::Discord,
        id: profile.id,
        // The handle, such as `racer_42`; the display name may be anything.
        username: profile.nickname.clone(),
        display: profile.name.or(profile.nickname),
        avatar: profile.avatar,
    };
    match signed_in {
        Some(user) => external::link(&user, linked).await,
        None => external::sign_in(&auth, &session, linked).await,
    }
}

pub async fn unlink(user: Authenticated<User>) -> laravel::Result<Redirect> {
    external::unlink(&user, Kind::Discord).await
}

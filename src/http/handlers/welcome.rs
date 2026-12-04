use laravel::auth::Auth;
use laravel::inertia::{self, Page, props};

use super::statistics;
use crate::game_api;
use crate::models::User;

pub async fn show(auth: Auth<User>) -> laravel::Result<Page> {
    let signed_in = auth.check().await?;
    // A game API outage must not take the homepage down; the page shows zeros
    // and the live stream fills them in when the server is back.
    let now = game_api::now().await.ok().flatten().map(statistics::view);
    Ok(inertia::render("Welcome", props! { signedIn => signed_in, now }))
}

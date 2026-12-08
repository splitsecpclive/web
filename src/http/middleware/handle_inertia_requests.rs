use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

use crate::models::User;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;
        Ok(props! {
            name => laravel::config().app.name.clone(),
            // APP_URL, for links in content written against the published site.
            url => laravel::config().app.url.trim_end_matches('/').to_string(),
            // For the navigation bar on every page.
            signedIn => user.is_some(),
            username => user.map(|user| user.name),
            status => request.session().ok().and_then(|session| session.get::<String>("status")),
            // A game password to show once, right after it was made.
            gamePassword => request.session().ok().and_then(|session| {
                Some(serde_json::json!({
                    "account": session.get::<String>("game_account")?,
                    "password": session.get::<String>("game_password")?,
                }))
            }),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}

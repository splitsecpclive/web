//! Discord, for signing in with Discord through the framework's social login. Only the `identify`
//! scope is asked for: the user's ID, username and avatar, never their email.

use laravel::auth::social::{self, Driver, Profile, Tokens};
use laravel::http::client;
use serde_json::Value;

pub struct Discord;

impl Driver for Discord {
    fn authorize_url(&self) -> String {
        "https://discord.com/oauth2/authorize".to_owned()
    }

    fn token_url(&self) -> String {
        "https://discord.com/api/oauth2/token".to_owned()
    }

    fn scopes(&self) -> &[&str] {
        &["identify"]
    }

    async fn user(&self, tokens: &Tokens<'_>) -> Result<Profile, social::Error> {
        let user: Value = client::get("https://discord.com/api/users/@me")
            .token(tokens.access_token())
            .ensure_successful()
            .await
            .and_then(|response| response.json())
            .map_err(|error| social::Error::Provider(error.to_string()))?;

        let id = user["id"].as_str().unwrap_or_default().to_owned();
        // Only an avatar Discord's own CDN serves, built from the ID and the image's hash.
        let avatar = user["avatar"]
            .as_str()
            .filter(|hash| hash.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'))
            .map(|hash| format!("https://cdn.discordapp.com/avatars/{id}/{hash}.png?size=64"));
        Ok(Profile {
            id,
            name: user["global_name"].as_str().map(str::to_owned),
            nickname: user["username"].as_str().map(str::to_owned),
            email: None,
            avatar,
            raw: user,
        })
    }
}

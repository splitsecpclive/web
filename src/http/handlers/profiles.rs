//! The account page reports a linked profile picture that no longer loads; the profile is read again
//! in the background (`src/profiles.rs`).

use laravel::auth::Authenticated;
use laravel::http::NoContent;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};

use crate::jobs::refresh_profile::RefreshProfile;
use crate::models::User;
use crate::profiles::{self, Provider};

/// Queues a refresh of the user's own Discord or Steam profile. At most once an hour each, so a
/// picture that stays broken does not keep asking; answers 204 either way, as the page has
/// nothing to show for it until the next visit.
pub async fn refresh(user: Authenticated<User>, Params(provider): Params<String>) -> laravel::Result<NoContent> {
    let Some(provider) = Provider::from_key(&provider) else {
        return Err(laravel::abort(404));
    };
    let linked = match provider {
        Provider::Discord => user.discord_id.is_some(),
        Provider::Steam => user.steam_id.is_some(),
    };
    if linked && profiles::can_refresh(provider) {
        let limit = Limit::per_hour(1);
        let key = format!("profile-refresh:{}:{}", provider.key(), user.id);
        if rate_limit::check(&key, limit).await?.is_ok() {
            rate_limit::hit(&key, limit).await?;
            RefreshProfile {
                user_id: user.id as i64,
                provider,
            }
            .dispatch()
            .await?;
        }
    }
    Ok(NoContent)
}

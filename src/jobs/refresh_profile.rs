use laravel::queue::{Queueable, job};

use crate::profiles::{self, Provider};

/// Reads one user's Discord or Steam profile again (`src/profiles.rs`). Debounced, so a page that
/// reports the same broken picture several times refreshes it once.
#[derive(Queueable)]
pub struct RefreshProfile {
    pub user_id: i64,
    pub provider: Provider,
}

#[job(debounce_for = 10.seconds(), tries = 3, backoff = [1.minutes(), 10.minutes()], timeout = 1.minutes())]
impl RefreshProfile {
    fn debounce_id(&self) -> String {
        format!("{}:{}", self.provider.key(), self.user_id)
    }

    async fn handle(self) -> laravel::Result<()> {
        profiles::refresh(self.user_id, self.provider).await
    }
}

mod handle_inertia_requests;

use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::prelude::*;

pub use handle_inertia_requests::HandleInertiaRequests;

use crate::models::User;

/// A signed-in user whose account is scheduled for deletion sees only that, with the choice to
/// keep it, until they do or sign out. They may still download their data.
#[middleware]
pub async fn scheduled_for_deletion(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
    const ALLOWED: [&str; 4] = ["/account/scheduled", "/account/keep", "/account/data", "/logout"];
    if !ALLOWED.contains(&request.path()) && auth.user().await?.is_some_and(|user| user.delete_after.is_some()) {
        return Ok(Redirect::to("/account/scheduled").into_response());
    }
    Ok(next.run(request).await)
}

#[middleware]
pub async fn example_middleware(request: Request, next: Next) -> Response {
    next.run(request).await
}

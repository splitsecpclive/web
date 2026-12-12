use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::{PreventRequestForgery, ValidateSignature};
use laravel::prelude::*;

use crate::http::handlers::{
    account, auth, dashboard, discord, legal, live, matches, passkeys, profiles, replay, statistics, steam, two_factor,
    welcome,
};
use crate::http::middleware::scheduled_for_deletion;

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/statistics", statistics::show);
    route.get("/legal", legal::show);
    route.get("/statistics/events", statistics::events);
    route.get("/matches", matches::show);
    route.get("/matches/{id}", replay::show);
    route.get("/matches/{id}/live/events", live::events);
    route.get("/matches/{id}/replay.json", replay::download);
    route.get("/replays/player", replay::player);
    // Sign a guest in, or link the account to the signed-in user.
    route.get("/steam/redirect", steam::redirect);
    route.get("/steam/callback", steam::callback);
    route.get("/auth/discord/redirect", discord::redirect);
    route.get("/auth/discord/callback", discord::callback);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/register", auth::show_register);
        route.post("/register", auth::register);
        route.get("/login", auth::show_login);
        route.post("/login", auth::login);
        route.get("/two-factor", two_factor::show_challenge);
        route.post("/two-factor", two_factor::challenge);
        route.post("/login/passkey/options", passkeys::sign_in_options);
        route.post("/login/passkey", passkeys::sign_in);
        route.get("/forgot-password", auth::show_forgot_password);
        route.post("/forgot-password", auth::send_reset_link);
        route.get("/reset-password/{token}", auth::show_reset_password);
        route.post("/reset-password", auth::reset_password);
    });

    // The link in the deletion email: keeps the account without signing in.
    route
        .get("/account/restore/{id}", account::restore)
        .middleware(ValidateSignature);

    route.middleware((Authenticate, scheduled_for_deletion)).group(|route| {
        route.get("/account/scheduled", account::scheduled);
        route.post("/account/keep", account::cancel);
        route.post("/game-accounts/delete", account::delete_game_account);
        route.post("/confirm/passkey/options", passkeys::confirm_options);
        route.post("/logout", auth::logout);
        route.get("/dashboard", dashboard::show);
        route.post("/game-accounts", dashboard::create);
        route.post("/game-accounts/claim", dashboard::claim);
        route.post("/game-accounts/claim-key", dashboard::claim_by_key);
        route.post("/game-accounts/password", dashboard::reset_password);
        route.post("/blocks/lift", dashboard::unblock);
        route.post("/steam/unlink", steam::unlink);
        route.post("/discord/unlink", discord::unlink);
        route.post("/profiles/{provider}/refresh", profiles::refresh);
        route.get("/security", two_factor::show);
        route.post("/security/password", auth::set_password);
        route.get("/account/data", account::data);
        route.post("/account/delete", account::destroy);
        route.post("/account/details", account::update_details);
        route.post("/passkeys/options", passkeys::registration_options);
        route.post("/passkeys", passkeys::register);
        route.post("/passkeys/remove", passkeys::remove);
        route.post("/security/two-factor", two_factor::start);
        route.post("/security/two-factor/confirm", two_factor::confirm);
        route.post("/security/two-factor/disable", two_factor::disable);
        route.post(
            "/security/two-factor/recovery-codes",
            two_factor::regenerate_recovery_codes,
        );
    });

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}

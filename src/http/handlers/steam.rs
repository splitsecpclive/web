//! Signing in with Steam, or linking it to the signed-in user, through Steam's OpenID 2.0
//! sign-in, which proves the user's SteamID64. It does not sign anyone in to the game.

use std::collections::BTreeMap;

use laravel::auth::{Auth, Authenticated};
use laravel::http::client;
use laravel::prelude::*;
use laravel::session::Session;

use crate::http::handlers::external::{self, Kind, Linked};
use crate::models::User;

const PROVIDER: &str = "https://steamcommunity.com/openid/login";
const NAMESPACE: &str = "http://specs.openid.net/auth/2.0";
const ANY_USER: &str = "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED: &str = "https://steamcommunity.com/openid/id/";
const STATE: &str = "steam_state";

/// The public profile, which needs no API key. Any part may be missing; the link stands without it.
pub struct Public {
    /// The display name, which may be anything.
    pub name: Option<String>,
    pub avatar: Option<String>,
    /// The custom profile URL's name (`steamcommunity.com/id/<name>`), the nearest thing to a
    /// login name Steam shares: the login name itself is private.
    custom_url: Option<String>,
}

/// None when Steam could not be reached or did not answer with a profile, so a refresh keeps what
/// it has rather than erasing it.
pub async fn profile(steam_id: &str) -> Option<Public> {
    let url = format!("https://steamcommunity.com/profiles/{steam_id}?xml=1");
    let response = client::get(url).await.ok().filter(|response| response.successful())?;
    let xml = response.text();
    // An unknown profile answers <response><error>, not <profile>.
    if !xml.contains("<profile>") {
        return None;
    }
    let element = |name: &str| {
        let (_, rest) = xml.split_once(&format!("<{name}><![CDATA["))?;
        let (value, _) = rest.split_once("]]>")?;
        (!value.is_empty()).then(|| value.to_string())
    };
    let name = element("steamID").map(|name| name.chars().take(64).collect());
    // Only a picture Steam itself serves is shown.
    let avatar = element("avatarMedium").filter(|url| {
        url.strip_prefix("https://")
            .and_then(|rest| rest.split_once('/'))
            .is_some_and(|(host, _)| host.ends_with(".steamstatic.com"))
    });
    let custom_url = element("customURL");
    Some(Public {
        name,
        avatar,
        custom_url,
    })
}

/// What Steam sends back, with the "openid." prefixes.
type Answer = BTreeMap<String, String>;

fn site() -> String {
    laravel::config().app.url.trim_end_matches('/').to_string()
}

fn return_to(state: &str) -> String {
    format!("{}/steam/callback?state={state}", site())
}

fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => char::from(b).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub async fn redirect(session: Session) -> laravel::Result<Redirect> {
    // Ties the answer to this browser, so nobody can link their Steam account to someone else.
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).expect("the OS random generator failed");
    let state: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    session.put(STATE, &state);

    let query: Vec<String> = [
        ("openid.ns", NAMESPACE),
        ("openid.mode", "checkid_setup"),
        ("openid.return_to", &return_to(&state)),
        ("openid.realm", &site()),
        ("openid.identity", ANY_USER),
        ("openid.claimed_id", ANY_USER),
    ]
    .iter()
    .map(|(key, value)| format!("{key}={}", encode(value)))
    .collect();

    Ok(Redirect::to(format!("{PROVIDER}?{}", query.join("&"))))
}

/// The SteamID64 the answer vouches for, if it is one to us from Steam that Steam confirms.
async fn verified(answer: &Answer, state: &str) -> laravel::Result<Option<String>> {
    let field = |name: &str| answer.get(name).map(String::as_str).unwrap_or_default();
    let claimed = field("openid.claimed_id");
    let steam_id = claimed.strip_prefix(CLAIMED).unwrap_or_default();
    // Only what Steam signed counts.
    let signed: Vec<&str> = field("openid.signed").split(',').collect();
    let covered = ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce"];
    if field("openid.mode") != "id_res"
        || field("openid.op_endpoint") != PROVIDER
        || field("openid.identity") != claimed
        || field("openid.return_to") != return_to(state)
        || !covered.iter().all(|name| signed.contains(name))
        || steam_id.len() != 17
        || !steam_id.bytes().all(|b| b.is_ascii_digit())
    {
        return Ok(None);
    }

    // Steam checks its own signature: send back all it sent, asking whether that is genuine.
    let mut check: Vec<(&str, &str)> = answer
        .iter()
        .filter(|(name, _)| name.starts_with("openid.") && *name != "openid.mode")
        .map(|(name, value)| (name.as_str(), value.as_str()))
        .collect();
    check.push(("openid.mode", "check_authentication"));
    let response = client::post(PROVIDER).form(check).await?;
    let valid = response.text().lines().any(|line| line == "is_valid:true");

    Ok(valid.then(|| steam_id.to_string()))
}

pub async fn callback(auth: Auth<User>, session: Session, request: Request) -> laravel::Result<Redirect> {
    let signed_in = auth.user().await?;
    let back = if signed_in.is_some() { "/dashboard" } else { "/login" };
    let answer: Answer = serde_urlencoded::from_str(request.uri().query().unwrap_or_default()).unwrap_or_default();
    let state: Option<String> = session.pull(STATE);
    let Some(state) = state.filter(|state| answer.get("state") == Some(state)) else {
        return Ok(Redirect::to(back).with("status", "Steam did not answer this sign-in: please try again."));
    };
    let Some(steam_id) = verified(&answer, &state).await? else {
        return Ok(Redirect::to(back).with("status", "The Steam sign-in could not be verified."));
    };

    // The link stands without the profile: a later refresh fills it in.
    let public = profile(&steam_id).await.unwrap_or(Public {
        name: None,
        avatar: None,
        custom_url: None,
    });
    let linked = Linked {
        kind: Kind::Steam,
        id: steam_id,
        username: public.custom_url.or_else(|| public.name.clone()),
        display: public.name,
        avatar: public.avatar,
    };
    match signed_in {
        Some(user) => external::link(&user, linked).await,
        None => external::sign_in(&auth, &session, linked).await,
    }
}

pub async fn unlink(user: Authenticated<User>) -> laravel::Result<Redirect> {
    external::unlink(&user, Kind::Steam).await
}

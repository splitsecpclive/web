use hmac::{Hmac, Mac};
use laravel::auth::{Authenticatable, RememberToken};
use laravel::crypt::Encrypted;
use laravel::hash::PasswordHash;
use laravel::mail::Address;
use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use sha2::Sha256;

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    /// The username people sign in with: unique regardless of case, and never containing `@`.
    pub name: String,
    /// Optional, and only for password resets. Stored encrypted with the app key, so it is never
    /// sent to pages and is found by its [`hash_email`](Self::hash_email).
    #[serde(skip)]
    pub email: Option<Encrypted<String>>,
    #[serde(skip)]
    pub email_hash: Option<String>,
    /// Proven by signing in with Steam.
    #[serde(rename = "steamId")]
    pub steam_id: Option<String>,
    #[serde(rename = "steamName")]
    pub steam_name: Option<String>,
    #[serde(rename = "steamAvatar")]
    pub steam_avatar: Option<String>,
    /// Proven by signing in with Discord.
    #[serde(rename = "discordId")]
    pub discord_id: Option<String>,
    #[serde(rename = "discordName")]
    pub discord_name: Option<String>,
    #[serde(rename = "discordAvatar")]
    pub discord_avatar: Option<String>,
    pub email_verified_at: Option<Timestamp>,
    /// None for an account made through Discord or Steam, until its owner sets one.
    #[serde(skip)]
    pub password: Option<PasswordHash>,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    /// Set when the owner deleted the account: it is removed after this, unless restored.
    #[serde(skip)]
    pub delete_after: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl User {
    /// What an email is looked up by: an HMAC-SHA256 of the lower-cased, trimmed address, keyed by
    /// the app key, in hex. Deterministic, unlike the encrypted column, and useless without the key.
    pub fn hash_email(email: &str) -> String {
        let key = laravel::config().app.key.clone().unwrap_or_default();
        let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC takes any key length");
        mac.update(email.trim().to_lowercase().as_bytes());
        mac.finalize().into_bytes().iter().map(|b| format!("{b:02x}")).collect()
    }
}

/// Where a password reset goes. Only users with an email are ever sent one: a reset is asked for by
/// email address, which [`Users`](super::Users) never matches to a username.
impl From<&User> for Address {
    fn from(user: &User) -> Self {
        let email: &str = user.email.as_deref().map(String::as_str).unwrap_or_default();
        Address::new(email).with_name(&user.name)
    }
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        let email = fake.unique().email();
        create!(User {
            // Unique, as the database's index on `lower(name)` needs.
            name: fake.unique().user_name(),
            email_hash: Some(User::hash_email(&email)),
            email: Some(email),
            email_verified_at: laravel::now(),
            password: "password",
        })
    }

    pub fn unverified(self) -> Self {
        self.state(|user, _| user.email_verified_at(None::<Timestamp>))
    }
}

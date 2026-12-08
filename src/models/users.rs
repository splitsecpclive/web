//! Finds the user signing in by their username or their email, whichever they typed.

use std::sync::Arc;

use laravel::auth::UserProvider;
use laravel::container::Container;
use laravel::db;
use laravel::hash::PasswordHash;
use laravel::model;

use super::User;

/// The session guard's user provider. [`model::Users`] finds users by one column; this one takes a
/// username (any case) or an email address, and leaves everything else to it.
pub struct Users(Arc<model::Users<User>>);

impl UserProvider for Users {
    type User = User;

    async fn find(&self, id: &u64) -> laravel::Result<Option<User>> {
        self.0.find(id).await
    }

    async fn find_for_login(&self, login: &str) -> laravel::Result<Option<User>> {
        // Usernames never contain `@`, so an email address can only match an email, by its hash.
        let login = login.trim();
        User::query()
            .filter(db::raw!("lower(name) = lower({login})") | User::email_hash.eq(User::hash_email(login)))
            .first()
            .await
    }

    async fn update_password(&self, user: &User, password: &PasswordHash) -> laravel::Result<()> {
        self.0.update_password(user, password).await
    }

    async fn update_remember_token(&self, user: &User, token: &str) -> laravel::Result<()> {
        self.0.update_remember_token(user, token).await
    }

    fn __id_column() -> &'static str {
        <model::Users<User> as UserProvider>::__id_column()
    }

    async fn __resolve(container: Container) -> laravel::Result<Arc<Self>> {
        let inner = <model::Users<User> as UserProvider>::__resolve(container).await?;
        Ok(Arc::new(Self(inner)))
    }
}

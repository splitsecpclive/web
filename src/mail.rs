//! The site's own emails. Password resets use the framework's.

use laravel::mail::Mailable;

/// Sent when a user deletes their account, if it has an email: the account is removed on `date`
/// unless they follow `url` first.
#[derive(Mailable)]
#[mail(subject = "Your account is scheduled for deletion")]
pub struct DeletionScheduled {
    pub name: String,
    pub date: String,
    pub url: String,
}

/// Sent to the old address when a user changes or removes their email.
#[derive(Mailable)]
#[mail(subject = "Your email was changed")]
pub struct EmailChanged {
    pub name: String,
    /// True when no new address was set.
    pub removed: bool,
}

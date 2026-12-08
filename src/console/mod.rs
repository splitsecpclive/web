mod inspire;

use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule.command("inspire").hourly();
    // Accounts whose 14 days to change their mind are over.
    schedule.call(crate::http::handlers::account::purge).hourly();
    // Linked Discord and Steam profiles not read in a week.
    schedule.call(crate::profiles::refresh_stale).daily();
}

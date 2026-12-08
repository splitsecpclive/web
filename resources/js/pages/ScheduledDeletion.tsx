import { Form } from '@inertiajs/react';
import { Download, LogOut, Undo2 } from 'lucide-react';

import Layout, { SubmitButton } from '../components/Layout';

/** Shown instead of the site to a signed-in user whose account is scheduled for deletion. */
export default function ScheduledDeletion({ date, username }: { date: string; username: string }) {
    return (
        <Layout title="Your account is scheduled for deletion">
            <p>
                The account <strong>{username}</strong> will be deleted on <strong>{date}</strong>. Then your game
                accounts are renamed and locked, and everything else about you is erased.
            </p>
            <p className="text-secondary">If you changed your mind, keep it: nothing is lost.</p>
            <div className="d-flex flex-wrap gap-2">
                <Form action="/account/keep" method="post">
                    <SubmitButton>
                        <Undo2 size={16} aria-hidden />
                        Keep my account
                    </SubmitButton>
                </Form>
                <a
                    href="/account/data"
                    download
                    className="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
                >
                    <Download size={16} aria-hidden />
                    Download my data
                </a>
                <Form action="/logout" method="post">
                    <SubmitButton color="secondary" outline>
                        <LogOut size={16} aria-hidden />
                        Sign out
                    </SubmitButton>
                </Form>
            </div>
        </Layout>
    );
}

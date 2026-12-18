import { Download, FileText } from 'lucide-react';

import { Section } from '../Layout';

export default function YourData() {
    return (
        <Section title="Your data" icon={<FileText size={20} aria-hidden />}>
            <p className="text-secondary">
                Download everything this site and the game server keep about you, as one JSON file: your account, linked
                Discord and Steam profiles, passkey names, sessions, game accounts, blocks and the matches you played.
                Passwords and other secrets are never included.
            </p>
            <a
                href="/account/data"
                download
                className="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
            >
                <Download size={16} aria-hidden />
                Download my data
            </a>
        </Section>
    );
}

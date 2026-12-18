import { Form } from '@inertiajs/react';
import { Ban } from 'lucide-react';
import { ListGroup, ListGroupItem } from 'reactstrap';

import { Section, SubmitButton } from '../Layout';
import { row } from './styles';

export interface Block {
    pid: number;
    blocked_pid: number;
    account: string;
    blocked: string;
}

export default function BlockedPlayers({ blocks }: { blocks: Block[] }) {
    return (
        <Section title="Blocked players" icon={<Ban size={20} aria-hidden />}>
            <p className="small text-secondary">
                Removing a friend in the game blocks them: no friends list or invitations between you.
            </p>
            {blocks.length === 0 && <p className="text-secondary mb-0">Nobody is blocked.</p>}
            <ListGroup flush>
                {blocks.map((block) => (
                    <ListGroupItem key={`${block.pid}-${block.blocked_pid}`} className={`${row} px-0`}>
                        <span>
                            {block.blocked} <span className="text-secondary">blocked by {block.account}</span>
                        </span>
                        <Form action="/blocks/lift" method="post">
                            <input type="hidden" name="pid" value={block.pid} />
                            <input type="hidden" name="blocked_pid" value={block.blocked_pid} />
                            <SubmitButton size="sm" outline color="secondary">
                                Unblock
                            </SubmitButton>
                        </Form>
                    </ListGroupItem>
                ))}
            </ListGroup>
        </Section>
    );
}

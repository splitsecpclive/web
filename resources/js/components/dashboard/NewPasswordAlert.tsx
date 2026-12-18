import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, Button } from 'reactstrap';

import GameSaveFile from '../GameSaveFile';
import { iconButton } from './styles';

/** A newly made game password, shown this once, with ways to get it into the game. */
export default function NewPasswordAlert({ account, password }: { account: string; password: string }) {
    const [copied, setCopied] = useState(false);
    // Strip any whitespace so the copied password is the bare
    // 16 characters; the readable gaps are margins between the
    // group spans below, never characters or text separators.
    const cleanPassword = password.replace(/\s/g, '');
    const passwordGroups = cleanPassword.match(/.{1,4}/g) ?? [cleanPassword];
    // "Copied" is transient: revert after a few seconds, and reset
    // whenever a freshly generated password replaces this one.
    useEffect(() => {
        setCopied(false);
    }, [cleanPassword]);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2500);
        return () => clearTimeout(timer);
    }, [copied]);
    const copyPassword = async () => {
        try {
            await navigator.clipboard.writeText(cleanPassword);
        } catch {
            const area = document.createElement('textarea');
            area.value = cleanPassword;
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        setCopied(true);
    };

    return (
        <Alert color="warning" fade={false}>
            <p className="mb-1">
                Game password for <strong>{account}</strong>:
            </p>
            {/* Gaps are margins, not characters, so that a copy of the password has none. */}
            <div className="d-flex flex-wrap align-items-center gap-3 mb-1">
                <p className="fs-4 font-monospace user-select-all mb-0">
                    {passwordGroups.map((group, index) => (
                        <span
                            key={index}
                            style={index < passwordGroups.length - 1 ? { marginRight: '0.75em' } : undefined}
                        >
                            {group}
                        </span>
                    ))}
                </p>
                <Button size="sm" color="primary" className={iconButton} onClick={copyPassword}>
                    {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                    {copied ? 'Copied' : 'Copy'}
                </Button>
            </div>
            <p className="small mb-0">
                Type it into the game now, <strong>without spaces</strong>: the gaps only make it easier to read.
                Pasting it in works with the <a href="https://github.com/splitsecpclive/overlay">overlay</a> installed;
                without the overlay, it has to be typed manually. It is not shown again, but you can get a new one.
            </p>
            <GameSaveFile account={account} password={password} />
        </Alert>
    );
}

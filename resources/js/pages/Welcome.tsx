import { Link, usePage } from '@inertiajs/react';
import { ChartColumn, CircleUser, CodeXml, LogIn, ShoppingCart, Trophy, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Container, Nav, NavItem, NavLink, TabContent, TabPane } from 'reactstrap';

import compare from '../../content/compare.md';
import connect from '../../content/connect.md';
import Backdrop from '../components/Backdrop';
import Credit from '../components/Credit';
import Disclaimer from '../components/Disclaimer';
import LobbyStatus from '../components/LobbyStatus';
import type { Now } from '../lobby';

export default function Welcome({ signedIn, now }: { signedIn: boolean; now: Now | null }) {
    const { name } = usePage<{ name: string }>().props;

    return (
        <div className="position-relative d-flex flex-column align-items-center min-vh-100 overflow-hidden bg-black">
            <Backdrop />

            {/* One Bootstrap container, so every card, the comparison table's included, is as wide as the rest. */}
            <Container className="position-relative py-3 my-auto">
                <header className="card welcome-glass text-center mb-3">
                    <div className="card-body px-4">
                        <img src="/favicon.svg" alt="" width={72} height={72} className="mb-3" />
                        <h1 className="h3 mb-3">{name}</h1>
                        <p>
                            A community-run server that brings back online play for Split/Second, whose original servers
                            have been shut down. It also provides a relay for races between networks, and you can host
                            your own.
                        </p>
                        <LobbyStatus initial={now} />
                        <nav className="d-flex flex-wrap justify-content-center gap-2 mt-4">
                            {signedIn ? (
                                <Link
                                    href="/dashboard"
                                    className="btn btn-primary d-inline-flex align-items-center gap-2"
                                >
                                    <CircleUser size={16} aria-hidden />
                                    Account
                                </Link>
                            ) : (
                                <>
                                    <Link
                                        href="/register"
                                        className="btn btn-primary d-inline-flex align-items-center gap-2"
                                    >
                                        <UserPlus size={16} aria-hidden />
                                        Create an account
                                    </Link>
                                    <Link
                                        href="/login"
                                        className="btn btn-outline-light d-inline-flex align-items-center gap-2"
                                    >
                                        <LogIn size={16} aria-hidden />
                                        Sign in
                                    </Link>
                                </>
                            )}
                        </nav>
                        <div className="d-flex flex-wrap justify-content-center gap-4 mt-3">
                            <Link href="/statistics" className="d-inline-flex align-items-center gap-2">
                                <ChartColumn size={16} aria-hidden />
                                Statistics
                            </Link>
                            <Link href="/matches" className="d-inline-flex align-items-center gap-2">
                                <Trophy size={16} aria-hidden />
                                Match history
                            </Link>
                            <a
                                href="https://github.com/splitsecpclive"
                                className="d-inline-flex align-items-center gap-2"
                            >
                                <CodeXml size={16} aria-hidden />
                                Project on GitHub
                            </a>
                            <a
                                href="https://store.steampowered.com/app/297860/SplitSecond/"
                                className="d-inline-flex align-items-center gap-2"
                            >
                                <ShoppingCart size={16} aria-hidden />
                                The game on Steam
                            </a>
                        </div>
                    </div>
                </header>

                <Connect />
                <Compare />
            </Container>

            <footer className="position-relative align-self-stretch d-flex flex-column align-items-center gap-2 p-3 text-center">
                <div className="card welcome-glass px-3 py-2">
                    <Disclaimer className="mb-1" />
                    <Credit className="mb-0" />
                </div>
            </footer>
        </div>
    );
}

/** One operating system's part of connect.md: a `<details data-os="...">` block. */
type OsPanel = { os: string; label: string; html: string };

/**
 * Splits connect.md's per-OS blocks out of its HTML. On GitHub they stay collapsible sections; here they become
 * tabs. Done on the HTML string, not the DOM, so the server-side render shows the same tabs.
 */
function splitOsPanels(html: string): { before: string; panels: OsPanel[]; after: string } {
    const block = /<details data-os="([a-z]+)">\s*<summary>([^<]*)<\/summary>([\s\S]*?)<\/details>/g;
    const matches = [...html.matchAll(block)];
    if (matches.length === 0) {
        return { before: html, panels: [], after: '' };
    }
    const first = matches[0];
    const last = matches[matches.length - 1];
    return {
        before: html.slice(0, first.index),
        panels: matches.map(([, os, label, body]) => ({ os, label, html: body })),
        after: html.slice(last.index + last[0].length),
    };
}

/** The visitor's likely operating system, from what the browser says; `null` when it is neither we build for. */
function likelyOs(): string | null {
    const hints = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = `${hints.userAgentData?.platform ?? ''} ${navigator.platform} ${navigator.userAgent}`;
    if (/android/i.test(platform)) {
        return null;
    }
    if (/linux|x11|cros|steamos/i.test(platform)) {
        return 'linux';
    }
    if (/win/i.test(platform)) {
        return 'windows';
    }
    return null;
}

const CONNECT = splitOsPanels(connect);

/** The ways to point an unmodified game at this server, written in Markdown so the README can link to them. */
function Connect() {
    const { before, panels, after } = CONNECT;
    const [selected, setSelected] = useState(panels[0]?.os ?? '');

    // Only in the browser: the server-side render keeps the first tab.
    useEffect(() => {
        const os = likelyOs();
        if (os && panels.some((panel) => panel.os === os)) {
            setSelected(os);
        }
    }, [panels]);

    return (
        <section id="connect" className="card welcome-glass">
            <div className="card-body px-4">
                <h2 className="h5 text-center mb-3">How to connect</h2>
                <div className="connect small">
                    <div dangerouslySetInnerHTML={{ __html: before }} />
                    {panels.length > 0 && (
                        <div className="os-tabs">
                            <Nav tabs>
                                {panels.map((panel) => (
                                    <NavItem key={panel.os}>
                                        <NavLink
                                            tag="button"
                                            type="button"
                                            active={selected === panel.os}
                                            onClick={() => setSelected(panel.os)}
                                        >
                                            {panel.label}
                                        </NavLink>
                                    </NavItem>
                                ))}
                            </Nav>
                            <TabContent activeTab={selected} className="os-panel">
                                {panels.map((panel) => (
                                    <TabPane key={panel.os} tabId={panel.os}>
                                        <div dangerouslySetInnerHTML={{ __html: panel.html }} />
                                    </TabPane>
                                ))}
                            </TabContent>
                        </div>
                    )}
                    <div dangerouslySetInnerHTML={{ __html: after }} />
                </div>
            </div>
        </section>
    );
}

/** What this server, Split/Second: Revised and Back on Air each do, as checked on 2026-12-05. */
function Compare() {
    return (
        <section className="card welcome-glass mt-3">
            <div className="card-body px-4">
                <h2 className="h5 text-center mb-3">How it compares</h2>
                <div className="compare small" dangerouslySetInnerHTML={{ __html: compare }} />
            </div>
        </section>
    );
}

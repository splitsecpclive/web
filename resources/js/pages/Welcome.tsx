import { Link, usePage } from '@inertiajs/react';
import { ChartColumn, CircleUser, CodeXml, LogIn, ShoppingCart, Trophy, UserPlus } from 'lucide-react';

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

            <div className="position-relative page w-100 px-3 py-3 my-auto">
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
            </div>

            <div className="position-relative page page-wide w-100 px-3 pb-3">
                <Compare />
            </div>

            <footer className="position-relative align-self-stretch d-flex flex-column align-items-center gap-2 p-3 text-center">
                <div className="card welcome-glass px-3 py-2">
                    <Disclaimer className="mb-1" />
                    <Credit className="mb-0" />
                </div>
            </footer>
        </div>
    );
}

/** The ways to point an unmodified game at this server, written in Markdown so the README can link to them. */
function Connect() {
    return (
        <section className="card welcome-glass">
            <div className="card-body px-4">
                <h2 className="h5 text-center mb-3">How to connect</h2>
                <div className="connect small" dangerouslySetInnerHTML={{ __html: connect }} />
            </div>
        </section>
    );
}

/** What this server, Split/Second: Revised and Back on Air each do, as checked on 2026-12-05. */
function Compare() {
    return (
        <section className="card welcome-glass">
            <div className="card-body px-4">
                <h2 className="h5 text-center mb-3">How it compares</h2>
                <div className="compare small" dangerouslySetInnerHTML={{ __html: compare }} />
            </div>
        </section>
    );
}

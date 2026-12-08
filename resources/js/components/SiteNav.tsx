import { Link, usePage } from '@inertiajs/react';
import { ChartColumn, CircleUser, CodeXml, LogIn, ShoppingCart, Trophy, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Collapse, Nav, Navbar, NavbarToggler, NavItem, NavLink } from 'reactstrap';

/**
 * The site's navigation, on every page. Below `lg` the links fold behind a toggler; `end` puts something of the
 * page's own (the homepage's unmute button) beside the toggler, so it stays reachable without opening the menu.
 */
export default function SiteNav({ end }: { end?: ReactNode }) {
    const { name, signedIn } = usePage<{ name: string; signedIn?: boolean }>().props;
    const [open, setOpen] = useState(false);

    return (
        <Navbar dark expand="lg" container sticky="top" className="site-nav w-100">
            <Link href="/" className="navbar-brand d-inline-flex align-items-center gap-2">
                <img src="/favicon.svg" alt="" width={28} height={28} />
                {/* The icon alone on screen; the name for screen readers. */}
                <span className="visually-hidden">{name}</span>
            </Link>
            <div className="d-flex align-items-center gap-2 order-lg-last ms-auto ms-lg-3">
                {end}
                <NavbarToggler onClick={() => setOpen(!open)} aria-label="Menu" />
            </div>
            <Collapse isOpen={open} navbar>
                <Nav navbar className="me-auto">
                    <NavItem>
                        <NavLink tag={Link} href="/statistics" className="d-flex align-items-center gap-2">
                            <ChartColumn size={16} aria-hidden />
                            Statistics
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink tag={Link} href="/matches" className="d-flex align-items-center gap-2">
                            <Trophy size={16} aria-hidden />
                            Matches
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink href="https://github.com/splitsecpclive" className="d-flex align-items-center gap-2">
                            <CodeXml size={16} aria-hidden />
                            GitHub
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink
                            href="https://store.steampowered.com/app/297860/SplitSecond/"
                            className="d-flex align-items-center gap-2"
                        >
                            <ShoppingCart size={16} aria-hidden />
                            Get the game
                        </NavLink>
                    </NavItem>
                </Nav>
                <Nav navbar className="align-items-lg-center gap-lg-2 pb-2 pb-lg-0">
                    {signedIn ? (
                        <NavItem>
                            <NavLink tag={Link} href="/dashboard" className="d-flex align-items-center gap-2">
                                <CircleUser size={16} aria-hidden />
                                Account
                            </NavLink>
                        </NavItem>
                    ) : (
                        <>
                            <NavItem>
                                <NavLink tag={Link} href="/login" className="d-flex align-items-center gap-2">
                                    <LogIn size={16} aria-hidden />
                                    Sign in
                                </NavLink>
                            </NavItem>
                            <NavItem>
                                <Link
                                    href="/register"
                                    className="btn btn-primary btn-sm d-inline-flex align-items-center gap-2 my-1 my-lg-0"
                                >
                                    <UserPlus size={16} aria-hidden />
                                    Create an account
                                </Link>
                            </NavItem>
                        </>
                    )}
                </Nav>
            </Collapse>
        </Navbar>
    );
}

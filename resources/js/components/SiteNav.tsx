import { Link, usePage } from '@inertiajs/react';
import {
    Activity,
    ChartColumn,
    CircleUser,
    CodeXml,
    FileCog,
    LayoutDashboard,
    LogIn,
    LogOut,
    ShieldCheck,
    ShoppingCart,
    Trophy,
    UserPlus,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
    Collapse,
    DropdownItem,
    DropdownMenu,
    DropdownToggle,
    Nav,
    Navbar,
    NavbarToggler,
    NavItem,
    NavLink,
    UncontrolledDropdown,
} from 'reactstrap';

/**
 * The site's navigation, on every page. Below `lg` the links fold behind a toggler; `end` puts something of the
 * page's own (the homepage's unmute button) beside the toggler, so it stays reachable without opening the menu.
 */
export default function SiteNav({ end }: { end?: ReactNode }) {
    const { props, url } = usePage<{ name: string; signedIn?: boolean; username?: string | null }>();
    const { name, signedIn, username } = props;
    const here = (href: string) => current(url, href);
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
                        <NavLink
                            tag={Link}
                            href="/statistics"
                            active={here('/statistics')}
                            aria-current={here('/statistics') ? 'page' : undefined}
                            className="d-flex align-items-center gap-2"
                        >
                            <ChartColumn size={16} aria-hidden />
                            Statistics
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink
                            tag={Link}
                            href="/matches"
                            active={here('/matches')}
                            aria-current={here('/matches') ? 'page' : undefined}
                            className="d-flex align-items-center gap-2"
                        >
                            <Trophy size={16} aria-hidden />
                            Matches
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink href="https://save-converter.went.tf/" className="d-flex align-items-center gap-2">
                            <FileCog size={16} aria-hidden />
                            Save converter
                        </NavLink>
                    </NavItem>
                    <NavItem>
                        <NavLink href="https://status.splitsecpc.live/" className="d-flex align-items-center gap-2">
                            <Activity size={16} aria-hidden />
                            Status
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
                        <UserMenu username={username ?? 'Account'} url={url} />
                    ) : (
                        <>
                            <NavItem>
                                <NavLink
                                    tag={Link}
                                    href="/login"
                                    active={here('/login')}
                                    aria-current={here('/login') ? 'page' : undefined}
                                    className="d-flex align-items-center gap-2"
                                >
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

const userLinks = [
    { href: '/dashboard', label: 'Account', icon: LayoutDashboard },
    { href: '/security', label: 'Security', icon: ShieldCheck },
] as const;

/**
 * The signed-in user's menu: a dropdown under their name on wide screens; in the folded menu on small ones, its
 * links listed under the name, one tap away instead of two.
 */
function UserMenu({ username, url }: { username: string; url: string }) {
    const inMenu = userLinks.some(({ href }) => current(url, href));
    const signOut = (className: string) => (
        <Link href="/logout" method="post" as="button" className={`${className} d-flex align-items-center gap-2`}>
            <LogOut size={16} aria-hidden />
            Sign out
        </Link>
    );

    return (
        <>
            <UncontrolledDropdown nav inNavbar className="d-none d-lg-block">
                <DropdownToggle nav caret active={inMenu} className="d-flex align-items-center gap-2">
                    <CircleUser size={16} aria-hidden />
                    {username}
                </DropdownToggle>
                <DropdownMenu end dark>
                    {userLinks.map(({ href, label, icon: Icon }) => (
                        <DropdownItem
                            key={href}
                            tag={Link}
                            href={href}
                            active={current(url, href)}
                            aria-current={current(url, href) ? 'page' : undefined}
                            className="d-flex align-items-center gap-2"
                        >
                            <Icon size={16} aria-hidden />
                            {label}
                        </DropdownItem>
                    ))}
                    <DropdownItem divider />
                    {signOut('dropdown-item')}
                </DropdownMenu>
            </UncontrolledDropdown>
            <div className="d-lg-none border-top pt-2 mt-1">
                <div className="navbar-text d-flex align-items-center gap-2 text-body-emphasis">
                    <CircleUser size={16} aria-hidden />
                    {username}
                </div>
                {userLinks.map(({ href, label, icon: Icon }) => (
                    <NavItem key={href}>
                        <NavLink
                            tag={Link}
                            href={href}
                            active={current(url, href)}
                            aria-current={current(url, href) ? 'page' : undefined}
                            className="d-flex align-items-center gap-2 ps-4"
                        >
                            <Icon size={16} aria-hidden />
                            {label}
                        </NavLink>
                    </NavItem>
                ))}
                <NavItem>{signOut('nav-link border-0 bg-transparent ps-4 w-100 text-start')}</NavItem>
            </div>
        </>
    );
}

/** Whether the page at `url` (Inertia's path and query) is `href` or one below it, such as a match under `/matches`. */
export function current(url: string, href: string): boolean {
    const path = url.split(/[?#]/)[0];
    return path === href || path.startsWith(`${href}/`);
}

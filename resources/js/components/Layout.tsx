import { usePage } from '@inertiajs/react';
import { CircleCheck, Eye, EyeOff } from 'lucide-react';
import { Children, useId, useState } from 'react';
import type { ReactNode } from 'react';
import {
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    CardTitle,
    Container,
    FormFeedback,
    FormGroup,
    FormText,
    Input,
    InputGroup,
    Label,
} from 'reactstrap';
import type { ButtonProps, InputProps } from 'reactstrap';

import Backdrop from './Backdrop';
import Credit from './Credit';
import Disclaimer from './Disclaimer';
import SiteNav from './SiteNav';

export default function Layout({
    title,
    children,
    wide = false,
    container = false,
    heading = true,
}: {
    title: string;
    /** Bootstrap's own container width, for pages of cards side by side (see `SectionGrid`). */
    container?: boolean;
    /** False when the page puts the title in its own place, such as inside a card. */
    heading?: boolean;
    children: ReactNode;
    wide?: boolean;
}) {
    const { status } = usePage<{ status?: string | null }>().props;

    return (
        <div className="position-relative d-flex flex-column min-vh-100 overflow-hidden bg-black">
            <Backdrop motion={false} />
            <SiteNav />
            <Container
                tag="main"
                className={`${container ? '' : 'page'} page-glass py-4 position-relative ${wide ? 'page-wide' : ''}`}
            >
                {heading && <h1 className="h3 mb-4">{title}</h1>}
                {status && (
                    <Alert color="success" fade={false} className="d-flex align-items-center gap-2">
                        <CircleCheck size={18} className="flex-shrink-0" aria-hidden />
                        {status}
                    </Alert>
                )}
                {children}
                <Disclaimer className="border-top mt-4 pt-3 mb-2 text-secondary" />
                <Credit className="text-secondary" />
            </Container>
        </div>
    );
}

/** Sections two to a row from `lg` up, one below; cards in a row share their height. */
export function SectionGrid({ children }: { children: ReactNode }) {
    return (
        <div className="section-grid row row-cols-1 row-cols-lg-2 g-3 mb-3">
            {Children.toArray(children).map((child, index) => (
                <div key={index} className="col">
                    {child}
                </div>
            ))}
        </div>
    );
}

/** A card with a heading; `on` puts a green On badge beside it, for a protection that is turned on. */
export function Section({
    title,
    icon,
    on,
    children,
}: {
    title: string;
    icon: ReactNode;
    on?: boolean;
    children: ReactNode;
}) {
    return (
        <Card className="mb-3">
            <CardBody>
                <CardTitle tag="h2" className="h5 d-flex align-items-center gap-2 mb-3">
                    {icon}
                    {title}
                    {on && (
                        <Badge color="success" pill className="ms-auto fs-6 fw-semibold">
                            On
                        </Badge>
                    )}
                </CardTitle>
                {children}
            </CardBody>
        </Card>
    );
}

/** A labelled input. A password gets a button that shows what was typed, instead of a second field to repeat it. */
export function Field({
    label,
    error,
    help,
    ...input
}: InputProps & { label: string; name: string; error?: string; help?: string }) {
    // Unique on the page, which can hold several forms with the same field (a password to confirm each).
    const id = useId();
    const [shown, setShown] = useState(false);
    const helpText = help && <FormText id={`${id}-help`}>{help}</FormText>;
    const described = help ? { 'aria-describedby': `${id}-help` } : {};

    if (input.type !== 'password') {
        return (
            <FormGroup>
                <Label for={id}>{label}</Label>
                <Input id={id} invalid={Boolean(error)} {...described} {...input} />
                {error && <FormFeedback>{error}</FormFeedback>}
                {helpText}
            </FormGroup>
        );
    }
    return (
        <FormGroup>
            <Label for={id}>{label}</Label>
            {/* has-validation keeps the rounded corners right while the error shows. */}
            <InputGroup className={error ? 'has-validation' : undefined}>
                <Input id={id} invalid={Boolean(error)} {...described} {...input} type={shown ? 'text' : 'password'} />
                <Button
                    type="button"
                    color="secondary"
                    outline
                    onClick={() => setShown(!shown)}
                    aria-pressed={shown}
                    aria-controls={id}
                    aria-label={shown ? 'Hide password' : 'Show password'}
                    title={shown ? 'Hide password' : 'Show password'}
                >
                    {shown ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                </Button>
                {error && <FormFeedback>{error}</FormFeedback>}
            </InputGroup>
            {helpText}
        </FormGroup>
    );
}

export function SubmitButton({ children, ...props }: ButtonProps) {
    return (
        <Button type="submit" color="primary" className="d-inline-flex align-items-center gap-2" {...props}>
            {children}
        </Button>
    );
}

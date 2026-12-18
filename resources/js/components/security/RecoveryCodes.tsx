import { Alert } from 'reactstrap';

/** Shown once, when they are made. */
export default function RecoveryCodes({ codes: recoveryCodes }: { codes: string }) {
    return (
        <Alert color="warning" fade={false}>
            <p>
                Keep these recovery codes somewhere safe. Each signs you in once if you lose your authenticator. They
                are not shown again.
            </p>
            <ul className="list-unstyled font-monospace user-select-all mb-0">
                {recoveryCodes.split(' ').map((code) => (
                    <li key={code}>{code}</li>
                ))}
            </ul>
        </Alert>
    );
}

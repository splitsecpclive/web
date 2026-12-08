import type { SimpleIcon } from 'simple-icons';

/** A brand's own mark from simple-icons, in the current text colour unless `color` asks for the brand's. */
export default function BrandIcon({ icon, size = 16, color }: { icon: SimpleIcon; size?: number; color?: boolean }) {
    return (
        <svg
            role="img"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill={color ? `#${icon.hex}` : 'currentColor'}
            aria-hidden
        >
            <path d={icon.path} />
        </svg>
    );
}

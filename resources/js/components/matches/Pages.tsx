import { Link } from '@inertiajs/react';
import { Fragment } from 'react';

/** The page links: the first and last, and two either side of this one. */
export default function Pages({ page, pages }: { page: number; pages: number }) {
    if (pages <= 1) return null;
    const shown = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])]
        .filter((number) => number >= 1 && number <= pages)
        .sort((a, b) => a - b);
    const href = (number: number) => (number === 1 ? '/matches' : `/matches?page=${number}`);
    return (
        <nav aria-label="Match history pages" className="mt-3">
            <ul className="pagination pagination-sm flex-wrap mb-0">
                <li className={`page-item ${page <= 1 ? 'disabled' : ''}`}>
                    {page <= 1 ? (
                        <span className="page-link">Newer</span>
                    ) : (
                        <Link className="page-link" href={href(page - 1)} rel="prev">
                            Newer
                        </Link>
                    )}
                </li>
                {shown.map((number, index) => (
                    <Fragment key={number}>
                        {index > 0 && number - shown[index - 1] > 1 && (
                            <li className="page-item disabled">
                                <span className="page-link">…</span>
                            </li>
                        )}
                        <li className={`page-item ${number === page ? 'active' : ''}`}>
                            <Link
                                className="page-link"
                                href={href(number)}
                                aria-current={number === page ? 'page' : undefined}
                            >
                                {number}
                            </Link>
                        </li>
                    </Fragment>
                ))}
                <li className={`page-item ${page >= pages ? 'disabled' : ''}`}>
                    {page >= pages ? (
                        <span className="page-link">Older</span>
                    ) : (
                        <Link className="page-link" href={href(page + 1)} rel="next">
                            Older
                        </Link>
                    )}
                </li>
            </ul>
        </nav>
    );
}

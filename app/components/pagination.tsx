import { Link } from "react-router";

interface Props {
  page: number;
  totalPages: number;
  label: string;
  getPageUrl: (page: number) => string;
}

const LINK_CLASS_NAME =
  "rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary active:bg-mk-tertiary";

export default function Pagination({
  page,
  totalPages,
  label,
  getPageUrl,
}: Props) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav aria-label={label} className="my-6 flex items-center gap-4">
      {page > 1 && (
        <Link to={getPageUrl(page - 1)} rel="prev" className={LINK_CLASS_NAME}>
          Previous
        </Link>
      )}
      <p>
        Page {page} of {totalPages}
      </p>
      {page < totalPages && (
        <Link to={getPageUrl(page + 1)} rel="next" className={LINK_CLASS_NAME}>
          Next
        </Link>
      )}
    </nav>
  );
}

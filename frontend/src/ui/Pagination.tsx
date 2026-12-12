import { ChevronLeft, ChevronRight } from "lucide-react";

export function Pagination({ page, pages, onChange, label, disabled = false, compact = false, showSinglePage = false }: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
  showSinglePage?: boolean;
}) {
  if (pages <= 1 && !showSinglePage) return null;
  return (
    <nav className="pagination text-actions" aria-label={label}>
      <button type="button" aria-label={compact ? "上一页" : undefined} disabled={disabled || page === 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft className="ui-icon" aria-hidden="true" />{!compact && "上一页"}
      </button>
      <span role="status" aria-live="polite" aria-atomic="true">{page} / {pages}</span>
      <button type="button" aria-label={compact ? "下一页" : undefined} disabled={disabled || page === pages} onClick={() => onChange(page + 1)}>
        {!compact && "下一页"}<ChevronRight className="ui-icon" aria-hidden="true" />
      </button>
    </nav>
  );
}

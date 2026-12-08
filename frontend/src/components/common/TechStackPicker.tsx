import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconPlus, IconX } from '../../icons';

interface TechStackPickerProps {
  idPrefix: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  placeholder?: string;
}

const MAX_SELECTED_TECHNOLOGIES = 20;
const MAX_CUSTOM_LENGTH = 50;

export const TechStackPicker: React.FC<TechStackPickerProps> = ({
  idPrefix,
  options,
  selected,
  onChange,
  placeholder = 'Search catalog or type custom technology...',
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [inputNotice, setInputNotice] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const normalizedOptionsByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of options) {
      map.set(option.trim().toLowerCase(), option);
    }
    return map;
  }, [options]);

  const trimmedQuery = useMemo(() => query.trim().replace(/\s+/g, ' '), [query]);

  const visibleOptions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    return options.filter((option) => option.toLowerCase().includes(q));
  }, [options, trimmedQuery]);

  const selectedKeys = useMemo(
    () => new Set(selected.map((item) => item.trim().toLowerCase())),
    [selected],
  );

  const exactCatalogMatch = trimmedQuery
    ? normalizedOptionsByKey.get(trimmedQuery.toLowerCase())
    : undefined;
  const candidateCustomValue = exactCatalogMatch ?? trimmedQuery;
  const canAddCustom =
    Boolean(trimmedQuery) &&
    !selectedKeys.has(candidateCustomValue.toLowerCase()) &&
    !exactCatalogMatch;

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const toggleOption = (option: string) => {
    setInputNotice(null);
    const key = option.trim().toLowerCase();
    if (selectedKeys.has(key)) {
      onChange(selected.filter((item) => item.trim().toLowerCase() !== key));
      return;
    }
    if (selected.length >= MAX_SELECTED_TECHNOLOGIES) {
      setInputNotice(`You can select up to ${MAX_SELECTED_TECHNOLOGIES} technologies.`);
      return;
    }
    onChange([...selected, option]);
  };

  const addCustomEntries = (rawInput: string) => {
    setInputNotice(null);
    const parts = rawInput
      .split(',')
      .map((part) => part.trim().replace(/\s+/g, ' '))
      .filter(Boolean);

    if (parts.length === 0) return;

    let next = [...selected];
    const nextKeys = new Set(next.map((item) => item.trim().toLowerCase()));
    let rejectedReason: string | null = null;

    for (const part of parts) {
      if (/[<>]/.test(part)) {
        rejectedReason = 'Technology names cannot include < or >.';
        continue;
      }
      if (part.length > MAX_CUSTOM_LENGTH) {
        rejectedReason = `Keep each technology name under ${MAX_CUSTOM_LENGTH} characters.`;
        continue;
      }
      const canonical = normalizedOptionsByKey.get(part.toLowerCase()) ?? part;
      const key = canonical.toLowerCase();
      if (nextKeys.has(key)) {
        continue;
      }
      if (next.length >= MAX_SELECTED_TECHNOLOGIES) {
        rejectedReason = `Maximum of ${MAX_SELECTED_TECHNOLOGIES} technologies reached.`;
        break;
      }
      next.push(canonical);
      nextKeys.add(key);
    }

    onChange(next);
    setQuery('');
    if (rejectedReason) {
      setInputNotice(rejectedReason);
    }
  };

  const removeItem = (itemToRemove: string) => {
    setInputNotice(null);
    const key = itemToRemove.trim().toLowerCase();
    onChange(selected.filter((item) => item.trim().toLowerCase() !== key));
  };

  return (
    <div ref={dropdownRef} className="tech-picker relative">
      <button
        id={`${idPrefix}-trigger`}
        type="button"
        aria-expanded={isOpen}
        aria-controls={`${idPrefix}-menu`}
        onClick={() => setIsOpen((open) => !open)}
        className="tech-picker-trigger flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm outline-none transition"
      >
        <span className="truncate font-medium">
          {selected.length
            ? `${selected.length} ${selected.length === 1 ? 'technology' : 'technologies'} selected`
            : 'Select or add technologies'}
        </span>
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 border-b-2 border-r-2 border-current transition-transform"
          style={{
            transform: `translateY(${isOpen ? '2px' : '-2px'}) rotate(${isOpen ? '225deg' : '45deg'})`,
          }}
        />
      </button>

      {selected.length > 0 && (
        <ul
          className="mt-2.5 flex flex-wrap gap-1.5"
          aria-label="Selected technologies"
        >
          {selected.map((tech) => {
            const isCatalog = normalizedOptionsByKey.has(tech.trim().toLowerCase());
            return (
              <li key={tech} className="tech-picker-chip inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium">
                <span>{tech}</span>
                {!isCatalog && (
                  <span className="tech-picker-custom-badge rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    Custom
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeItem(tech)}
                  aria-label={`Remove ${tech}`}
                  className="tech-picker-chip-remove inline-flex h-4 w-4 items-center justify-center rounded transition"
                >
                  <IconX className="h-3 w-3" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {isOpen && (
        <div
          id={`${idPrefix}-menu`}
          className="tech-picker-menu absolute left-0 right-0 z-30 mt-2 w-full rounded-xl border p-3 shadow-[var(--shadow-popover)]"
        >
          <label htmlFor={`${idPrefix}-search`} className="sr-only">
            Search catalog or enter a custom technology
          </label>
          <div className="flex gap-2">
            <input
              id={`${idPrefix}-search`}
              type="text"
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setInputNotice(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (exactCatalogMatch && !selectedKeys.has(exactCatalogMatch.toLowerCase())) {
                    toggleOption(exactCatalogMatch);
                    setQuery('');
                  } else if (trimmedQuery) {
                    addCustomEntries(trimmedQuery);
                  }
                }
              }}
              placeholder={placeholder}
              className="tech-picker-search min-h-10 min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm outline-none transition"
            />
            {trimmedQuery && (
              <button
                type="button"
                onClick={() => addCustomEntries(trimmedQuery)}
                disabled={selected.length >= MAX_SELECTED_TECHNOLOGIES}
                className="tech-picker-add-btn inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                <IconPlus className="h-3.5 w-3.5" />
                Add
              </button>
            )}
          </div>

          {canAddCustom && (
            <button
              type="button"
              onClick={() => addCustomEntries(trimmedQuery)}
              disabled={selected.length >= MAX_SELECTED_TECHNOLOGIES}
              className="tech-picker-custom-action mt-2 flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <IconPlus className="h-3.5 w-3.5 shrink-0" />
                Add custom technology: “{trimmedQuery}”
              </span>
              <span className="shrink-0 font-mono text-xs opacity-80">
                Enter
              </span>
            </button>
          )}

          {inputNotice && (
            <p role="alert" className="tech-picker-notice mt-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium">
              {inputNotice}
            </p>
          )}

          <div className="mt-2 max-h-52 overflow-y-auto pr-0.5" role="group" aria-label="Technology catalog options">
            {visibleOptions.map((option) => {
              const isSelected = selectedKeys.has(option.trim().toLowerCase());
              const disabled = !isSelected && selected.length >= MAX_SELECTED_TECHNOLOGIES;
              return (
                <label
                  key={option}
                  className={`tech-picker-option flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                    isSelected ? 'is-selected' : ''
                  } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={disabled}
                    onChange={() => toggleOption(option)}
                    className="h-4 w-4 shrink-0 accent-[var(--ui-accent-strong)]"
                  />
                  <span className="truncate">{option}</span>
                </label>
              );
            })}
            {visibleOptions.length === 0 && !canAddCustom && (
              <p className="tech-picker-empty px-2.5 py-3 text-xs">
                No catalog match. Type any custom technology name above and click Add.
              </p>
            )}
          </div>

          <div className="tech-picker-footer mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px]" aria-live="polite">
            <span>
              {selected.length} / {MAX_SELECTED_TECHNOLOGIES} selected
            </span>
            <span>Catalog & custom entries supported</span>
          </div>
        </div>
      )}
    </div>
  );
};

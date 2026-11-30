import React, { useEffect, useMemo, useRef, useState } from 'react';

interface TechStackPickerProps {
  idPrefix: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

const MAX_SELECTED_TECHNOLOGIES = 20;

export const TechStackPicker: React.FC<TechStackPickerProps> = ({
  idPrefix,
  options,
  selected,
  onChange,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const visibleOptions = useMemo(
    () => options.filter((option) => option.toLowerCase().includes(query.trim().toLowerCase())),
    [options, query],
  );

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
    onChange(
      selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option],
    );
  };

  return (
    <div ref={dropdownRef} className="relative">
      <button
        id={`${idPrefix}-trigger`}
        type="button"
        aria-expanded={isOpen}
        aria-controls={`${idPrefix}-menu`}
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5 text-left text-sm text-black outline-none transition hover:border-violet-300/30 focus:border-violet-300/40"
      >
        <span className="truncate text-black">
          {selected.length ? `${selected.length} technologies selected` : 'Select technologies'}
        </span>
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 border-b border-r border-current transition-transform"
          style={{ transform: `translateY(${isOpen ? '2px' : '-2px'}) rotate(${isOpen ? '225deg' : '45deg'})` }}
        />
      </button>
      {selected.length > 0 && (
        <p className="mt-1.5 truncate text-[11px] text-black" title={selected.join(', ')}>
          {selected.join(', ')}
        </p>
      )}
      {isOpen && (
        <div
          id={`${idPrefix}-menu`}
          className="absolute z-30 mt-2 w-full rounded-xl border border-white/15 bg-[#19112B] p-3 text-black shadow-2xl"
        >
          <label htmlFor={`${idPrefix}-search`} className="sr-only">
            Search technology options
          </label>
          <input
            id={`${idPrefix}-search`}
            type="search"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search technologies..."
            className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-black outline-none placeholder:text-gray-600 focus:border-violet-300/40"
          />
          <div className="mt-2 max-h-52 overflow-y-auto" role="group" aria-label="Technology options">
            {visibleOptions.map((option) => {
              const isSelected = selected.includes(option);
              return (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                    isSelected ? 'bg-violet-400/15 text-black' : 'text-black hover:bg-white/[0.06]'
                  } ${!isSelected && selected.length >= MAX_SELECTED_TECHNOLOGIES ? 'cursor-not-allowed opacity-40' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={!isSelected && selected.length >= MAX_SELECTED_TECHNOLOGIES}
                    onChange={() => toggleOption(option)}
                    className="h-3.5 w-3.5 accent-violet-400"
                  />
                  {option}
                </label>
              );
            })}
            {visibleOptions.length === 0 && (
              <p className="px-2.5 py-3 text-xs text-black">No matching technologies.</p>
            )}
          </div>
          <p className="mt-2 border-t border-white/[0.08] pt-2 text-[11px] text-black" aria-live="polite">
            {selected.length} selected · choose up to {MAX_SELECTED_TECHNOLOGIES}
          </p>
        </div>
      )}
    </div>
  );
};

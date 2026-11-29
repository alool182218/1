"use client";

import { useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { searchSurahs } from "../_lib/quran";
import { inputCls } from "./ui";

type Item = { id: number; name: string };

/**
 * A surah field you type into: "ب" lists the surahs starting with ب, "67" finds الملك.
 * Arrow keys move, Enter picks. Submits the surah number under `name`.
 */
export function SurahPicker<T extends Item>({
  surahs,
  value,
  onChange,
  name,
  required,
  detail,
  placeholder = "اكتب اسم السورة أو رقمها",
}: {
  surahs: T[];
  value: number;
  onChange: (id: number) => void;
  name?: string;
  required?: boolean;
  detail?: (s: T) => string;
  placeholder?: string;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const selected = surahs.find((s) => s.id === value);
  const results = open ? searchSurahs(surahs, query) : [];

  const pick = (s: T) => {
    onChange(s.id);
    setOpen(false);
    setQuery("");
    input.current?.blur();
  };

  return (
    <div className="relative">
      {name && <input type="hidden" name={name} value={value || ""} />}
      <Search
        size={14}
        strokeWidth={1.75}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted"
        aria-hidden
      />
      <input
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        required={required && !value}
        value={open ? query : selected ? `${selected.id}. ${selected.name}` : ""}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setQuery("");
          setActive(0);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (results[active]) pick(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
        className={`${inputCls} pr-8`}
        autoComplete="off"
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-[min(28rem,70vh)] overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-lg"
        >
          {results.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted">لا توجد سورة بهذا الاسم</li>
          ) : (
            results.map((s, i) => (
              <li
                key={s.id}
                role="option"
                aria-selected={s.id === value}
                // mousedown, so the pick happens before the input loses focus
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
                  i === active ? "bg-primary-soft text-primary" : ""
                }`}
              >
                <span className="w-7 shrink-0 text-xs tabular-nums text-muted">{s.id}</span>
                <span className="flex-1">{s.name}</span>
                {detail && <span className="text-xs text-muted">{detail(s)}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

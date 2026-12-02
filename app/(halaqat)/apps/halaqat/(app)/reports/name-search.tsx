"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { nameStarts } from "../../_lib/text";
import { inputCls } from "../../_components/ui";

/** Student name search: as you type, the names that start with it are listed; picking one opens that student's report. */
export function NameSearch({ names, initial }: { names: { id: number; name: string }[]; initial: string }) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [picked, setPicked] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const matches = useMemo(() => (value.trim() ? names.filter((n) => nameStarts(n.name, value)).slice(0, 10) : []), [names, value]);
  const shown = open && matches.length > 0;

  const pick = (n: { id: number; name: string }) => {
    setValue(n.name);
    setPicked(n.id);
    setOpen(false);
    // The input holds the new value only after React renders it.
    requestAnimationFrame(() => input.current?.form?.requestSubmit());
  };

  return (
    <span className="relative block">
      {picked && <input type="hidden" name="s" value={picked} />}
      <Search size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        type="search"
        name="q"
        value={value}
        autoComplete="off"
        placeholder="اسم الطالب"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        onChange={(e) => {
          setValue(e.target.value);
          setPicked(null);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!shown) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = matches.length;
            setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(matches[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className={`${inputCls} w-52 pr-8`}
      />
      {shown && (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 top-full z-20 mt-1 max-h-64 w-full min-w-52 overflow-y-auto rounded-md border border-line bg-surface py-1 text-xs shadow-lg"
        >
          {matches.map((n, i) => (
            <li
              key={n.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(n);
              }}
              className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-primary/10 text-primary" : "hover:bg-canvas"}`}
            >
              {n.name}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

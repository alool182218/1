"use client";

import { useOptimistic, useTransition } from "react";

/** An on/off switch that saves as soon as it is pressed. */
export function Switch({ on, label, action }: { on: boolean; label: string; action: () => Promise<void> }) {
  const [shown, setShown] = useOptimistic(on);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      aria-label={label}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setShown(!shown);
          await action();
        })
      }
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${shown ? "bg-primary" : "bg-line"} disabled:opacity-70`}
    >
      <span
        className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${shown ? "right-0.5" : "right-[1.375rem]"}`}
      />
    </button>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookMarked, BookOpenCheck, CalendarCheck, ChartColumn, Repeat, ShieldCheck, UserCog, Users, type LucideIcon } from "lucide-react";

const B = "/apps/halaqat";

type Item = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean; ownerOnly?: boolean };
type Access = { isAdmin: boolean; isOwner: boolean; hidden?: string[] };

const ITEMS: Item[] = [
  { href: B, label: "الحضور", icon: CalendarCheck },
  { href: `${B}/hifz`, label: "الحفظ", icon: BookOpenCheck },
  { href: `${B}/muraja`, label: "المراجعة", icon: Repeat },
  { href: `${B}/students`, label: "الطلاب", icon: Users },
  { href: `${B}/groups`, label: "الحلقات", icon: BookMarked },
  { href: `${B}/reports`, label: "التقارير", icon: ChartColumn },
  { href: `${B}/staff`, label: "المستخدمون", icon: UserCog, adminOnly: true },
  { href: `${B}/settings`, label: "الصلاحيات", icon: ShieldCheck, ownerOnly: true },
];

/** `hidden`: sections turned off on the permissions page. */
function useItems({ isAdmin, isOwner, hidden = [] }: Access) {
  const pathname = usePathname();
  return ITEMS.filter((i) => (isAdmin || !i.adminOnly) && (isOwner || !i.ownerOnly) && !hidden.includes(i.href)).map((i) => ({
    ...i,
    active: i.href === B ? pathname === B : pathname.startsWith(i.href),
  }));
}

export function SideNav(access: Access) {
  const items = useItems(access);
  return (
    <nav className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex h-9 items-center gap-2.5 rounded-md px-3 text-sm transition-colors ${
            active ? "bg-primary-soft font-bold text-primary" : "text-muted hover:bg-canvas hover:text-ink"
          }`}
        >
          <Icon size={17} strokeWidth={1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav(access: Access) {
  const items = useItems(access);
  return (
    <nav
      className="grid border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "text-primary" : "text-muted"}`}
        >
          <Icon size={19} strokeWidth={active ? 2 : 1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

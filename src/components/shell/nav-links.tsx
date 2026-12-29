"use client";

import { House, Map, MapPin } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePreferences } from "@/components/preferences";

const LINKS = [
  { href: "/", label: "home", Icon: House },
  { href: "/map", label: "map", Icon: Map },
  { href: "/places", label: "places", Icon: MapPin },
] as const;

/** The top bar and the bottom bar both hold this; CSS shows one of them at each width. */
export function NavLinks({ className }: { className: string }) {
  const { t } = usePreferences();
  const pathname = usePathname();
  return (
    <nav className={className} aria-label={t("mainNavigation")}>
      {LINKS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className="shell-nav-link"
          aria-current={pathname === href ? "page" : undefined}
        >
          <Icon aria-hidden="true" size={22} />
          <span>{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}

"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { uploadsAvailable } from "@/lib/upload/available";
import { howItWorksPath } from "@/lib/how-it-works";

interface HeaderProps {
  subtitle?: string;
  /** When provided with countries, renders the subtitle as a country switcher */
  currentCountryId?: string;
  countries?: { id: string; name: string }[];
  /** When set, scopes nav links to this path (e.g. "/mongolia") so standalone
   *  country routes never expose navigation to other countries. */
  basePath?: string;
  /** Path the country switcher navigates to. Defaults to "/dashboard".
   *  Side pages (e.g. "/prototypes") pass their own so switching country
   *  keeps the user on the same view. */
  switcherPath?: string;
  /** Per-model run the current page shows (`?model=`), carried onto the
   *  Explore link so both surfaces read the same outputs. */
  model?: string | null;
}

export function Header({
  subtitle,
  currentCountryId,
  countries,
  basePath,
  switcherPath = "/dashboard",
  model,
}: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("header");
  const showSwitcher = currentCountryId && countries && countries.length > 1;

  // Explore has a country-scoped route only, so the item appears wherever a
  // country is known (standalone routes via basePath, the demo dashboard via
  // currentCountryId) and not on country-less pages.
  const explorePath = basePath
    ? `${basePath}/explore`
    : currentCountryId
      ? `/${currentCountryId}/explore`
      : null;
  const exploreHref =
    explorePath && model ? `${explorePath}?model=${encodeURIComponent(model)}` : explorePath;
  const exploreItem = exploreHref ? [{ href: exploreHref, label: t("nav.explore") }] : [];
  // Uploads only where Python runs, and never from a country shared on its own.
  const uploadItem = uploadsAvailable(currentCountryId ?? basePath?.replace(/^\//, ""))
    ? [{ href: `${basePath ?? ""}/upload`, label: t("nav.uploadData") }]
    : [];
  // How it works: a country shared on its own has its own, told on its data.
  const howItWorksHref = howItWorksPath(currentCountryId ?? basePath?.replace(/^\//, ""));
  const navItems = basePath
    ? [
        { href: basePath, label: t("nav.home") },
        ...exploreItem,
        { href: howItWorksHref, label: t("nav.howItWorks") },
        ...uploadItem,
      ]
    : [
        { href: "/", label: t("nav.home") },
        ...exploreItem,
        { href: howItWorksHref, label: t("nav.howItWorks") },
        ...uploadItem,
      ];

  // Prototypes link preserves the active country when the caller gives us
  // one (dashboard and prototypes pages do). On pages without a country
  // context (home picker, upload wizard), it falls back to the bare
  // /prototypes route which redirects to the picker. Deliberately avoids
  // useSearchParams because that forces any page rendering Header to opt
  // out of Next.js static generation.
  const prototypesHref = currentCountryId
    ? `/prototypes?country=${currentCountryId}`
    : "/prototypes";

  return (
    <header className="border-b border-gray-100 sticky top-0 bg-white z-10">
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href={basePath ?? "/"}>
            <Image
              src="/undp-logo.png"
              alt="UNDP"
              width={48}
              height={72}
              className="h-12 w-auto"
            />
          </Link>
          <div>
            <Link
              href={basePath ?? "/"}
              className="text-sm font-medium text-[var(--undp-black)] hover:text-[var(--undp-blue)] transition-colors"
            >
              {t("brand")}
            </Link>
            {showSwitcher ? (
              <select
                value={currentCountryId}
                onChange={(e) =>
                  router.push(`${switcherPath}?country=${e.target.value}`)
                }
                className="block text-xs text-[var(--undp-gray)] bg-transparent border-none cursor-pointer focus:outline-none hover:text-[var(--undp-blue)]"
              >
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : subtitle ? (
              <p className="text-xs text-[var(--undp-gray)]">{subtitle}</p>
            ) : null}
          </div>
        </div>
        <nav className="flex items-center gap-6 text-sm">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={`transition-colors ${
                pathname === item.href
                  ? "text-[var(--undp-blue)] font-medium"
                  : "text-[var(--undp-gray)] hover:text-[var(--undp-blue)]"
              }`}
            >
              {item.label}
            </Link>
          ))}
          {/* Quiet entry point for the prototypes scratchpad — intentionally
              subdued so it reads as "extra, internal" next to primary nav. */}
          {!basePath && (
            <Link
              href={prototypesHref}
              aria-current={pathname === "/prototypes" ? "page" : undefined}
              className={`text-[11px] italic tracking-wide transition-colors ${
                pathname === "/prototypes"
                  ? "text-[var(--undp-blue)]"
                  : "text-gray-400 hover:text-[var(--undp-gray)]"
              }`}
            >
              {t("nav.prototypes")}
            </Link>
          )}
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}

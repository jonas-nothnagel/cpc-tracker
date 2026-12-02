import type { Metadata } from "next";
import { existsSync } from "fs";
import { join } from "path";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getCountry } from "@/config/countries";
import { redirect } from "@/i18n/navigation";
import { howItWorksFile } from "@/lib/how-it-works";

interface Props {
  params: Promise<{ locale: string; country: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata.methodology" });
  return { title: t("title"), description: t("description") };
}

/**
 * "How the analysis works" told on one country's own data, for a country
 * shared on its own: its copy of the walkthrough
 * (public/methodology-experience.{id}.html, written by
 * scripts/methodology-i18n/build_countryx.py), framed full-screen like the
 * general page (src/app/[locale]/methodology). The copy leads only back to
 * the country's brief. It is in English, so other languages are sent there.
 */
export default async function CountryHowItWorksPage({ params }: Props) {
  const { locale, country } = await params;
  const entry = getCountry(country);
  if (!entry || !entry.visible) notFound();
  const file = howItWorksFile(entry.id);
  if (!existsSync(join(process.cwd(), "public", file))) notFound();
  if (locale !== "en") redirect({ href: `/${entry.id}/how-it-works`, locale: "en" });
  setRequestLocale(locale);
  const t = await getTranslations("metadata.methodology");

  return (
    <iframe
      src={`/${file}`}
      title={t("title")}
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", border: 0 }}
    />
  );
}

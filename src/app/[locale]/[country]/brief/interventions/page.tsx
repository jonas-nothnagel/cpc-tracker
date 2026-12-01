import { redirect } from "next/navigation";
import { routing } from "@/i18n/routing";
import { briefStaticParams } from "@/lib/brief/language-gate";

// The options were a page of their own for a day (20 November 2026); they are
// now a step of the brief's overview. A link to the old page lands there.
export const dynamicParams = false;

export function generateStaticParams({ params }: { params: { locale: string } }) {
  return briefStaticParams(params.locale);
}

interface Props {
  params: Promise<{ locale: string; country: string }>;
}

export default async function InterventionsRedirect(props: Props) {
  const { locale, country } = await props.params;
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  redirect(`${prefix}/${country}/brief#brief-options`);
}

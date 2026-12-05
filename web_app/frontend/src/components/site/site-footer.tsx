"use client";

import Image from "next/image";
import Link from "next/link";
import Logo from "@/components/brand/logo";
import { telLink, whatsappLink } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";

const links = [
  { href: "/tokens", label: "اشتري توكنز" },
  { href: "/about", label: "عن صحصح" },
  { href: "/faq", label: "الأسئلة الشائعة" },
  { href: "/privacy", label: "الخصوصية" },
  { href: "/terms", label: "الشروط والأحكام" },
  { href: "/contact", label: "تواصل معانا" },
  { href: "/settings", label: "الإعدادات" },
];

// Numbers and addresses keep their own left-to-right order inside the right-to-left line.
const ltr = "whitespace-nowrap [unicode-bidi:isolate]";
const linkClass = "inline-flex min-h-11 items-center rounded-md underline-offset-4 hover:text-yellow hover:underline";

/** The site footer: fixed page links, plus the contact details and social addresses staff configured. */
export default function SiteFooter() {
  const settings = useSiteSettings();
  const https = (url?: string) => (url?.startsWith("https://") ? url : undefined);
  const social = [
    { label: "فيسبوك", href: https(settings?.facebookUrl) },
    { label: "إنستجرام", href: https(settings?.instagramUrl) },
    { label: "تيك توك", href: https(settings?.tiktokUrl) },
  ].filter((item): item is { label: string; href: string } => !!item.href);
  const whatsapp = settings?.whatsapp ? whatsappLink(settings.whatsapp) : null;
  const tel = settings?.supportPhone ? telLink(settings.supportPhone) : null;
  return (
    <footer className="relative z-10 border-t-[5px] border-cyan bg-navy text-cream">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-center gap-x-6 gap-y-2 px-5 py-4 sm:justify-between sm:px-8">
        {settings?.logoUrl && settings.logoWidth && settings.logoHeight ? (
          <Image src={settings.logoUrl} width={settings.logoWidth} height={settings.logoHeight} alt="صحصح" unoptimized className="h-14 w-auto max-w-40 object-contain" />
        ) : (
          <Logo className="w-14 sm:w-18" />
        )}
        <nav aria-label="صفحات الموقع">
          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-0 text-sm font-extrabold underline">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="font-heading text-2xl text-yellow">ذكريات.. أسئلة.. متعة</p>
        {(tel || whatsapp || settings?.supportEmail || social.length > 0) && (
          <ul className="flex w-full flex-wrap gap-x-6 gap-y-2 border-t border-cream/20 pt-5 text-base font-medium" aria-label="طرق التواصل">
            {tel && settings?.supportPhone && (
              <li>
                <a href={tel} className={linkClass}>
                  <bdi dir="ltr" className={ltr}>
                    {settings.supportPhone}
                  </bdi>
                </a>
              </li>
            )}
            {whatsapp && (
              <li>
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  واتساب
                </a>
              </li>
            )}
            {settings?.supportEmail && (
              <li>
                <a href={`mailto:${settings.supportEmail}`} className={linkClass}>
                  <bdi dir="ltr" className={ltr}>
                    {settings.supportEmail}
                  </bdi>
                </a>
              </li>
            )}
            {social.map((item) => (
              <li key={item.label}>
                <a href={item.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </footer>
  );
}

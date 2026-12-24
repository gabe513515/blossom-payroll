import { SOCIAL_PROFILES } from "@/lib/social";
import type { Metadata } from "next";
import { CALCULATOR_FAQS } from "@/lib/landing-content";
import { SMALL_BUSINESS_FAQS } from "@/lib/small-business-faq";
import { PLANS } from "@/lib/plans";
import { POS_ADDON_MONTHLY, POS_FAQS, POS_PUBLIC_DESCRIPTION, POS_PUBLIC_TITLE } from "@/lib/pos-public";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";

export const OG_IMAGE_PATH = "/og.jpg";
export const OG_IMAGE_URL = `${SITE_URL}${OG_IMAGE_PATH}`;

export const OG_IMAGE = {
  url: OG_IMAGE_URL,
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "Blossom Payroll",
} as const;

export function absoluteUrl(path: string): string {
  if (!path || path === "/") return SITE_URL;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function pageMetadata(input: {
  title: string;
  description: string;
  path: string;
  index?: boolean;
}): Metadata {
  const url = absoluteUrl(input.path);
  const index = input.index !== false;
  // Page titles that already name Blossom Payroll skip the layout's " · Blossom Payroll"
  // suffix, so search results never show the brand twice.
  const title = /blossom payroll/i.test(input.title) ? { absolute: input.title } : input.title;
  return {
    title,
    description: input.description,
    alternates: { canonical: url },
    openGraph: {
      title: input.title,
      description: input.description,
      url,
      siteName: "Blossom Payroll",
      type: "website",
      locale: "en_US",
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      images: [OG_IMAGE_URL],
    },
    robots: { index, follow: index },
  };
}

export function homeMetadata(): Metadata {
  return {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    alternates: { canonical: SITE_URL },
    openGraph: {
      title: SITE_TITLE,
      description: SITE_DESCRIPTION,
      url: SITE_URL,
      siteName: "Blossom Payroll",
      type: "website",
      locale: "en_US",
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: SITE_TITLE,
      description: SITE_DESCRIPTION,
      images: [OG_IMAGE_URL],
    },
    robots: { index: true, follow: true },
  };
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Blossom Payroll",
    url: SITE_URL,
    logo: `${SITE_URL}/blossom-logo.jpg`,
    email: "gabeespinoza66@gmail.com",
    telephone: "432-994-5563",
    sameAs: SOCIAL_PROFILES.map((profile) => profile.href),
    founder: {
      "@type": "Person",
      name: "Gabriel Eduardo Rafael Espinoza",
    },
  };
}

export function payrollSoftwareJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Blossom Payroll",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    offers: PLANS.map((plan) => ({
      "@type": "Offer",
      name: `${plan.name} payroll plan`,
      price: plan.monthlyPrice.toFixed(2),
      priceCurrency: "USD",
      url: `${SITE_URL}/signup?plan=${plan.tier}`,
    })),
  };
}

export function landingFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: SMALL_BUSINESS_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function landingJsonLd() {
  return [organizationJsonLd(), payrollSoftwareJsonLd(), landingFaqJsonLd()];
}

export function posSoftwareJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Blossom POS",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: absoluteUrl("/pos"),
    description: POS_PUBLIC_DESCRIPTION,
    offers: {
      "@type": "Offer",
      name: POS_PUBLIC_TITLE,
      price: POS_ADDON_MONTHLY.toFixed(2),
      priceCurrency: "USD",
      url: absoluteUrl("/pos"),
    },
  };
}

export function posFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: POS_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function posJsonLd() {
  return [posSoftwareJsonLd(), posFaqJsonLd()];
}

export function calculatorFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: CALCULATOR_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function calculatorJsonLd() {
  return [
    { ...payrollSoftwareJsonLd(), url: absoluteUrl("/calculator") },
    calculatorFaqJsonLd(),
  ];
}

export function isJsonLdObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function assertValidJsonLd(value: unknown): void {
  const nodes = Array.isArray(value) ? value : [value];
  if (nodes.length === 0) throw new Error("JSON-LD must include at least one node.");
  for (const node of nodes) {
    if (!isJsonLdObject(node)) throw new Error("JSON-LD node must be an object.");
    if (node["@context"] !== "https://schema.org") throw new Error("JSON-LD @context must be https://schema.org.");
    if (typeof node["@type"] !== "string" || !node["@type"]) throw new Error("JSON-LD @type is required.");
    JSON.parse(JSON.stringify(node));
  }
}

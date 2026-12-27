import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { PosDesk } from "@/components/PosDesk";
import { PosPublicPage } from "@/components/PosPublicPage";
import { posPageKind, signedInForAppPage } from "@/lib/public-session";
import { POS_PUBLIC_DESCRIPTION, POS_PUBLIC_TITLE } from "@/lib/pos-public";
import { pageMetadata, posJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: POS_PUBLIC_TITLE,
  description: POS_PUBLIC_DESCRIPTION,
  path: "/pos",
});

export default async function PosPage() {
  if (posPageKind(await signedInForAppPage()) === "desk") return <PosDesk />;
  return (
    <>
      <JsonLd data={posJsonLd()} />
      <PosPublicPage />
    </>
  );
}

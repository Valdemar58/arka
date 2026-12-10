import brand from "@/brand.json";
import { desktopContract } from "@/desktop-contract";
// Public identification only; no credentials, module configuration or user data.
export const dynamic = "force-dynamic";
export const GET = () => {
  const canonicalOrigin = process.env.PUBLIC_URL?.replace(/\/$/, "");
  const renamed = canonicalOrigin === "https://arkacinema.duckdns.org";
  return Response.json({
    service: brand.service, product: { name: brand.displayName, slug: brand.slug },
    desktopProtocol: 2, name: renamed ? brand.displayName : "Пивосинема", desktop: desktopContract,
    ...(renamed && { canonicalOrigin }),
  }, { headers: { "Cache-Control": "no-store" } });
};

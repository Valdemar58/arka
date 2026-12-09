import brand from "@/brand.json";
import { desktopContract } from "@/desktop-contract";
// Public identification only; no credentials, module configuration or user data.
export const GET = () => Response.json({ service: brand.service, product: { name: brand.displayName, slug: brand.slug }, desktopProtocol: 2, name: "Пивосинема", desktop: desktopContract }, { headers: { "Cache-Control": "no-store" } });

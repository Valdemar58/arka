import { brand } from "./brand.mjs";
export const product = Object.freeze({ ...brand, name: brand.displayName, server: { name: "Пивосинема", origin: "https://pivocinema.duckdns.org" }, protocol: 2 });

import { brand } from "./brand.mjs";

document.title = [brand.displayName, document.title].filter(Boolean).join(" · ");
for (const node of document.querySelectorAll("[data-brand-name]")) {
  if (node instanceof HTMLImageElement) node.alt = brand.displayName;
  else node.textContent = brand.displayName;
}

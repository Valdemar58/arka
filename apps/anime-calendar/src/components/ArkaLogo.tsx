import Image from "next/image";
import brand from "@/brand.json";

export function ArkaLogo({ className }: { className?: string }) {
  return (
    <Image
      src="/arka.svg"
      width={383}
      height={128}
      alt={brand.displayName}
      className={className}
      unoptimized
      loading="eager"
      draggable={false}
    />
  );
}

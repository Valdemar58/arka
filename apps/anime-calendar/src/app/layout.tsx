import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Providers } from "@/components/Providers";
import brand from "@/brand.json";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: brand.displayName, template: `%s · ${brand.displayName}` },
  description: "Аниме, манга и ранобэ. Планируйте просмотр, сохраняйте прогресс и смотрите вместе с друзьями.",
};

export const viewport: Viewport = { themeColor: "#111827", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={inter.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: process.env.PRODUCT_NAME || "ComplyHub", template: `%s | ${process.env.PRODUCT_NAME || "ComplyHub"}` },
  description: "Payroll, attendance and labour-law compliance for manpower vendors",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/brand/favicon-64.png", type: "image/png" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#0b1020", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

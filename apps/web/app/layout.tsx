import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Sharing Surplus — A meal is more than food",
  description:
    "A thoughtful platform connecting surplus food with verified communities.",
  icons: { icon: "/logo.svg" },
  manifest: "/manifest.webmanifest",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "JiraniPoints: digital loyalty for small businesses",
    template: "%s · JiraniPoints",
  },
  description:
    "JiraniPoints helps barbershops, salons, cafés and neighbourhood shops reward repeat customers with simple QR-code loyalty. Make every visit count.",
  applicationName: "JiraniPoints",
  openGraph: {
    title: "JiraniPoints: make every visit count",
    description:
      "Digital loyalty for small businesses in Kenya. Customers scan, earn and redeem; you see who keeps coming back.",
    siteName: "JiraniPoints",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#123C32",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Browser extensions (e.g. focus-visible polyfills) add attributes to <html>
    // before React hydrates; this silences only <html>'s own attribute diffs.
    // data-scroll-behavior lets Next turn off smooth scrolling during route changes.
    <html
      lang="en-KE"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

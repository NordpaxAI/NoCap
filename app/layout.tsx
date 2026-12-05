import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Inter, Manrope, Newsreader, Outfit } from "next/font/google";
import "./public.css";
import "./members.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", weight: ["300", "400", "500", "600", "700"] });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", weight: ["400", "500", "600", "700"] });
const instrument = Instrument_Serif({ subsets: ["latin"], variable: "--font-instrument", weight: "400", style: ["normal", "italic"] });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", weight: ["400", "500"] });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", weight: ["400", "500"] });

const siteTitle = "nocap — NextGen International Deal Lawyers";
const siteDescription = "A private international circle for the next generation of deal lawyers.";
const ogImage = {
  url: "/brand/og.png?v=2",
  width: 1200,
  height: 630,
  alt: siteTitle,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://nocap-law.com"),
  title: { default: siteTitle, template: "%s — nocap" },
  description: siteDescription,
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", type: "image/x-icon", sizes: "32x32" },
      { url: "/icon.png?v=2", type: "image/png", sizes: "512x512" },
    ],
    apple: { url: "/apple-icon.png?v=2", type: "image/png", sizes: "180x180" },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "nocap",
    title: siteTitle,
    description: siteDescription,
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: [ogImage],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${outfit.variable} ${manrope.variable} ${instrument.variable} ${inter.variable} ${newsreader.variable}`}>
        {children}
      </body>
    </html>
  );
}

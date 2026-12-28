import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

const title = "Second Nature · Plants · Spaces · People";
const description = "A box of handmade things in the mail each month, and a long dinner in San Diego.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "Second Nature",
    type: "website",
    images: [{ url: "/landing/share.jpg", width: 1200, height: 630, alt: "A white lily beside the words A more natural tomorrow" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#dfded1" };

export default function WelcomeLayout({ children }: { children: ReactNode }) {
  return children;
}

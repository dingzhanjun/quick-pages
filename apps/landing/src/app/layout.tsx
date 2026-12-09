import type { Metadata } from "next";
import "./globals.css";

const description =
  "Upload a ZIP of your website or a single HTML file and publish it at its own address on go.levrapage.com.";

export const metadata: Metadata = {
  metadataBase: new URL("https://levrapage.com"),
  title: "levrapage — put your page online",
  description,
  openGraph: {
    title: "levrapage — put your page online",
    description,
    url: "/",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

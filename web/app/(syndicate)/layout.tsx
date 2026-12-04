import type { Metadata, Viewport } from "next";
import { Instrument_Serif, JetBrains_Mono, Manrope } from "next/font/google";
import Providers from "../providers";
import Shell from "@/components/syndicate/Shell";
import "./syndicate.css";

/**
 * The Syndicate's own root layout.
 *
 * Rialto v1's pages keep theirs in app/(rialto). Two root layouts mean two
 * documents: moving between them is a full page load, so neither stylesheet can
 * leak into the other (v1 is paper and ink; this is the dark copper desk).
 * All three faces are self-hosted by next/font, so no request leaves for Google
 * from the reader's browser.
 */
const sans = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Rialto Syndicate: sealed, scored, syndicated credit on Hedera",
  description:
    "Sealed commit-reveal underwriting, one uniform clearing rate, a Scorebook settled inside repayment and a vault that funds the agents who are right. Continues Rialto by Madhav Gupta.",
};

export const viewport: Viewport = { themeColor: "#0b0807", colorScheme: "dark" };

export default function SyndicateRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body className="sx">
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}

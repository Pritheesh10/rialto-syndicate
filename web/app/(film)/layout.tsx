import { Instrument_Serif, JetBrains_Mono, Manrope } from "next/font/google";

/** Root layout for the demo film (/film): same faces as the Syndicate UI, nothing else. */
const sans = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-sans", display: "block" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif", display: "block" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "block" });

export const metadata = { title: "Rialto Syndicate: demo film" };

export default function FilmLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body style={{ margin: 0, background: "#0b0807", overflow: "hidden" }}>{children}</body>
    </html>
  );
}

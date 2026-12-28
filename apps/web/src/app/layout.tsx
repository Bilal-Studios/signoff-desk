import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { DeskProvider } from "../components/DeskProvider.tsx";
import { Nav } from "../components/Nav.tsx";
import { loadSiteData } from "../lib/load.ts";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-plex",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-mono",
});

const basePath = process.env.BASE_PATH ?? "/signoff-desk";

export const metadata: Metadata = {
  title: { default: "Signoff Desk", template: "%s · Signoff Desk" },
  description:
    "A scheduled MCP agent checks upcoming capital calls and drafts internal messages. Role-scoped data access, deterministic math, full audit log, and mandatory human sign-off.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='2' fill='%23111820'/%3E%3Cpath fill='%23fff' d='M3 4h10v2H3zm0 3h10v2H3z'/%3E%3Cpath fill='%234a8be0' d='M3 10h6v2H3z'/%3E%3C/svg%3E",
  },
  alternates: {
    types: {
      "text/markdown": `${basePath}/llms.txt`,
    },
  },
};

export const viewport: Viewport = { themeColor: "#111820" };

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Signoff Desk",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web, Node.js, Docker",
  description:
    "Role-scoped MCP connector and human sign-off desk for scheduled capital-call checks at fictional Northquay Private Markets. Synthetic data only; nothing is sent.",
  url: "https://proof.bilalstudio.com/signoff-desk/",
  codeRepository: "https://github.com/Bilal-Studios/signoff-desk",
  license: "https://opensource.org/licenses/MIT",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const siteData = loadSiteData();
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <head>
        <link
          rel="alternate"
          type="text/markdown"
          href={`${basePath}/llms.txt`}
          title="LLMs summary"
        />
        <link
          rel="alternate"
          type="text/markdown"
          href={`${basePath}/llms-full.txt`}
          title="LLMs full reference"
        />
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static JSON-LD structured data
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <DeskProvider siteData={siteData}>
          <Nav />
          <main id="main">{children}</main>
        </DeskProvider>
        <footer className="site-footer">
          <div className="footer-inner">
            <span>
              Northquay Private Markets is fictional. All funds, investors, IBANs (invalid mod-97),
              and drafts are synthetic. Outbox is simulated — nothing is sent.
            </span>
            <nav className="footer-links" aria-label="Machine-readable agent documentation">
              <a
                href="https://github.com/Bilal-Studios/signoff-desk"
                target="_blank"
                rel="noreferrer"
              >
                GitHub repository
              </a>
              <a href={`${basePath}/llms.txt`}>llms.txt</a>
              <a href={`${basePath}/docs/index.md`}>docs</a>
              <a href={`${basePath}/sitemap.md`}>sitemap.md</a>
              <a href={`${basePath}/AGENTS.md`}>AGENTS.md</a>
              <a href={`${basePath}/.well-known/agent-card.json`}>agent-card.json</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

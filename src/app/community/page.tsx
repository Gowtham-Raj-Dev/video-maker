import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { ThemeToggle } from "@/components/ThemeToggle";
import CommunityBoard from "@/components/CommunityBoard";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Community Messages — Feedback, Character & Feature Ideas",
  description:
    "Share feedback, character ideas, voice requests, or bug reports for CodeLove Video Maker. Replies from Gowtham appear right here.",
  alternates: { canonical: "/community/" },
};

export default function CommunityPage() {
  return (
    <>
      <header className="nav">
        <div className="wrap nav-row">
          <Link href="/" className="brand">
            <Logo size={28} />
            {SITE.name}
          </Link>
          <nav className="nav-links" aria-label="Sections">
            <Link href="/#cast">Cast</Link>
            <Link href="/#languages">Languages</Link>
            <Link href="/#how">How it works</Link>
            <Link href="/community/">Community</Link>
          </nav>
          <div className="nav-actions">
            <ThemeToggle />
            <Link href="/editor/" className="btn btn-primary">Open editor</Link>
          </div>
        </div>
      </header>

      <main style={{ paddingTop: 24, paddingBottom: 48 }}>
        <CommunityBoard
          site="videomaker.codelove.in"
          siteName="Video Maker"
          subtitle="Request new cartoon characters, Tamil / Telugu / Hindi / English voices, backgrounds, or report export issues. Replies from Gowtham appear right here."
          topics={["Characters", "Voices & Languages", "Lip Sync", "Captions", "Backgrounds", "MP4 Export"]}
          placeholder="Which character, scene, voice or feature would help your videos?"
          theme="auto"
          accent="#ff5b24"
          accentInk="#ffffff"
        />
      </main>
      <SiteFooter />
    </>
  );
}

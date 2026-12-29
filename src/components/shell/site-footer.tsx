"use client";

import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { ProjectSupport } from "@/components/project-support";
import { projectInfo } from "@/lib/project-info";
import "./shell.css";

export function SiteFooter({ supportAvailable = false }: { supportAvailable?: boolean }) {
  const { lang, t } = usePreferences();
  return (
    <footer className="shell-footer">
      <div className="shell-footer-project">
        <span className="shell-footer-name">JEREBU / MY</span>
        <span>
          {lang === "en" ? "Malaysia air-quality explorer" : "Peneroka kualiti udara Malaysia"}
        </span>
        {projectInfo.copyrightOwner.trim() && (
          <small>
            © {projectInfo.copyrightYear}{" "}
            <a href={projectInfo.copyrightOwnerUrl} target="_blank" rel="noreferrer">
              {projectInfo.copyrightOwner}
            </a>
            . JEREBU / MY.
          </small>
        )}
      </div>
      <nav
        className="shell-footer-links"
        aria-label={lang === "en" ? "Project information" : "Maklumat projek"}
      >
        <Link prefetch={false} href="/about">
          {lang === "en" ? "About" : "Tentang"}
        </Link>
        <Link prefetch={false} href="/about#credits">
          {lang === "en" ? "Data & Credits" : "Data & Kredit"}
        </Link>
        <Link prefetch={false} href="/privacy">
          {t("privacy")}
        </Link>
        <ProjectSupport available={supportAvailable} />
      </nav>
      <p className="shell-footer-credit">
        {lang === "en" ? "Boundary data © " : "Data sempadan © "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          {lang === "bm" ? "penyumbang OpenStreetMap" : "OpenStreetMap contributors"}
        </a>
        {" · "}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
          ODbL 1.0
        </a>
        {" · geoBoundaries"}
      </p>
    </footer>
  );
}

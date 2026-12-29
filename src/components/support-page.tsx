"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Download } from "lucide-react";
import { projectInfo, projectSupportHref } from "@/lib/project-info";
import { usePreferences } from "./preferences";
import "./info-page.css";
import "./support.css";

export function SupportPage({ available }: { available: boolean }) {
  const { lang, t } = usePreferences();
  const bm = lang === "bm";
  const paypal = available ? projectSupportHref() : null;
  return (
    <main id="main" className="info-page">
      <p className="info-links">
        <Link href="/">
          <ArrowLeft size={18} aria-hidden="true" />
          {bm ? "Kembali ke Utama" : "Back to Home"}
        </Link>
      </p>
      <h1>{t("supportProject")}</h1>
      <p>
        {bm
          ? "JEREBU / MY percuma untuk digunakan. Sumbangan sukarela membantu pembangunan dan kos operasi. Semua ciri teras kekal tersedia kepada semua pengguna."
          : "JEREBU / MY is free to use. Optional contributions help with development and running costs. All core features remain available to everyone."}
      </p>
      {!paypal ? (
        <p role="status">
          {bm ? "Sokongan tidak tersedia buat masa ini." : "Support is not available right now."}
        </p>
      ) : (
        <>
          <div className="support-methods">
            <section className="support-method" aria-labelledby="paypal-title">
              <p>PayPal</p>
              <h2 id="paypal-title">CydBear</h2>
              <p>PayPal.Me / CydBear</p>
              <div className="support-qr-frame">
                <svg
                  role="img"
                  aria-label={
                    bm
                      ? "Kod QR PayPal yang diberikan oleh pemilik projek"
                      : "PayPal QR code supplied by the project owner"
                  }
                  viewBox="60 60 480 480"
                >
                  <image
                    href={projectInfo.paypalQrImage}
                    width="600"
                    height="600"
                    aria-hidden="true"
                  />
                </svg>
              </div>
              <div className="support-method-actions">
                <a
                  className="support-button"
                  href={paypal}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                >
                  {bm ? "Buka PayPal" : "Open PayPal"}
                  <ArrowUpRight size={18} aria-hidden="true" />
                  <span className="sr-only">{t("newTab")}</span>
                </a>
                <a href={projectInfo.paypalQrImage} download="jerebu-my-paypal-qr.png">
                  <Download size={18} aria-hidden="true" />
                  {bm ? "Simpan QR" : "Save QR image"}
                </a>
              </div>
            </section>
            <section className="support-method" aria-labelledby="maybank-title">
              <p>Maybank QR</p>
              <h2 id="maybank-title">{bm ? "Pindahan bank" : "Bank transfer"}</h2>
              <p>{projectInfo.maybankRecipient}</p>
              <div className="support-qr-frame">
                <svg
                  role="img"
                  aria-label={
                    bm
                      ? "Kod QR Maybank untuk Muhammad Faez Bin Sukri"
                      : "Maybank QR code for Muhammad Faez Bin Sukri"
                  }
                  viewBox="370 315 580 580"
                >
                  <image
                    href={projectInfo.maybankQrImage}
                    width="1320"
                    height="1831"
                    aria-hidden="true"
                  />
                </svg>
              </div>
              <div className="support-method-actions">
                <a
                  className="support-button"
                  href={projectInfo.maybankQrImage}
                  download="jerebu-my-maybank-qr.png"
                >
                  <Download size={18} aria-hidden="true" />
                  {bm ? "Simpan QR Maybank" : "Save Maybank QR"}
                </a>
                <a href={projectInfo.maybankQrImage} target="_blank" rel="noopener noreferrer">
                  {bm ? "Lihat imej asal" : "View original image"}
                  <ArrowUpRight size={18} aria-hidden="true" />
                  <span className="sr-only">{t("newTab")}</span>
                </a>
              </div>
            </section>
          </div>
          <p>
            {bm
              ? "Sahkan penerima dan jumlah dalam aplikasi pembayaran anda sebelum menghantar. Pembayaran dikendalikan oleh PayPal atau bank anda; JEREBU / MY tidak memproses butiran pembayaran atau mengesahkan pindahan."
              : "Check the recipient and amount in your payment app before sending. PayPal or your bank handles the payment; JEREBU / MY does not process payment details or confirm transfers."}
          </p>
          <p className="info-links">
            <Link href="/privacy">{bm ? "Maklumat privasi" : "Privacy information"}</Link>
          </p>
        </>
      )}
    </main>
  );
}

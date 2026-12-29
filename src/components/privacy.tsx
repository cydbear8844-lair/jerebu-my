"use client";

import Link from "next/link";
import { usePreferences } from "./preferences";
import "./info-page.css";

export function Privacy() {
  const { lang, t } = usePreferences();
  const say = (en: string, bm: string) => (lang === "bm" ? bm : en);
  return (
    <main id="main" className="info-page">
      <h1>{t("privacy")}</h1>
      <p>
        {say(
          "How JEREBU / MY uses your location, and what your browser remembers.",
          "Cara JEREBU / MY menggunakan lokasi anda, dan perkara yang diingati oleh pelayar anda.",
        )}
      </p>

      <section>
        <h2>{say("Your rough location", "Lokasi kasar anda")}</h2>
        <p>
          {say(
            "The site estimates which state or federal territory you are in from rough location information supplied by its host, Cloudflare. It uses the estimate to choose the first place shown, and does not store it.",
            "Laman ini menganggarkan negeri atau Wilayah Persekutuan tempat anda berada daripada maklumat lokasi kasar yang dibekalkan oleh hosnya, Cloudflare. Anggaran itu digunakan untuk memilih tempat pertama yang ditunjukkan, dan tidak disimpan.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("Your exact location", "Lokasi tepat anda")}</h2>
        <p>
          {say(
            `Your browser is asked for your exact location only when you press "${t("useExactLocation")}" or "${t("nearMe")}", or on a later visit to Home if you pressed it there before and your browser still allows it. Choosing another place in Places stops Home from asking.`,
            `Pelayar anda diminta memberikan lokasi tepat hanya apabila anda menekan "${t("useExactLocation")}" atau "${t("nearMe")}", atau pada lawatan kemudian ke Utama jika anda pernah menekannya di situ dan pelayar anda masih membenarkannya. Memilih tempat lain di halaman Tempat menghentikan permintaan oleh Utama.`,
          )}
        </p>
        <p>
          {say(
            "Your exact coordinates stay in your browser. They are used there to find the nearest station with a current reading, and are gone when you close or reload the page. The site does not send your position to its server or its data providers, or put it in browser storage or web addresses.",
            "Koordinat tepat anda kekal dalam pelayar anda. Koordinat itu digunakan di situ untuk mencari stesen terdekat yang ada bacaan semasa, dan hilang apabila anda menutup atau memuat semula halaman. Laman ini tidak menghantar kedudukan anda ke pelayannya atau kepada pembekal datanya, dan tidak memasukkannya ke dalam storan pelayar atau alamat web.",
          )}
        </p>
        <p>
          {say(
            `The browser remembers only the last region or station: the one you chose in Places, or the region of the station found with your exact location. "${t("nearMe")}" on the map is not remembered.`,
            `Pelayar hanya mengingati wilayah atau stesen yang terakhir: yang anda pilih di halaman Tempat, atau wilayah bagi stesen yang ditemui dengan lokasi tepat anda. "${t("nearMe")}" pada peta tidak diingati.`,
          )}
        </p>
        <p>
          {say(
            "The address of a page can name a region or station, but never your position.",
            "Alamat halaman boleh menyebut wilayah atau stesen, tetapi tidak sekali-kali kedudukan anda.",
          )}
        </p>
        <p>
          {say(
            "You can refuse or take back permission in your browser's settings and still use every page.",
            "Anda boleh menolak atau menarik balik kebenaran dalam tetapan pelayar dan masih menggunakan semua halaman.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("What your browser remembers", "Perkara yang diingati oleh pelayar anda")}</h2>
        <p>
          {say(
            "These are kept in your browser's local storage, not on the site's server:",
            "Perkara ini disimpan dalam storan setempat pelayar anda, bukan pada pelayan laman ini:",
          )}
        </p>
        <ul>
          <li>{say("Language", "Bahasa")}</li>
          <li>{t("theme")}</li>
          <li>{say("Saved places", "Tempat yang disimpan")}</li>
          <li>
            {say(
              "The last region or station, and whether it came from your exact location",
              "Wilayah atau stesen terakhir, dan sama ada ia ditemui melalui lokasi tepat anda",
            )}
          </li>
          <li>{say("Wind settings for the map", "Tetapan angin untuk peta")}</li>
          <li>{say("Whether movement is paused", "Sama ada gerakan dijeda")}</li>
        </ul>
        <p>
          {say(
            `The map's position and zoom can be kept until you close the tab, but not after "${t("nearMe")}" has moved the map to you.`,
            `Kedudukan dan zum peta boleh disimpan sehingga anda menutup tab, tetapi tidak selepas "${t("nearMe")}" menggerakkan peta ke tempat anda.`,
          )}{" "}
          {say(
            "Until then your browser also remembers that you have seen the map open.",
            "Sehingga itu pelayar anda juga mengingati bahawa anda sudah melihat pembukaan peta.",
          )}
        </p>
        <p>
          {say(
            "No account is needed. You can remove all of this in your browser's settings for site data. The site installs no tracking cookies or analytics software.",
            "Tiada akaun diperlukan. Anda boleh membuang semua ini melalui tetapan data tapak dalam pelayar. Laman ini tidak memasang kuki penjejakan atau perisian analitik.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("What is sent over the internet", "Perkara yang dihantar melalui internet")}</h2>
        <p>
          {say(
            "The map boundaries, fonts and map files come from this site. Its server asks the data providers for the air-quality readings and the wind. Those requests use station numbers, an area around Malaysia or a weather grid, not your position.",
            "Sempadan peta, fon dan fail peta datang daripada laman ini. Pelayannya meminta bacaan kualiti udara dan maklumat angin daripada pembekal data. Permintaan itu menggunakan nombor stesen, kawasan sekitar Malaysia atau grid cuaca, bukan kedudukan anda.",
          )}
        </p>
        <p>
          {say(
            "The host and the data providers may process technical details of requests, such as IP addresses, under their own policies. How long logs are kept depends on the host's settings.",
            "Hos dan pembekal data boleh memproses butiran teknikal permintaan, seperti alamat IP, mengikut polisi masing-masing. Tempoh log disimpan bergantung pada tetapan hos.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("External links and support", "Pautan luar dan sokongan")}</h2>
        <p>
          {say(
            "Other sites apply their own privacy policies when you follow a link. When available, the support page offers a PayPal link and a Maybank QR code supplied by the project owner. PayPal or your bank handles the payment. This site has no payment form, receives no card details and does not confirm transfers.",
            "Laman lain menggunakan polisi privasi masing-masing apabila anda mengikut pautan. Apabila tersedia, halaman sokongan menawarkan pautan PayPal dan kod QR Maybank yang diberikan oleh pemilik projek. PayPal atau bank anda mengendalikan pembayaran. Laman ini tiada borang pembayaran, tidak menerima butiran kad dan tidak mengesahkan pindahan.",
          )}
        </p>
        <p className="info-links">
          <Link href="/about#credits">{say("Data & Credits", "Data & Kredit")}</Link>
        </p>
      </section>
    </main>
  );
}

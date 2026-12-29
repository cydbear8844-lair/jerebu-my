"use client";

import Link from "next/link";
import { ADVICE_SOURCE, MORE_ADVICE } from "@/lib/advice";
import { indexDefinition } from "@/lib/domain";
import { levelWord } from "@/lib/levels";
import { projectInfo, projectSupportHref } from "@/lib/project-info";
import { OutLink } from "./out-link";
import { usePreferences } from "./preferences";
import { ProjectSupport } from "./project-support";
import { PlaceLevel } from "./screens/place-facts";
import "./info-page.css";

const LICENCES = [
  ["mapcn · MIT", "mapcn-MIT.txt"],
  ["MapLibre GL JS · BSD-3-Clause", "maplibre-BSD.txt"],
  ["Barlow · SIL OFL 1.1", "barlow-OFL.txt"],
  ["IBM Plex Sans · SIL OFL 1.1", "ibm-plex-sans-OFL.txt"],
  ["Lucide icons · ISC / MIT notices", "lucide-LICENSE.txt"],
];

export function About({ supportAvailable = false }: { supportAvailable?: boolean }) {
  const { lang, t } = usePreferences();
  const say = (en: string, bm: string) => (lang === "bm" ? bm : en);
  return (
    <main id="main" className="info-page">
      <h1>{t("howThisWorks")}</h1>
      <p>
        {say(
          "JEREBU / MY shows air-quality readings for Malaysia's 13 states and three federal territories. They are not official Malaysian IPU readings.",
          "JEREBU / MY menunjukkan bacaan kualiti udara untuk 13 negeri dan tiga Wilayah Persekutuan di Malaysia. Bacaan ini bukan bacaan rasmi IPU Malaysia.",
        )}
      </p>
      <p>
        {say(
          `Pages marked "${t("demoLabel")}" show made-up numbers, not measurements.`,
          `Halaman bertanda "${t("demoLabel")}" menunjukkan nombor rekaan, bukan ukuran.`,
        )}
      </p>

      <section>
        <h2>{say("The place Home shows first", "Tempat yang ditunjukkan dahulu di Utama")}</h2>
        <p>
          {say(
            "Home chooses the first place in this order:",
            "Utama memilih tempat pertama mengikut susunan ini:",
          )}
        </p>
        <ol>
          <li>
            {say(
              "The place you chose in Places, or the region of the station found with your exact location, whichever came last.",
              "Tempat yang anda pilih di halaman Tempat, atau wilayah bagi stesen yang ditemui dengan lokasi tepat anda, yang mana lebih baharu.",
            )}
          </li>
          <li>
            {say(
              "The state or federal territory you are probably in. This is a guess from the rough location that Cloudflare, the site's host, gives for your connection, and it can be wrong.",
              "Negeri atau Wilayah Persekutuan yang mungkin tempat anda berada. Ini tekaan daripada lokasi kasar sambungan anda yang diberikan oleh Cloudflare, hos laman ini, dan boleh tersilap.",
            )}
          </li>
          <li>
            {say(
              "A summary of Malaysia, with its highest current reading.",
              "Ringkasan Malaysia, dengan bacaan semasa yang tertinggi.",
            )}
          </li>
        </ol>
        <p>
          {say(
            "If your exact location was used last and your browser still allows it, Home looks for the nearest station again when you come back. Looking at another place on Home does not change the place it shows first.",
            "Jika lokasi tepat anda yang terakhir digunakan dan pelayar anda masih membenarkannya, Utama mencari stesen terdekat sekali lagi apabila anda kembali. Melihat tempat lain di Utama tidak mengubah tempat yang ditunjukkan dahulu.",
          )}
        </p>
        <p className="info-links">
          <Link href="/privacy">
            {say("Read the privacy information", "Baca maklumat privasi")}
          </Link>
        </p>
      </section>

      <section>
        <h2>{say("The landscape, light and dark", "Landskap, cerah dan gelap")}</h2>
        <p>
          {say(
            "The landscape shows the air-quality level. It is not a picture of visibility where you are. It is a drawing, not a view of the sky outside.",
            "Landskap menunjukkan tahap kualiti udara. Ia bukan gambaran jarak penglihatan di tempat anda. Ia sebuah lukisan, bukan pemandangan langit di luar.",
          )}
        </p>
        <p>
          {say(
            `Light and dark follow the theme you choose, not the time of day. "${t("themeAuto")}" uses your device's setting.`,
            `Cerah dan gelap mengikut tema yang anda pilih, bukan waktu siang atau malam. "${t("themeAuto")}" menggunakan tetapan peranti anda.`,
          )}
        </p>
      </section>

      <section>
        <h2>{say("How readings are worked out", "Cara bacaan dikira")}</h2>
        <p>{t("legendNote")}</p>
        <p>
          {t("currentMeans")}{" "}
          {say(
            "Only the latest reading of each station is used. Missing, invalid and old readings are left out, and so are readings dated in the future. Zero is a valid reading.",
            "Hanya bacaan terkini setiap stesen digunakan. Bacaan yang tiada, tidak sah atau lama tidak dikira, begitu juga bacaan bertarikh masa depan. Sifar ialah bacaan yang sah.",
          )}
        </p>
        <p>
          {say(
            "A region without a current reading is never shown as Good. Readings from different sources or on different scales are never combined. If stations tie for the highest reading, the one whose ID comes first in alphabetical order is named.",
            "Wilayah tanpa bacaan semasa tidak sekali-kali ditunjukkan sebagai Baik. Bacaan daripada sumber atau skala yang berbeza tidak digabungkan. Jika beberapa stesen berkongsi bacaan tertinggi, stesen yang IDnya terawal mengikut abjad dinamakan.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("Air-quality levels", "Tahap kualiti udara")}</h2>
        <h3 id="live-levels">
          {say(
            "Live readings: WAQI AQI (US-EPA-based)",
            "Bacaan langsung: AQI WAQI (berasaskan US EPA)",
          )}
        </h3>
        <p>
          {say(
            "Live readings use the AQI of the World Air Quality Index project (WAQI), which is based on the US EPA scale. It is not the Malaysian IPU. The same number can mean a different level on each scale.",
            "Bacaan langsung menggunakan AQI daripada World Air Quality Index project (WAQI), yang berasaskan skala US EPA. Ia bukan IPU Malaysia. Nombor yang sama boleh membawa tahap yang berbeza pada setiap skala.",
          )}
        </p>
        <Levels scale="WAQI_AQI" labelledBy="live-levels" />
        <h3 id="simulated-levels">
          {say("Simulated readings: Malaysian IPU", "Bacaan simulasi: IPU Malaysia")}
        </h3>
        <p>
          {say(
            "Simulated readings use the IPU ranges of Malaysia's Department of Environment. They are not official readings.",
            "Bacaan simulasi menggunakan julat IPU Jabatan Alam Sekitar Malaysia. Ia bukan bacaan rasmi.",
          )}
        </p>
        <Levels scale="MY_IPU" labelledBy="simulated-levels" />
        <p className="info-links">
          <OutLink href="https://eqms.doe.gov.my/APIMS/main">
            {say("Department of Environment / APIMS", "Jabatan Alam Sekitar / APIMS")}
          </OutLink>
        </p>
      </section>

      <section>
        <h2>{say("Health advice", "Nasihat kesihatan")}</h2>
        <p>
          {say(
            `Health advice is shown only for live readings. The English text is from US EPA AirNow: its Air Quality Guide for Particle Pollution and, for most people at "${levelWord("sensitive", "WAQI_AQI", lang)}", its AQI Basics page. The Malay text is this site's translation. It is general guidance, not medical advice.`,
            `Nasihat kesihatan ditunjukkan untuk bacaan langsung sahaja. Teks Inggeris datang daripada US EPA AirNow: panduan Air Quality Guide for Particle Pollution dan, bagi kebanyakan orang pada tahap "${levelWord("sensitive", "WAQI_AQI", lang)}", halaman AQI Basics. Teks bahasa Melayu ialah terjemahan laman ini. Nasihat ini panduan umum, bukan nasihat perubatan.`,
          )}
        </p>
        <ul className="info-links">
          <li>
            <OutLink href={ADVICE_SOURCE.url}>{ADVICE_SOURCE.name}</OutLink>
          </li>
          <li>
            <OutLink href={MORE_ADVICE.url}>
              {MORE_ADVICE.name} ({MORE_ADVICE.host[lang]})
            </OutLink>
          </li>
        </ul>
      </section>

      <section>
        <h2>{t("wind")}</h2>
        <p>
          {say(
            "The wind is either a model estimate or simulated, and the page says which. The estimate is from ECMWF, received through Open-Meteo and worked out from points about 220 km apart. It is not measured at a station.",
            "Angin yang ditunjukkan ialah anggaran model atau simulasi, dan halaman menyatakan yang mana satu. Anggaran itu daripada ECMWF, diterima melalui Open-Meteo dan dikira daripada titik yang berjarak kira-kira 220 km. Ia tidak diukur di stesen.",
          )}
        </p>
      </section>

      <section id="history">
        <h2>{say("History, times and gaps", "Sejarah, masa dan jurang")}</h2>
        <p>
          {say(
            "History and the map's timeline are there only for simulated readings. For live readings, this site shows the latest ones and keeps no history.",
            "Sejarah dan garis masa pada peta hanya ada untuk bacaan simulasi. Bagi bacaan langsung, laman ini menunjukkan bacaan terkini dan tidak menyimpan sejarah.",
          )}
        </p>
        <p>
          {say(
            "All times are Malaysian time (MYT, UTC+8). A chart stays on the station you chose when you change its period. Gaps are missing readings; they are not filled in or smoothed over.",
            "Semua masa ialah waktu Malaysia (MYT, UTC+8). Carta kekal pada stesen pilihan anda apabila tempohnya diubah. Jurang ialah bacaan yang tiada; ia tidak diisi atau dilicinkan.",
          )}
        </p>
        <p>
          {say(
            "The timeline shows what was known at the time you choose. If fewer stations were reporting then, a region's highest reading can be lower without the air being better.",
            "Garis masa menunjukkan perkara yang diketahui pada masa yang anda pilih. Jika kurang stesen melaporkan ketika itu, bacaan tertinggi wilayah boleh menjadi lebih rendah walaupun udara tidak bertambah baik.",
          )}
        </p>
        <p>
          {say(
            "Simulated readings come once an hour, count as received five minutes later, and use a fixed date instead of today's.",
            "Bacaan simulasi ada sekali setiap jam, dikira diterima lima minit kemudian, dan menggunakan tarikh tetap, bukan tarikh hari ini.",
          )}
        </p>
      </section>

      <section>
        <h2>{say("Where live readings come from", "Sumber bacaan langsung")}</h2>
        <p>
          {say(
            "Live readings come from the World Air Quality Index project (WAQI) and the agencies it names. They are unvalidated. This site is not connected to a feed of official IPU readings.",
            "Bacaan langsung datang daripada World Air Quality Index project (WAQI) dan agensi yang dinamakannya. Bacaan ini belum disahkan. Laman ini tidak disambungkan kepada suapan bacaan rasmi IPU.",
          )}{" "}
          {t("stationsUnverified")}
        </p>
        <p className="info-links">
          <OutLink href="https://aqicn.org/api/">{say("WAQI API terms", "Terma API WAQI")}</OutLink>
        </p>
      </section>

      <section id="credits" aria-labelledby="credits-title">
        <h2 id="credits-title">{say("Data & Credits", "Data & Kredit")}</h2>
        <p>
          {say(
            "The region boundaries are from geoBoundaries MYS ADM1 (MYS-ADM1-15666254), OpenStreetMap / Wambacher. They show 2017, in the source version of 19 January 2023, with all 16 regions and their islands. They are for exploring, not a legal survey.",
            "Sempadan wilayah daripada geoBoundaries MYS ADM1 (MYS-ADM1-15666254), OpenStreetMap / Wambacher. Ia menunjukkan tahun 2017, dalam versi sumber 19 Januari 2023, dengan semua 16 wilayah dan pulaunya. Sempadan ini untuk penerokaan, bukan rujukan undang-undang.",
          )}
        </p>
        <p>
          {say(
            "The small map of Malaysia is a simpler drawing of the same boundaries. It leaves out the smallest islands and brings Sabah, Sarawak and Labuan closer.",
            "Peta kecil Malaysia ialah lukisan yang lebih ringkas daripada sempadan yang sama. Pulau yang paling kecil ditinggalkan, dan Sabah, Sarawak serta Labuan didekatkan.",
          )}
        </p>
        <ul className="info-links">
          <li>
            <OutLink href="https://www.openstreetmap.org/copyright">
              © {say("OpenStreetMap contributors", "penyumbang OpenStreetMap")}
            </OutLink>
          </li>
          <li>
            <OutLink href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</OutLink>
          </li>
          <li>
            <a href="/data/malaysia-regions.geojson" download>
              {say("Download the boundaries this site uses", "Muat turun sempadan laman ini")}
            </a>
          </li>
        </ul>
        <p>{say("Wind estimates:", "Anggaran angin:")}</p>
        <ul className="info-links">
          <li>
            <OutLink href="https://open-meteo.com/">Open-Meteo</OutLink>
          </li>
          <li>
            <OutLink href="https://www.ecmwf.int/">ECMWF</OutLink>
          </li>
          <li>
            <OutLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</OutLink>
          </li>
        </ul>
        <p>
          {say(
            "Licences of the map software, fonts and icons:",
            "Lesen perisian peta, fon dan ikon:",
          )}
        </p>
        <ul className="info-links">
          {LICENCES.map(([name, file]) => (
            <li key={file}>
              <a href={`/licenses/${file}`}>{name}</a>
            </li>
          ))}
        </ul>
      </section>

      <section id="project">
        <h2>{say("Project and copyright", "Projek dan hak cipta")}</h2>
        {projectInfo.copyrightOwner.trim() && (
          <p>
            © {projectInfo.copyrightYear}{" "}
            <OutLink href={projectInfo.copyrightOwnerUrl}>{projectInfo.copyrightOwner}</OutLink>.
            JEREBU / MY.
          </p>
        )}
        <p>
          {say(
            "The project copyright notice covers original materials owned by the project owner. Third-party code, fonts, icons, map boundaries and provider data retain their own licences and rights.",
            "Notis hak cipta projek hanya meliputi bahan asal yang dimiliki oleh pemilik projek. Kod pihak ketiga, fon, ikon, sempadan peta dan data pembekal tertakluk pada lesen serta hak masing-masing.",
          )}
        </p>
        <p>
          {say("JEREBU / MY is free to use.", "JEREBU / MY percuma untuk digunakan.")}
          {supportAvailable &&
            projectSupportHref() &&
            say(
              " Optional contributions help with development and running costs. All core features remain available to everyone.",
              " Sumbangan sukarela membantu pembangunan dan kos operasi. Semua ciri teras kekal tersedia kepada semua pengguna.",
            )}
        </p>
        <ProjectSupport available={supportAvailable} />
      </section>
    </main>
  );
}

function Levels({ scale, labelledBy }: { scale: string; labelledBy: string }) {
  const { lang, t } = usePreferences();
  const { unit, categories, thresholds } = indexDefinition(scale);
  return (
    <table aria-labelledby={labelledBy}>
      <thead>
        <tr>
          <th scope="col">{unit}</th>
          <th scope="col">{t("category")}</th>
        </tr>
      </thead>
      <tbody>
        {categories.map(({ id }, i) => (
          <tr key={id} data-level={id}>
            <td>{thresholds[i]}</td>
            <td>
              <PlaceLevel word={levelWord(id, scale, lang)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

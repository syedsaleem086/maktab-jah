# Madrasa Markazul Quran Was Sunnah - 4-Portal Offline-First Maktab System

Live deployment: [https://maktab-jah.pages.dev/](https://maktab-jah.pages.dev/)

## Campus Profile

- **Institution:** Madrasa Markazul Quran Was Sunnah (Khanqah Darul Ehsan)
- **Location:** Sulibele, Hoskote Taluk, Bengaluru Rural, Karnataka 562129 (Est. 2013)
- **Academic Calendar:** 10 Shawwal - 18 Ramadan (11-month residential year)
- **Programs:** Hifz-ul-Quran, Nazirah & Qaida, Tajweed, and Class 1-10 N.I.O.S. schooling
- **Contact:** `markazqws@gmail.com` | WhatsApp / Office: `7760490593` / `7666341815`
- **Core Campus Policy:** 100% physical offline residential campus with **Zero Student Mobile App**. Software serves Asatiza, Shura/Muhtamim, Hostel/Matbakh Caretakers, Watchman, and Parents/Walis only.

## 4-Portal Architecture

1. **Portal 1 - Public Home & Dignified Needs Board (`#panel-public`):** Campus profile, transparent Needs Board (zero-begging ethos of Hazrat Thanwi & Hazrat Hardoi), contribution pledges, residential admission inquiries, and Alumni Sanad verification.
2. **Portal 2 - Shura & Admin Command (`#panel-admin`):** Student & N.I.O.S. roster, Hanafi Zakat/Lillah Ledger with server-side Shariah Tamleek firewall, Needs & Pledge moderation, Darul Iqamah & Matbakh operations, Library/CCTV/Gate safety, Exams/Sanads/Annual Report (A4 print), and Shura audit log.
3. **Portal 3 - Ustad App Offline-First (`#panel-ustad`):** Elder-friendly (`A+ Larger Text`, 84px voice mic, undo bar) daily roll call, Hifz Sabak/Sabqi/Manzil with FSRS revision scheduling, interactive 15-line Indo-Pak Mushaf word pinning (AlQuran Neo v5x1 + Hanafi dual-Madd), Weekly Anjuman logs, Parent Callback queue, and IndexedDB offline sync queue.
4. **Portal 4 - Parent / Wali & WhatsApp (`#panel-parent`):** Purdah-safe ward progress view, hostel Gate Pass OTP requests, interactive WhatsApp 1-5 Parent Bot simulator, and printable donation/fee receipts.

## Technical Stack

- **Frontend:** Vanilla HTML5, CSS3, ES2022 modules (zero build step, zero external npm dependencies)
- **Offline-First PWA:** Service Worker (`sw.js`) + IndexedDB (`mqws_offline_db` with `sync_queue` and `read_cache`, `localStorage` fallback) + automatic background sync on reconnect (`POST /api/sync/batch`)
- **Backend:** Cloudflare Pages Functions (`functions/api/**`) + WebCrypto session & CSRF protection + strict RBAC, Purdah redaction, and Hanafi Zakat firewall
- **Database:** Cloudflare D1 SQLite (`maktab-jah-db`, binding `DB`)
- **Typography:** Exclusive `AlQuran Neo` (`fonts/AlQuranNeov5x1.woff2`) with Hanafi dual-Madd (`U+0653` Muttasil/Lazim, `U+06E4` Munfasil, `U+0670` Khari Zabar) for Quranic Arabic; `Jameel Noori Nastaleeq` (`fonts/JameelNooriNastaleeq.woff2`) with RTL layout for Urdu.

## Local Development & D1 Migrations

Apply D1 SQLite migrations locally:

```bash
npx wrangler d1 migrations apply maktab-jah-db --local
```

Apply D1 migrations to production D1:

```bash
npx wrangler d1 migrations apply maktab-jah-db --remote
```

Start local Cloudflare Pages + D1 dev server:

```bash
npx wrangler pages dev . --d1=DB
```

## Verification Checks

Verify JavaScript syntax for PWA & client modules:

```bash
node --check js/i18n.js js/api_offline.js sw.js
```

Deploy to Cloudflare Pages (explicit manual step):

```bash
npx wrangler pages deploy . --project-name=maktab-jah
```

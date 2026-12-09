# Portal E-Procurement SiCepat — Vendor Live Chat (Cloudflare)

Portal pengadaan full-stack dalam satu Cloudflare Worker: UI React, API, database D1,
Durable Objects (WebSocket realtime), dan Static Assets. Tampilan & behaviour mengikuti
staging 8803 (dashboard master-detail, Topik, Submit Penawaran/Reverse Auction, Live Chat).

## Fitur utama

- Registrasi vendor mandiri; login dengan reCAPTCHA (bila dikonfigurasi).
- Dashboard KPI master-detail (filter periodik, rincian per kartu) dari data auction asli.
- Reverse Auction / Submit Penawaran: buat lelang (barang + jumlah + alamat), bid per item
  (harga satuan Excl. PPN, total otomatis), upload dokumen PDF, peringkat, diskusi, riwayat,
  cetak ringkasan format kop SiCepat.
- Live Chat Procurement realtime (WebSocket Durable Objects) dengan antrean/agen.
- Topik diskusi per project (master-detail seperti Live Chat), alias vendor per project.
- Master katalog Procurement: Vendor, Barang, Alamat (tabel `portal_catalog`).
- Homepage publik menampilkan kartu Reverse Auction + Topik sebagai umpan login.
- Notifikasi native + service worker, badge unread, halaman fitur penuh.

## Arsitektur

| Komponen | Fungsi |
|---|---|
| Cloudflare Workers Static Assets | Hosting `assets/` (hasil build React) |
| Cloudflare Workers (`worker/index.js`) | API, autentikasi, otorisasi, validasi |
| Cloudflare D1 (`vdp-livechat-db`) | User, session, project, topic, message, auction, katalog, audit |
| Cloudflare Durable Objects (`ChatRoom`) | WebSocket realtime per topik & live chat |
| Dokumen penawaran | Portal menyimpan PDF bersama penawaran di D1. Worker menyalin PDF ke Google Drive sesudah transaksi, mencoba kembali setiap lima menit, dan melepas salinan sementara setelah memverifikasi ukuran dan SHA-256 file Drive. |

## Struktur folder

```text
vendor-livechat/
├── worker/
│   ├── index.js                  # Worker production (API + realtime)
│   └── auction-attachment-pdf.mjs
├── ui/                           # Sumber React (Vite 7 + rollup wasm)
│   ├── src/
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── assets/                       # Hasil build yang di-deploy (Static Assets)
├── migrations/                   # Migrasi D1
├── docs/production-schema.sql    # Referensi skema lengkap D1 production (idempoten)
├── scripts/sync-build.cjs        # Salin ui/dist -> assets/
├── wrangler.json                 # Konfigurasi deploy production
├── package.json
└── .dev.vars.example
```

## Build & deploy

```bash
npm install                 # pasang wrangler (root)
npm --prefix ui install     # pasang dependensi UI
npx wrangler login

npm run release             # build UI -> sync assets -> wrangler deploy
```

`npm run release` menjalankan `build:ui` (Vite), `sync:assets` (salin `ui/dist` ke `assets/`),
lalu `wrangler deploy`. Untuk deploy cepat tanpa build ulang: `npm run deploy`.

> Catatan: mesin dengan App Control yang memblokir rolldown memakai Vite 7 + `@rollup/wasm-node`
> (sudah dikonfigurasi di `ui/`). Jangan upgrade ke Vite 8 tanpa workaround tersebut.

## Database D1

- Nama: `vdp-livechat-db`, binding `DB` di `wrangler.json`.
- Migrasi: `npx wrangler d1 migrations apply vdp-livechat-db --remote`.
- Skema lengkap (referensi): `docs/production-schema.sql`.
- Katalog Procurement memakai tabel `portal_catalog` (kind: vendor/barang/alamat).

## Secrets (Cloudflare, bukan di repo)

```bash
npx wrangler secret put SETUP_SECRET
npx wrangler secret put TOPIC_PASSWORD_KEY
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
# opsional
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put RECAPTCHA_SITE_KEY
npx wrangler secret put RECAPTCHA_SECRET_KEY
```

Variabel non-rahasia (Google Drive folder/redirect) ada di `wrangler.json` bagian `vars`.
Jangan menaruh secret di repo atau `assets/`.

## Development lokal

```bash
# salin .dev.vars.example -> .dev.vars, isi nilai lokal
npx wrangler d1 migrations apply vdp-livechat-db --local
npx wrangler dev
```

## Catatan keamanan sebelum go-live

- Password PBKDF2-HMAC-SHA256; session hash token di D1; cookie HttpOnly + SameSite.
- Lampiran PDF auction maksimal 5 MB; tanpa scanning malware — batasi tipe file & tambah scanning.
- Lakukan UAT, backup D1, review keamanan, dan konfigurasi WAF/Rate Limiting sebelum produksi penuh.

# Panduan Integrasi & Deployment VZ Ads (`ads.vz.gay`) di Ekosistem `vz.gay`

Dokumen ini menjelaskan cara men-deploy layanan **VZ Ads (`ads.vz.gay`)** di Cloudflare Pages + D1 + KV + R2 serta cara mengintegrasikannya ke repositori ekosistem `github.com/nabhan-rp/*` (`vz.gay`, `search.vz.gay`, `go-blog.vz.gay`, `files.vz.gay`, `links.vz.gay`, `desk.vz.gay`, `marimenulis.web.id`, `21zone.vz.gay`, dan domain klien `*.kaca.blog` / `*.kopi.pw`).

## 1. Setup Produksi Cloudflare (`ads.vz.gay`)

1. Buat database Cloudflare D1 dan terapkan skema `/cloudflare/schema.sql`:
   ```bash
   npx wrangler d1 create vz_ads_db
   npx wrangler d1 execute vz_ads_db --remote --file=./cloudflare/schema.sql
   ```
2. Buat KV Namespace (`ADS_KV`) untuk deduplikasi klik/impresi dan R2 Bucket (`vz-ads-creatives`) untuk aset kreatif.
3. Aktifkan blok `[[d1_databases]]`, `[[kv_namespaces]]`, dan `[[r2_buckets]]` pada `wrangler.toml` dengan ID asli Anda.
4. Setel secret kriptografi & moderator langsung di Cloudflare Pages Secrets (jangan simpan di repo Git):
   ```bash
   npx wrangler pages secret put VZ_ADS_SIGNING_SECRET --project-name=vz-ads
   npx wrangler pages secret put VZ_ADS_MODERATOR_PASSCODE --project-name=vz-ads
   ```
5. Pastikan custom domain `ads.vz.gay` aktif; `functions/_middleware.js` otomatis menjaga pola `vz-wildcard-proxy` seperti layanan `vz.gay` lainnya.

## 2. Integrasi Universal HTML (`ads.js`) untuk Semua Situs

Tempelkan berkas `ads.txt` di root domain penerbit (`/public/ads.txt`):
```text
ads.vz.gay, pub-vz-core01, DIRECT, f08c47fec0942fa0
```

Lalu pasang skrip ringan (bebas `innerHTML` / aman dari XSS):
```html
<div
  data-vz-ad-unit="unit-vz-portal-banner"
  data-vz-site="vz.gay"
  data-vz-format="display_banner"
  data-vz-size="728x90"
  data-vz-theme="auto"
></div>
<script async src="https://ads.vz.gay/sdk/ads.js"></script>
```

## 3. Integrasi React SDK (`<VzAdSlot />`) untuk Repo React `nabhan-rp/*`

Salin komponen `src/sdk/VzAdSlot.tsx` ke repositori layanan VZ berbasis React/Vite (`vz.gay`, `search.vz.gay`, `go-blog.vz.gay`, `desk.vz.gay`, `ai.vz.gay`):
```tsx
<VzAdSlot
  apiBase="https://ads.vz.gay"
  unitId="unit-vz-search-top"
  siteDomain="search.vz.gay"
  format="sponsored_search"
  query={searchQuery}
  lang={lang}
/>
```

## 4. Isolasi Keamanan Konten & Eskalasi Pelanggaran

- **Safe Education (`safe_edu`)**: `marimenulis.web.id`, `wiyataxlms.code.vz.gay`, dan `desk.vz.gay` hanya menerima iklan kategori `safe_edu`.
- **General Web (`general`)**: `vz.gay`, `search.vz.gay`, `go-blog.vz.gay`, `files.vz.gay`, `links.vz.gay` menerima `safe_edu` dan `general` — tidak pernah menerima `adult_21`.
- **Restricted 21+ (`adult_21`)**: Terisolasi mutlak hanya untuk properti terverifikasi usia 21+ (`21zone.vz.gay`).
- **Pelaporan Iklan**: Seluruh unit iklan menyertakan tautan transparansi menuju `https://vz.gay/legal/abuse` yang meneruskan tiket ke `support.vz.gay`.

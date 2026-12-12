# Panduan Deployment Cloudflare Pages (`nabhan-rp/vzads`) & Integrasi Ekosistem VZ Ads (`ads.vz.gay`)

Dokumen ini menjelaskan cara men-deploy proyek **VZ Ads (`vzads` -> `ads.vz.gay`)** ke **Cloudflare Pages + Pages Functions** secara mulus (tanpa perlu konfigurasi Workers terpisah) serta cara mengintegrasikannya ke seluruh layanan ekosistem `github.com/nabhan-rp/*`.

---

## 1. Mengatasi Error Build `ENOENT: Could not read package.json`

Jika log Cloudflare Pages menampilkan:
- `HEAD is now at ... Initial commit`
- `No Wrangler configuration file found.`
- `ENOENT: no such file or directory, open '/opt/buildhome/repo/package.json'`

Artinya kode proyek ini **belum didorong (*push*) ke root branch `main`** di `https://github.com/nabhan-rp/vzads` (atau tersimpan di dalam subfolder sementara *Root directory* dibiarkan kosong).

### Langkah Push & Pengaturan Cloudflare Pages (`vzads`)
1. Pastikan seluruh berkas proyek (`package.json`, `wrangler.toml`, `index.html`, `src/`, `functions/`, `public/`, `cloudflare/`) berada langsung di **root** branch `main` repositori `nabhan-rp/vzads`.
2. Di **Cloudflare Dashboard -> Workers & Pages -> `vzads` -> Settings -> Build**:
   - **Production branch**: `main`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Root directory**: *(kosongkan / `/`)*
3. Hubungkan Custom Domain **`ads.vz.gay`** di tab **Custom domains**.
   > **Catatan Middleware `vz-wildcard-proxy`**: Sama seperti `vz.gay`, `/functions/_middleware.js` mengembalikan `404` bila diakses langsung lewat `*.pages.dev` tanpa header proxy `X-Proxy-Origin: vz-wildcard-proxy`, namun langsung normal saat diakses via **`https://ads.vz.gay`**.

---

## 2. Mode Otomatis: Seed Fallback -> Cloudflare D1/KV/R2

Seluruh endpoint konsol dan pengiriman iklan (`/api/v1/*` dan `/sdk/ads.js`) berjalan native di **Cloudflare Pages Functions**:
- **Sebelum D1 dipasang**: API otomatis berjalan memakai **data bawaan ekosistem VZ** (*zero-config fallback*) sehingga seluruh tampilan, lelang iklan, dan konsol langsung aktif begitu deploy pertama sukses.
- **Setelah D1 dipasang (`ADS_DB`)**: API otomatis beralih penuh ke database **Cloudflare D1** tanpa perubahan kode.

### Mengaktifkan Persistensi Produksi (D1 + KV + R2 + Secrets)
1. Buat database D1 dan terapkan skema `/cloudflare/schema.sql`:
   ```bash
   npx wrangler d1 create vz_ads_db
   npx wrangler d1 execute vz_ads_db --remote --file=./cloudflare/schema.sql
   ```
2. Buat KV Namespace (`ADS_KV`) untuk deduplikasi klik/impresi dan R2 Bucket (`vz-ads-creatives`) untuk aset kreatif.
3. Ikat binding `ADS_DB` (D1), `ADS_KV` (KV), dan `ADS_CREATIVES` (R2) di **Cloudflare Pages -> `vzads` -> Settings -> Bindings** (atau aktifkan blok komentar di `wrangler.toml` dengan UUID asli Anda).
4. Setel secret standar ekosistem di **Settings -> Variables and Secrets** (atau via CLI):
   ```bash
   npx wrangler pages secret put INTERNAL_RPC_SECRET --project-name=vzads
   npx wrangler pages secret put SESSION_SECRET --project-name=vzads
   npx wrangler pages secret put VZ_ADS_SIGNING_SECRET --project-name=vzads
   npx wrangler pages secret put VZ_ADS_MODERATOR_PASSCODE --project-name=vzads
   ```
   - `INTERNAL_RPC_SECRET` wajib diisi (sama persis dengan `vzdashboard`).
   - `SESSION_SECRET` opsional namun disarankan unik untuk enkripsi cookie sesi **AES-256-GCM** (`vzads_session`). Jika tidak diisi, sistem otomatis fallback berurutan: `SESSION_SECRET` -> `VZ_ADS_SIGNING_SECRET` -> `INTERNAL_RPC_SECRET` (dan menolak login secara aman di produksi bila tidak ada satu pun yang terpasang).
   - Tidak memerlukan `VZ_ECOSYSTEM_SHARED_SECRET` maupun `VZ_OIDC_CLIENT_SECRET`.
5. Cek status mode penyimpanan aktif kapan saja di:
   ```text
   GET https://ads.vz.gay/api/v1/health
   ```
   (`"storageMode": "cloudflare-d1"` menandakan D1 aktif penuh; `"seed-fallback"` menandakan mode data bawaan).

---

## 3. Integrasi ke Layanan Ekosistem `vz.gay` (`nabhan-rp/*`)

### A. File `ads.txt` di Root Domain Penerbit (`/public/ads.txt`)
```text
ads.vz.gay, pub-vz-core01, DIRECT, f08c47fec0942fa0
```

### B. Universal HTML Script (`ads.js`)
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

### C. React SDK (`<VzAdSlot />`) untuk Repo React/Vite VZ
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

---

## 4. Standarisasi Akun VZ (`accounts.vz.gay`) & Ringkasan Dasbor (`myaccount.vz.gay`)

### A. Migrasi Kolom Dual-Identity di D1 (`vz_ads_db`)
Jika database `vz_ads_db` sudah ada sebelumnya, jalankan skrip migrasi berikut agar kolom `owner_sub`, `legacy_auth0_sub`, `owner_email`, dan `owner_vz_mail` ditambahkan pada tabel `publisher_sites`, `ad_units`, `campaigns`, dan `payouts`:
```bash
npx wrangler d1 execute vz_ads_db --remote --file=./cloudflare/migration-vz-accounts.sql
```

### B. OIDC PKCE (S256), Service Binding `VZACCOUNTS`, & Cookie Sesi AES-256-GCM
1. Klien `vzads` sudah terdaftar resmi di `vzaccounts` sebagai **first-party public client** (PKCE `S256`, tanpa `client_secret`) dengan redirect `https://ads.vz.gay/auth/callback`.
2. `wrangler.toml` mengaktifkan `compatibility_flags = ["global_fetch_strictly_public"]` dan Service Binding `VZACCOUNTS -> vzaccounts` sehingga pertukaran token `/oauth/token`, verifikasi JWKS ES256, `/oauth/userinfo`, dan `/oauth/revoke` bebas dari Cloudflare Error 1042 dan otomatis fallback ke public fetch bila diperlukan.
3. Endpoint autentikasi aktif:
   - `GET /api/auth/url?returnTo=...` (membuat `state`, `nonce`, PKCE `S256`, dan menjaga path `returnTo` secara aman)
   - `GET /auth/callback` (menukar `code`, memverifikasi JWT ES256/RS256 via JWKS/`VZACCOUNTS`, menyegel cookie `vzads_session` `HttpOnly` dengan **AES-256-GCM** termasuk `access_token` untuk pencabutan saat logout)
   - `GET /api/auth/status` (membaca sesi terenkripsi secara persisten lintas refresh)
   - `POST /api/auth/logout` (mencabut `access_token` di `accounts.vz.gay/oauth/revoke` lalu membersihkan cookie sesi)
4. Alur login adaptif: saat diakses langsung di `https://ads.vz.gay`, tombol masuk mengarahkan langsung pada tab yang sama; saat dijalankan di dalam iframe preview, otomatis membuka jendela pop-up aman.

### C. Endpoint Internal Read-Only untuk `vzdashboard` (`myaccount.vz.gay`)
1. Setel `INTERNAL_RPC_SECRET` yang identik di `vzads` dan `vzdashboard`.
2. Di `vzdashboard`, Service Binding `VZADS -> vzads` memanggil:
   - `GET /internal/v1/user-summary`
   - Header: `X-VZ-Internal-Secret`, `X-VZ-User-Sub`, `X-VZ-Legacy-Sub`, `X-VZ-User-Email`, `X-VZ-Mail` (juga menerima `X-VZ-User-VzMail`).
   - Query ke `ADS_DB` bersifat **strictly read-only** (`SELECT COUNT(*)` berparameter) dengan pencarian dual-identity.

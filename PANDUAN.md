# Panduan Instalasi, Operasional, Backup & Deployment
## Sistem Presensi & Kinerja Perangkat Desa Supiturang
**KABUPATEN LUMAJANG · KECAMATAN PRONOJIWO · DESA SUPITURANG**

---

### 1. Ringkasan Arsitektur
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (responsif ponsel & desktop, mode cetak resmi A4).
- **Backend**: Express + TypeScript (`server.ts`, port `3000`).
- **Basis Data**: Cloud SQL for PostgreSQL menggunakan **Drizzle ORM** (`src/db/schema.ts`).
- **Keamanan**:
  - Kata sandi di-hash dengan `crypto.scrypt` + *salt* acak per pengguna.
  - Sesi acak disimpan sebagai hash SHA-256 di tabel `sessions`, dikirim lewat header `Authorization: Bearer <token>` di memori browser (bukan `localStorage`).
  - Foto selfie presensi, dokumentasi laporan, dan foto profil diakses lewat `/api/media/:id` dengan pemeriksaan hak akses pemilik atau Admin.
  - Tidak ada kata sandi Admin nyata yang ditanamkan di dalam kode maupun repository.

---

### 2. Konfigurasi Variabel Lingkungan (`.env`)
Salin `.env.example` menjadi `.env` (jangan pernah commit `.env` ke repository publik):

```env
SQL_HOST=/cloudsql/project:region:instance   # atau host TCP PostgreSQL lokal
SQL_USER=app_user
SQL_PASSWORD=ganti_dengan_password_aman
SQL_DB_NAME=desa_supiturang
SQL_ADMIN_USER=postgres
SQL_ADMIN_PASSWORD=ganti_dengan_password_admin_db

# Opsional: kredensial Admin awal (jika dikosongkan, gunakan form Aktivasi Admin Awal)
ADMIN_EMAIL=admin@desasupiturang.id
ADMIN_PASSWORD=ganti_dengan_sandi_kuat

# Kunci API untuk Studio Aset Desa (gemini-nano-banana-3)
GEMINI_API_KEY=isi_di_secrets
```

---

### 3. Pembuatan Akun Admin Awal
Ada dua cara resmi:
1. **Melalui Panel Secrets / `.env`** (disarankan untuk produksi): isi `ADMIN_EMAIL` dan `ADMIN_PASSWORD`. Kredensial ini selalu menjadi prioritas utama.
2. **Melalui Formulir Aktivasi Admin Awal**: jika `ADMIN_PASSWORD` belum disetel dan belum ada akun Admin di database, halaman Login otomatis menampilkan tab **Aktivasi Admin Awal**. Setelah Admin pertama dibuat, formulir tersebut terkunci permanen.

---

### 4. Impor 13 Data Perangkat Desa Awal
Saat pertama kali endpoint `/api/*` diakses, fungsi idempoten `ensureSeeded()` (`src/server/bootstrap.ts`) secara otomatis:
- Membuat identitas default **Desa Supiturang, Kecamatan Pronojiwo, Kabupaten Lumajang**.
- Mengisi struktur jabatan SOTK & katalog awal Tupoksi merujuk **Peraturan Bupati Lumajang Nomor 35 Tahun 2016** (dengan status *“Ringkasan Awal”* berdasarkan acuan **Permendagri No. 84 Tahun 2015 Pasal 6–10** — wajib diverifikasi Admin pada **Panel Admin → Katalog Tupoksi**).
- Memasukkan 13 akun perangkat desa yang belum ada, dengan password awal berupa **NRP tanpa spasi** yang di-hash dengan `scrypt` dan tanda `must_change_password = true` (wajib ganti sandi saat login pertama).

> **Penting (Privasi Repository Publik):** Jangan mengunggah daftar NRP, file `.env`, dump database, atau foto pribadi perangkat ke repository GitHub publik.

---

### 5. Menjalankan Lokal & Pengujian
```bash
# Pasang dependensi
npm install

# Dorong skema migrasi Drizzle ke PostgreSQL secara aman
npx drizzle-kit push --config=src/db/drizzle.config.ts

# Jalankan server pengembangan (port 3000)
npm run dev

# Jalankan pengujian unit utama
npm test

# Verifikasi TypeScript & build produksi
npm run lint
npm run build
```

---

### 6. Deployment Produksi (HTTPS & Penyimpanan Persisten)
- Jalankan di belakang HTTPS (contoh: Google Cloud Run / Reverse Proxy Nginx + Let's Encrypt). Kamera (`getUserMedia`) dan GPS (`geolocation`) browser **wajib** berjalan di atas **HTTPS**.
- Gunakan Cloud SQL PostgreSQL yang dikelola (terpusat & persisten). Jangan memakai penyimpanan lokal sementara container untuk data presensi maupun foto.
- Setel variabel lingkungan produksi (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`) melalui pengelola Secrets platform.

---

### 7. Backup & Pemulihan Database dan Foto
1. **Backup melalui Antarmuka Admin**:
   - Buka **Panel Admin → Audit & Backup → Unduh Backup JSON**.
   - File backup mencakup pengaturan desa, katalog Tupoksi, profil pengguna (tanpa hash sandi/sesi), seluruh catatan presensi, laporan kinerja, rekap Bagian C, dan seluruh foto (`media_blobs`).
2. **Backup PostgreSQL Tingkat Server (`pg_dump`)**:
   ```bash
   pg_dump -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" -Fc -f backup-supiturang-$(date +%F).dump
   ```
3. **Pemulihan (`pg_restore`)**:
   ```bash
   pg_restore -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" --clean --if-exists backup-supiturang-YYYY-MM-DD.dump
   ```
4. Simpan salinan terenkripsi di lokasi terpisah secara rutin (mingguan/bulanan) dan uji pemulihan berkala di database staging sebelum menimpa database produksi.

---

### 8. Catatan Penting Verifikasi Regulasi & Fitur AI
- **Perbup Lumajang No. 35 Tahun 2016**: Entri katalog awal merupakan ringkasan rujukan Permendagri 84/2015 Pasal 6–10 dan bukan salinan verbatim JDIH. Jabatan **Staf Desa** sengaja belum dipetakan agar Admin menetapkan Tupoksi/jabatan sesuai naskah resmi desa melalui Editor Katalog.
- **Studio Aset Desa (`gemini-nano-banana-3`)**: Membutuhkan kunci API berbayar yang aktif di menu **Settings > Secrets**. Jika belum tersedia, Admin tetap dapat mengunggah logo dan banner langsung dari perangkat.

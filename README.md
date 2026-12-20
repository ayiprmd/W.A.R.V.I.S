# Warung Jarvis (W.A.R.V.I.S)

**Asisten AI Agent Voice-First berbasis PWA untuk Operasional UMKM Warung & Sembako — Tech League 2026**

Warung Jarvis membantu pemilik warung sembako mencatat penjualan tunai/kasbon, memantau stok menipis, melakukan stock opname, menyiapkan draf pesanan restock (PO) ke supplier, hingga melihat laporan laba harian **cukup lewat perintah suara Bahasa Indonesia** — tanpa harus berhenti melayani pembeli atau menghafal menu yang rumit.

---

## 1. Masalah UMKM yang Diselesaikan

Pemilik warung harian sering menghadapi empat hambatan operasional sekaligus:

1. **Tangan sibuk saat melayani pembeli:** pencatatan penjualan dan kasbon manual di buku sering terlewat atau menumpuk di akhir hari.
2. **Kasbon macet & tidak terpantau:** lupa siapa yang belum lunas, sudah lewat berapa hari, dan sungkan merangkai pesan pengingat WhatsApp.
3. **Salah hitung stok & restock terlambat:** barang terlaris baru sadar habis saat pembeli datang, dan tidak punya acuan harga beli terakhir dari supplier.
4. **Risiko kesalahan otomatisasi:** asisten AI tanpa pengaman berisiko salah mencatat transaksi, membatalkan nota, atau mengirim pesan WhatsApp ke pihak luar tanpa persetujuan pemilik.

Warung Jarvis menyelesaikan semuanya lewat antarmuka **Progressive Web App (PWA) Voice-First** dengan pengamanan **Human-in-the-Loop (HITL)** dan **verifikasi PIN 6 digit** untuk aksi berisiko tinggi.

---

## 2. Fitur Utama & Arsitektur Agentic

### Voice-First Pipeline (Indonesia-Ready)
- **Speech-to-Text (STT):** Groq Whisper (`whisper-large-v3-turbo`, `language: 'id'`) dengan *vocabulary prompt* dinamis dari katalog produk & alias warung aktif agar nama merek lokal (seperti Indomie, Aqua, Nabati, Bimoli) dikenali lebih akurat.
- **Text-to-Speech (TTS):** ElevenLabs (`eleven_flash_v2_5`, `language_code: 'id'` dengan retry aman tanpa `language_code` bila model kustom menolak parameter tersebut) + **auto-fallback mulus ke Web Speech API** (`window.speechSynthesis`) apabila API key tidak tersedia, kuota habis, atau preferensi toko disetel ke browser TTS.
- **Indonesian TTS Normalizer (`backend/src/utils/tts-normalizer.js`):** mengubah teks mentah khusus saat dikirim ke engine suara (tanpa mengubah tampilan chat di UI), mencakup:
  - Nominal Rupiah menjadi **terbilang penuh** (`Rp25.000` → `dua puluh lima ribu rupiah`, `Rp 154.500` → `seratus lima puluh empat ribu lima ratus rupiah`).
  - Persentase & desimal Indonesia (`19,3%` / `19.3%` → `sembilan belas koma tiga persen`).
  - Satuan & singkatan warung (`600ml` → `600 mililiter`, `1,5L` → `1 koma 5 liter`, `500gr` → `500 gram`, `1kg` → `1 kilogram`, `/hari` → `per hari`, `pcs` → `buah`, `WA` → `WhatsApp`).
  - Pembersihan simbol markdown (`*`, `_`, `` ` ``, `#`, `>`).

### Multi-Provider AI Agent & Tools (Vercel AI SDK v7)
Model Factory di `backend/src/ai/model.js` mendukung pergantian provider cukup lewat `.env` (`AI_PROVIDER=groq|google|deepseek`). Saat ini provider default aktif adalah **Groq** (`openai/gpt-oss-120b`).

- **5 Read Tools (eksekusi langsung tanpa kartu HITL):**
  1. `getDashboardSummary` — ringkasan omzet, kas masuk, laba, kasbon aktif, dan stok kritis hari ini.
  2. `searchProducts` — pencarian produk/alias/harga/stok (mendukung fuzzy matching `pg_trgm`).
  3. `getLowStockAndRestock` — daftar stok kritis + rekomendasi supplier 3-tier.
  4. `getKasbonSummary` — ringkasan pelanggan kasbon aktif dan jatuh tempo.
  5. `getSalesReport` — laporan penjualan, HPP, untung, margin, dan produk terlaris per periode.
- **14 Write Tools (selalu membuat kartu `pending_hitl` anti-duplikat, kedaluwarsa otomatis 15 menit):**

| Tingkat Risiko | Tool | Metode Persetujuan |
|---|---|---|
| **Rendah (`low`)** | `recordSale`, `recordKasbonPayment` | Klik **Konfirmasi** atau ucapkan variasi setuju (*"OK"*, *"Oke oke"*, *"Ya lanjut"*, *"Oke simpan"*) |
| **Sedang (`medium`)** | `prepareStockOpname`, `prepareTransactionCorrection`, `draftPurchaseOrder`, `manageSupplier` (`create`/`update`), `manageProduct` (`create`/`update`), `manageCustomer` (`update`), `receivePurchaseOrder` (`po`/`direct`), `updateStoreSettings` (profil, `waMode`, TTS) | Klik **Konfirmasi** atau ucapkan variasi setuju (*mendukung **chained intent***, mis. *"Oke oke kirim WA nya ke supplier ya."*) |
| **Tinggi (`high`)** | `sendPurchaseOrderWA`, `sendKasbonReminderWA`, `deleteProduct`, `manageSupplier` (`delete`), `cancelTransaction` | **Wajib klik di layar + verifikasi PIN 6 digit** (tidak dapat disetujui lewat suara; ubah PIN juga diblokir dari suara) |

- **Anti-Duplikasi Kartu Pending & Chained Intent:**
  - Kartu `pending` dengan target identik (mis. `draftPurchaseOrder` untuk supplier & produk yang sama) dideduplikasi agar kartu tidak menumpuk.
  - Konteks toko menyertakan daftar ringkas supplier aktif, PO `draft`/`sent`, dan kartu `pending` aktif.
  - Ucapan persetujuan yang diikuti perintah lanjutan (*"Oke oke kirim WA nya ke supplier ya."*) otomatis mengeksekusi kartu `low`/`medium` yang tertunda lalu langsung memproses perintah lanjutannya dalam satu putaran.

### Logika Domain Pintar
- **3-Tier Supplier Matching (`backend/src/services/restock.service.js`):**
  1. **Tier 1:** Supplier aktif dengan riwayat harga terakhir pada tabel `supplier_price_history`.
  2. **Tier 2:** `defaultSupplierId` aktif pada produk atau kecocokan kategori produk dengan `specialtyCategories` supplier.
  3. **Tier 3:** Belum ada supplier yang cocok (ditandai jelas agar pemilik memilih/menambahkan supplier).
- **Harga Referensi Dinamis:** setiap penerimaan barang / PO otomatis memperbarui riwayat harga supplier sehingga draf PO berikutnya memakai estimasi harga beli terbaru.
- **Out-of-Context Guardrail:** instruksi sistem membatasi agen khusus pada operasional warung (penjualan, stok, opname, kasbon, supplier, PO, laporan) dan menolak sopan permintaan di luar topik tanpa memanggil tool.
- **Simulasi WA Sandbox:** secara default `waMode` disetel ke `sandbox` sehingga seluruh pesan tagihan kasbon dan PO restock tersimpan di tabel `wa_sandbox_messages` dan dapat diinspeksi di halaman Pengaturan tanpa mengirim pesan sungguhan saat demo/penjurian. Mode `real` (contoh Fonnte) juga tersedia secara opsional.

---

## 3. Arsitektur Sistem & Tech Stack

```mermaid
flowchart LR
    U["Pemilik Warung<br/>(Mic / Sentuh / PWA)"] --> FE["Frontend PWA<br/>React 19 + Vite 8 + Tailwind v4<br/>(Vercel)"]
    FE -->|"REST + JWT + Multipart Audio<br/>(/api/*)"| BE["Backend API<br/>Express 5 (ESM) + Zod 4<br/>(Railway)"]
    BE -->|"Whisper STT<br/>whisper-large-v3-turbo"| STT["Groq Whisper API"]
    BE -->|"Vercel AI SDK v7<br/>Model Factory"| LLM["Groq / Google Gemini / DeepSeek"]
    LLM -->|"5 Read Tools /<br/>14 Write Tools (HITL)"| BE
    BE -->|"Normalizer Terbilang ID<br/>+ language_code: id"| TTS["ElevenLabs TTS<br/>(Fallback: Web Speech API)"]
    BE -->|"Drizzle ORM + pg Pool"| DB["PostgreSQL + pg_trgm<br/>(14 Tabel)"]
    BE -->|"Mode Sandbox / Real"| WA["WA Sandbox DB /<br/>WA Gateway"]
```

| Layer | Teknologi |
|---|---|
| **Frontend (PWA)** | React 19, Vite 8, Tailwind CSS v4, React Router 7, Recharts 3, `vite-plugin-pwa`, Axios, Lucide React, `@react-oauth/google`, Oxlint |
| **Backend API** | Node.js (ESM `.js`), Express 5, Drizzle ORM + `drizzle-kit`, Zod 4, `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `multer`, `cors` |
| **Database** | PostgreSQL dengan ekstensi `pg_trgm` (14 tabel relasional) |
| **AI & Voice** | Vercel AI SDK v7 (`ai@7.1.4`), `@ai-sdk/groq`, `@ai-sdk/google`, `@ai-sdk/deepseek`, `groq-sdk` (Whisper STT), ElevenLabs REST API (`eleven_flash_v2_5`) |
| **Deployment Target** | Frontend: **Vercel** (`frontend/`) · Backend + PostgreSQL: **Railway** (`backend/`) |

---

## 4. Struktur Monorepo

```text
WarungJarvis/
├── package.json              # Root npm workspaces (frontend + backend) & script concurrently
├── frontend/                 # Aplikasi React + Vite + PWA (Root Directory Vercel)
│   ├── vercel.json           # Rewrite SPA agar route seperti /transaksi tidak 404
│   ├── vite.config.js        # Konfigurasi Vite, PWA manifest/workbox & dev proxy /api -> :5001
│   ├── .env.example          # Template env frontend
│   └── src/
│       ├── pages/            # Login, Lengkapi Toko, Beranda, Produk, Transaksi, Restock, Laporan, Riwayat Agen, Pengaturan
│       ├── components/       # AppShell, HITLCard, PinModal6Digit, UI primitives
│       ├── context/          # AuthContext, JarvisContext (STT/TTS + fallback Web Speech)
│       └── services/api.js   # Axios client (support VITE_API_BASE_URL & mode mock)
├── backend/                  # Express 5 API (Root Directory Railway)
│   ├── drizzle.config.js     # Konfigurasi Drizzle Kit
│   ├── .env.example          # Template env backend
│   └── src/
│       ├── index.js          # Entry point (trust proxy, CORS multi-origin, 0.0.0.0 di produksi)
│       ├── ai/               # Model factory, Jarvis agent, read/write tools, HITL & executor
│       ├── controllers/      # Controller REST API
│       ├── services/         # Logika bisnis (termasuk voice.service.js & 3-tier restock)
│       ├── routes/           # Definisi endpoint Express
│       ├── middlewares/      # Verifikasi JWT & PIN 6 digit
│       ├── db/               # Pool PostgreSQL (auto SSL produksi), schema 14 tabel, init-extensions, seeder idempoten
│       └── utils/            # serializers.js & tts-normalizer.js
└── docs/
    └── PRD_WarungJarvis_v2.1.md
```

---

## 5. Prasyarat & Cara Instalasi Lokal (macOS / Linux / Windows)

### Prasyarat
- **Node.js** `>= 20` (disarankan LTS) dan **npm** `>= 10`.
- **PostgreSQL** `>= 15` (dengan dukungan ekstensi bawaan `pg_trgm`).
- API Key minimal: **Groq API Key** (untuk AI Agent default + Whisper STT). **ElevenLabs** & **Google OAuth** bersifat opsional karena TTS memiliki auto-fallback ke Web Speech API dan login email/demo tetap berjalan tanpa Google OAuth.

> **Catatan Port Backend `5001` (Penting untuk macOS):**  
> Backend berjalan pada port default `5001` (bukan `5000`) untuk menghindari bentrok dengan **AirPlay Receiver** di macOS yang menggunakan port `5000`. Vite dev server (`5173`) sudah dikonfigurasi mem-proxy `/api` ke `http://localhost:5001`.

### Langkah 1 — Clone & Install Dependencies (Semua OS)
```bash
git clone <url-repo-warung-jarvis>
cd WarungJarvis
npm install
```

### Langkah 2 — Siapkan Database PostgreSQL

Pilih sesuai sistem operasi Anda:

- **macOS (disarankan DBngin atau Homebrew):**
  - Jika memakai **DBngin**: buat & jalankan instance PostgreSQL lokal, lalu buat database `warung_jarvis` (via TablePlus atau `createdb`).
  - Jika memakai **Homebrew**:
    ```bash
    brew install postgresql@16
    brew services start postgresql@16
    createdb warung_jarvis
    ```
- **Linux (Ubuntu/Debian):**
  ```bash
  sudo apt update && sudo apt install -y postgresql postgresql-contrib
  sudo systemctl start postgresql
  sudo -u postgres createdb warung_jarvis
  ```
- **Windows:**
  - Install PostgreSQL melalui installer resmi (EDB) atau jalankan lewat Docker Desktop.
  - Buat database bernama `warung_jarvis` melalui **pgAdmin** atau SQL Shell (`psql`):
    ```sql
    CREATE DATABASE warung_jarvis;
    ```

### Langkah 3 — Salin File Environment Variables

- **macOS / Linux (Bash/Zsh):**
  ```bash
  cp backend/.env.example backend/.env
  cp frontend/.env.example frontend/.env
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item backend\.env.example backend\.env
  Copy-Item frontend\.env.example frontend\.env
  ```

Sesuaikan nilai `DATABASE_URL`, `JWT_SECRET`, dan `GROQ_API_KEY` di `backend/.env` (lihat Bagian 6). Pastikan `VITE_USE_MOCK=false` dan `VITE_API_BASE_URL=` (kosong) pada `frontend/.env` untuk pengembangan lokal via Vite proxy.

### Langkah 4 — Setup Ekstensi `pg_trgm`, Push Skema & Seed Data Demo
```bash
npm run db:setup --workspace=backend
```
Perintah tersebut otomatis menjalankan `init-extensions.js` (`CREATE EXTENSION IF NOT EXISTS pg_trgm`), `drizzle-kit push --force`, dan `seed.js` secara **idempoten** (aman dijalankan berulang).

### Langkah 5 — Jalankan Backend & Frontend Bersamaan
```bash
npm run dev
```
- **Frontend PWA:** `http://localhost:5173`
- **Backend API:** `http://localhost:5001`
- **Health Check:** `http://localhost:5001/api/health` → `{ "status": "ok", "database": "connected" }`

Atau jalankan secara terpisah bila diperlukan:
```bash
npm run dev:be   # Backend nodemon (:5001)
npm run dev:fe   # Frontend Vite (:5173)
```

---

## 6. Konfigurasi Environment Variables

### Backend (`backend/.env`)

| Variabel | Wajib | Default / Contoh | Keterangan |
|---|---|---|---|
| `PORT` | Tidak | `5001` | Port HTTP Express (Railway mengisi otomatis) |
| `NODE_ENV` | Produksi | `production` | Mengaktifkan listen di `0.0.0.0` dan SSL pool Postgres otomatis |
| `FRONTEND_URL` | Ya | `http://localhost:5173` | Origin CORS yang diizinkan; pisahkan dengan koma untuk multi-origin (contoh: `http://localhost:5173,https://warung-jarvis.vercel.app`) |
| `DATABASE_URL` | Ya | `postgresql://user:password@localhost:5432/warung_jarvis` | Connection string PostgreSQL |
| `PGSSLMODE` | Opsional | `require` / `disable` | Pool otomatis memakai SSL untuk host non-lokal / produksi; set `disable` hanya bila memakai jaringan internal non-SSL |
| `JWT_SECRET` | Ya | *(string acak panjang)* | Secret untuk signing JWT auth |
| `GOOGLE_CLIENT_ID` | Opsional | `*.apps.googleusercontent.com` | Dibutuhkan untuk verifikasi token Google OAuth |
| `AI_PROVIDER` | Ya | `groq` | Provider AI aktif: `groq`, `google`, atau `deepseek` |
| `GROQ_API_KEY` | Ya* | `gsk_...` | Dipakai untuk AI Agent (saat `AI_PROVIDER=groq`) **dan** Groq Whisper STT |
| `GROQ_CHAT_MODEL` | Tidak | `openai/gpt-oss-120b` | Model chat saat `AI_PROVIDER=groq` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Opsional | — | Wajib jika `AI_PROVIDER=google` |
| `GEMINI_MODEL` | Tidak | `gemini-2.5-flash` | Model chat saat `AI_PROVIDER=google` |
| `DEEPSEEK_API_KEY` | Opsional | `sk-...` | Wajib jika `AI_PROVIDER=deepseek` |
| `DEEPSEEK_MODEL` | Tidak | `deepseek-chat` | Model chat saat `AI_PROVIDER=deepseek` |
| `ELEVENLABS_API_KEY` | Opsional | `sk_...` | Jika kosong/error, TTS otomatis fallback ke Web Speech API |
| `ELEVENLABS_VOICE_ID` | Opsional | `21m00Tcm4TlvDq8ikWAM` | ID suara ElevenLabs |
| `ELEVENLABS_MODEL_ID` | Tidak | `eleven_flash_v2_5` | Model ElevenLabs (mendukung `language_code: 'id'`) |
| `WA_GATEWAY_URL` | Opsional | `https://api.fonnte.com/send` | Endpoint WA Gateway jika mode `real` diaktifkan |
| `WA_GATEWAY_TOKEN` | Opsional | — | Token autentikasi WA Gateway mode `real` |

**Berpindah Provider LLM:** cukup ubah `AI_PROVIDER` pada `backend/.env` lalu isi API key pasangannya dan restart backend:
- **Groq (default):** `AI_PROVIDER=groq` + `GROQ_API_KEY` (`GROQ_CHAT_MODEL=openai/gpt-oss-120b`)
- **Google Gemini:** `AI_PROVIDER=google` + `GOOGLE_GENERATIVE_AI_API_KEY` (`GEMINI_MODEL=gemini-2.5-flash`)
- **DeepSeek:** `AI_PROVIDER=deepseek` + `DEEPSEEK_API_KEY` (`DEEPSEEK_MODEL=deepseek-chat`)

### Frontend (`frontend/.env`)

| Variabel | Wajib | Default / Contoh | Keterangan |
|---|---|---|---|
| `VITE_USE_MOCK` | Ya | `false` | `false` untuk terhubung ke Express API, `true` untuk mode data lokal tanpa backend |
| `VITE_API_BASE_URL` | Produksi | *(kosong di lokal)* | Kosongkan saat dev agar melewati Vite proxy; di Vercel isi domain Railway tanpa trailing slash (contoh: `https://warung-jarvis-api.up.railway.app`) |
| `VITE_GOOGLE_CLIENT_ID` | Opsional | `*.apps.googleusercontent.com` | Client ID Google OAuth untuk tombol masuk dengan Google |

---

## 7. Akun Demo & Skenario Pengujian Cepat

Seeder menyiapkan toko demo **Warung Berkah Jaya** beserta produk sembako, supplier, riwayat harga, pelanggan kasbon, transaksi, PO, dan pesan WA Sandbox:

- **Email:** `budi@warungberkah.id`
- **Password:** `password123`
- **PIN Transaksi Berisiko Tinggi (6 digit):** `123456`

Contoh perintah suara/teks untuk mencoba seluruh lapisan sistem:

1. **Read-only (eksekusi langsung):**
   - *"Berapa omzet dan untung hari ini?"*
   - *"Siapa saja yang punya kasbon aktif?"*
   - *"Barang apa yang stoknya menipis dan perlu restock?"*
2. **Write — Risiko Rendah (HITL konfirmasi klik/suara):**
   - *"Catat penjualan tunai Indomie Goreng 3 bungkus dan Aqua 600ml 2 botol."*
   - *"Bu Siti bayar kasbon Rp20.000."*
   - Setelah kartu muncul, klik **Konfirmasi** atau ucapkan *"OK"*.
3. **Write — Risiko Sedang (HITL konfirmasi klik/suara):**
   - *"Buatkan draf pesanan restock untuk produk yang stoknya menipis."*
   - *"Stok fisik Aqua 600ml setelah dihitung tinggal 15 botol."*
4. **Write — Risiko Tinggi (Wajib PIN `123456` di layar):**
   - *"Kirim pengingat WhatsApp kasbon ke Bu Siti."* (tersimpan di WA Sandbox)
   - *"Batalkan transaksi terakhir karena salah input."*
   - Perhatikan bahwa perintah suara *"OK"* **ditolak** oleh backend/UI untuk risiko tinggi dan wajib memakai PIN 6 digit.
5. **Out-of-Context Guardrail:**
   - *"Buatkan saya kode Python untuk sorting array."* → ditolak sopan tanpa memanggil tool.

Untuk mengembalikan data demo ke kondisi awal, gunakan fitur reset demo di menu **Pengaturan** (dilindungi PIN `123456`).

---

## 8. Ringkasan Endpoint API & Skema Database

### Endpoint API (`/api/*`)

| Modul | Prefix | Endpoint Utama |
|---|---|---|
| **Health** | `/api/health` | `GET /` (status server & konektivitas DB) |
| **Auth** | `/api/auth` | `POST /register`, `POST /login`, `POST /google`, `POST /demo`, `POST /complete-onboarding`, `GET /me` |
| **Demo** | `/api/demo` | `POST /reset` *(PIN)* |
| **Dashboard & Laporan** | `/api/dashboard`, `/api/reports` | `GET /dashboard/summary`, `GET /reports` |
| **Produk & Opname** | `/api/products`, `/api/stock-opname` | `GET /`, `GET /similar`, `POST /`, `PATCH /:id`, `DELETE /:id` *(PIN)*, `GET/POST /stock-opname` |
| **Supplier** | `/api/suppliers` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` *(PIN)* |
| **Transaksi** | `/api/transactions` | `GET /`, `POST /`, `PATCH /:id/correct`, `POST /:id/cancel` *(PIN)* |
| **Kasbon & Pelanggan** | `/api/kasbon`, `/api/customers` | `GET /kasbon`, `POST /kasbon/:customerId/payments`, `POST /kasbon/:customerId/remind`, `PATCH /customers/:id` |
| **Restock & PO** | `/api/restock`, `/api/purchase-orders` | `GET /restock/recommendations`, `GET/POST /purchase-orders`, `PATCH /:id`, `POST /:id/send` *(PIN)*, `POST /:id/receive`, `POST /direct-receive`, `POST /:id/cancel` |
| **AI Agent** | `/api/agent` | `POST /chat`, `GET /pending`, `POST /actions/:id/approve`, `POST /actions/:id/reject` |
| **Voice** | `/api/voice` | `POST /transcribe` *(multipart `audio`)*, `POST /tts` *(returns `audio/mpeg` atau JSON fallback `webspeech`)* |
| **Audit & Pengaturan** | `/api/agent-logs`, `/api/settings`, `/api/wa-sandbox` | `GET /agent-logs`, `GET /settings`, `PATCH /settings/{store,pin,wa,tts}`, `GET /wa-sandbox` |

### Skema Database (14 Tabel PostgreSQL)

1. `users` — akun pemilik warung (email/password & Google OAuth)
2. `stores` — profil warung, hash PIN 6 digit, mode WA, preferensi TTS
3. `suppliers` — direktori supplier, nomor WhatsApp, `specialty_categories`
4. `products` — katalog SKU, alias suara, satuan ecer/grosir, stok & stok minimum
5. `supplier_price_history` — riwayat harga beli dinamis per supplier × produk
6. `customers` — data pelanggan kasbon
7. `transactions` — header transaksi penjualan tunai/kasbon & pelunasan
8. `transaction_items` — detail item snapshot harga & HPP per transaksi
9. `kasbon_payments` — riwayat cicilan/pelunasan kasbon pelanggan
10. `purchase_orders` — header PO restock & draf pesan WhatsApp
11. `purchase_order_items` — item PO (qty pack, konversi dasar, harga referensi/aktual)
12. `stock_opnames` — catatan selisih stok sistem vs fisik
13. `wa_sandbox_messages` — arsip simulasi pesan WhatsApp mode sandbox
14. `agent_audit_logs` — log lengkap agen AI, status kartu `pending_hitl`, payload sebelum/sesudah, metode persetujuan, dan waktu kedaluwarsa

---

## 9. Panduan Deployment (Railway + Vercel)

### A. Backend + PostgreSQL di Railway
1. Buat project baru di [Railway](https://railway.app), lalu tambahkan service **PostgreSQL**.
2. Tambahkan service baru dari repository GitHub ini dan atur **Root Directory** ke `backend`.
3. Isi **Variables** pada service backend:
   - `NODE_ENV=production`
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}` *(referensi otomatis Railway)*
   - `FRONTEND_URL=https://<domain-vercel-anda>.vercel.app` *(dapat multi-origin dipisah koma)*
   - `JWT_SECRET=<string-acak-minimal-32-karakter>`
   - `AI_PROVIDER=groq`, `GROQ_API_KEY=...`, `GROQ_CHAT_MODEL=openai/gpt-oss-120b`
   - Opsional: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID=eleven_flash_v2_5`, `GOOGLE_CLIENT_ID`
   - Catatan SSL: pool otomatis mengaktifkan `ssl: { rejectUnauthorized: false }` untuk koneksi non-lokal / produksi. Jika memakai host internal privat Railway yang tidak menggunakan TLS, tambahkan `PGSSLMODE=disable`.
4. Pastikan **Start Command** adalah `npm start` (`node src/index.js`) dan **Healthcheck Path** adalah `/api/health`.
5. Setelah deploy pertama berhasil, jalankan sekali setup database dari shell Railway (atau lokal memakai public `DATABASE_URL` Railway):
   ```bash
   npm run db:setup
   ```
6. Salin URL publik Railway (contoh: `https://warung-jarvis-api.up.railway.app`) dan uji `GET /api/health`.

### B. Frontend PWA di Vercel
1. Import repository GitHub yang sama di [Vercel](https://vercel.com).
2. Atur **Root Directory** ke `frontend` (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
3. File `frontend/vercel.json` sudah disertakan agar seluruh route SPA (`/transaksi`, `/produk`, `/restock`, `/laporan`, `/riwayat-agen`, `/pengaturan`, `/login`, `/lengkapi-toko`) tidak mengembalikan 404 saat di-refresh.
4. Isi **Environment Variables**:
   - `VITE_USE_MOCK=false`
   - `VITE_API_BASE_URL=https://<domain-railway-anda>.up.railway.app` *(tanpa trailing slash)*
   - `VITE_GOOGLE_CLIENT_ID=<google-client-id-jika-dipakai>`
5. Klik **Deploy**, lalu kembali ke Railway dan pastikan domain final Vercel sudah terdaftar pada `FRONTEND_URL` (serta pada *Authorized JavaScript Origins* di Google Cloud Console jika Google OAuth aktif).

---

## Pemeriksaan Cepat Setelah Perubahan Kode

```bash
npm run lint --workspace=frontend
npm run build --workspace=frontend
```

> Proyek ini dikembangkan untuk **Tech League 2026**. Dokumentasi kebutuhan produk lengkap tersedia di [`docs/PRD_WarungJarvis_v2.1.md`](docs/PRD_WarungJarvis_v2.1.md).

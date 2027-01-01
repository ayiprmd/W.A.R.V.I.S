# Notara

**Asisten AI Agent Voice-First berbasis PWA untuk Operasional UMKM Warung & Sembako — Tech League 2026**

Notara membantu pemilik warung kelontong dan toko sembako mencatat penjualan tunai maupun kasbon, memantau stok menipis, melakukan stok opname, menyusun draf pesanan restock (PO) ke supplier, menagih kasbon via WhatsApp, hingga melihat laporan laba harian **cukup lewat perintah suara Bahasa Indonesia** (termasuk mode *hands-free* **"Hi Notara"**), tanpa harus berhenti melayani pembeli atau menghafal menu yang rumit.

---

## Daftar Isi

1. [Masalah UMKM yang Diselesaikan](#1-masalah-umkm-yang-diselesaikan)
2. [Fitur Utama & Arsitektur Agentic](#2-fitur-utama--arsitektur-agentic)
3. [Tech Stack & Arsitektur Sistem](#3-tech-stack--arsitektur-sistem)
4. [Struktur Monorepo](#4-struktur-monorepo)
5. [Cara Setup & Instalasi Lokal](#5-cara-setup--instalasi-lokal)
6. [Konfigurasi Environment Variables](#6-konfigurasi-environment-variables)
7. [Cara Penggunaan](#7-cara-penggunaan)
8. [Ringkasan Endpoint API & Skema Database](#8-ringkasan-endpoint-api--skema-database)
9. [Panduan Deployment Produksi (Vercel + Supabase)](#9-panduan-deployment-produksi-vercel--supabase)
10. [Pengujian & Pemeriksaan Kualitas](#10-pengujian--pemeriksaan-kualitas)

---

## 1. Masalah UMKM yang Diselesaikan

Pemilik warung harian sering menghadapi empat hambatan operasional sekaligus:

1. **Tangan sibuk saat melayani pembeli:** pencatatan penjualan dan kasbon manual di buku sering terlewat atau menumpuk di akhir hari.
2. **Kasbon macet & tidak terpantau:** lupa siapa yang belum lunas, sudah lewat jatuh tempo berapa hari, dan sungkan merangkai pesan pengingat WhatsApp.
3. **Salah hitung stok & restock terlambat:** barang terlaris baru sadar habis saat pembeli datang, dan tidak punya acuan harga beli terakhir dari supplier.
4. **Risiko kesalahan otomatisasi:** asisten AI tanpa pengaman berisiko salah mencatat transaksi, membatalkan nota, menghapus produk, atau mengirim pesan WhatsApp ke pihak luar tanpa persetujuan pemilik.

Notara menyelesaikan semuanya melalui antarmuka **Progressive Web App (PWA) Voice-First** dengan pengamanan berlapis **Human-in-the-Loop (HITL)** dan **verifikasi PIN 6 digit** untuk aksi berisiko tinggi.

---

## 2. Fitur Utama & Arsitektur Agentic

### Voice-First & Full Hands-Free Pipeline (Indonesia-Ready)
- **Wake Word `"Hi Notara"` (`frontend/src/hooks/useWakeWord.js`, `frontend/src/lib/wakeWord.js`):** pelacakan frasa pemicu berkelanjutan berbasis Web Speech API dengan toleransi ejaan (*Levenshtein matching*). Mendukung sapaan murni (*"Hi Notara"*) maupun perintah langsung dalam satu tarikan napas (*"Hi Notara, catat Indomie Goreng laku 3"*), serta otomatis jeda saat aplikasi berbicara, merekam, atau tab berada di latar belakang.
- **Deteksi Hening Adaptif (`frontend/src/lib/silenceDetector.js`):** menggunakan Web Audio API untuk mengkalibrasi kebisingan sekitar dan menghentikan rekaman secara otomatis setelah pengguna selesai berbicara pada mode *hands-free*.
- **Live Speech Transcript & Voice Meter (`frontend/src/lib/liveTranscript.js`):** menampilkan pratinjau teks ucapan dan batang level audio secara real-time saat merekam.
- **Speech-to-Text (STT):** Groq Whisper (`whisper-large-v3-turbo`, `language: 'id'`) dengan *vocabulary prompt* dinamis dari katalog produk & alias warung aktif agar nama merek lokal (seperti Indomie, Aqua, Nabati, Bimoli) dikenali lebih akurat.
- **Text-to-Speech (TTS):** ElevenLabs (`eleven_flash_v2_5`, `language_code: 'id'` dengan retry aman tanpa `language_code` bila model kustom menolak parameter tersebut) + **auto-fallback mulus ke Web Speech API** (`window.speechSynthesis`) apabila API key tidak tersedia, kuota habis, atau preferensi toko disetel ke browser TTS.
- **Indonesian TTS Normalizer (`backend/src/utils/tts-normalizer.js`):** mengubah teks balasan khusus sebelum dikirim ke engine suara (tanpa mengubah tampilan chat di UI), mencakup:
  - Nominal Rupiah menjadi **terbilang penuh** (`Rp25.000` → `dua puluh lima ribu rupiah`, `Rp 154.500` → `seratus lima puluh empat ribu lima ratus rupiah`).
  - Persentase & desimal Indonesia (`19,3%` / `19.3%` → `sembilan belas koma tiga persen`).
  - Satuan & singkatan warung (`600ml` → `600 mililiter`, `1,5L` → `1 koma 5 liter`, `500gr` → `500 gram`, `1kg` → `1 kilogram`, `btl` → `botol`, `bks` → `bungkus`, `rtg` → `renceng`, `krt` → `karton`, `lsn` → `lusin`, `sct` → `saset`, `pcs` → `buah`, `ref.` → `referensi`, `WA` → `WhatsApp`, `OK` → `oke`).
  - Pembersihan simbol markdown, tanda titik tengah (`·`), dan tanda kurung agar pelafalan alami.

### Multi-Provider AI Agent, Auto-Fallback & HITL Tools (Vercel AI SDK v7)
- **Model Factory & Auto-Fallback (`backend/src/ai/model.js`, `backend/src/ai/jarvis.agent.js`):** mendukung pergantian provider cukup lewat `.env` (`AI_PROVIDER=groq|google|deepseek`), dengan provider default `groq` (`openai/gpt-oss-120b`). Jika `AI_FALLBACK_ENABLED=true` (default), sistem otomatis berpindah ke kandidat model cadangan di provider yang sama (mis. `GEMINI_FALLBACK_MODELS` / `GROQ_FALLBACK_MODELS`) lalu ke lintas provider lain yang API key-nya aktif, lengkap dengan mekanisme *cooldown* model dan *read-only fast path*.
- **5 Read Tools (eksekusi langsung tanpa kartu HITL):**
  1. `getDashboardSummary` — ringkasan omzet, kas masuk, laba, kasbon aktif, dan stok kritis hari ini.
  2. `searchProducts` — pencarian produk/alias/harga/stok (mendukung fuzzy matching `pg_trgm` serta filter produk tanpa supplier).
  3. `getLowStockAndRestock` — daftar stok habis vs stok menipis terurut berdasarkan kecepatan jual harian + rekomendasi supplier 3-tier.
  4. `getKasbonSummary` — ringkasan pelanggan kasbon aktif, lunas, dan jatuh tempo.
  5. `getSalesReport` — laporan penjualan, HPP, untung, margin, produk terlaris, dan *dead stock* per periode (`today`, `yesterday`, `7d`, `30d`).
- **15 Write Tools (14 aksi domain dengan kartu `pending_hitl` anti-duplikat kedaluwarsa 15 menit + `resolvePendingAction` untuk persetujuan/penolakan suara):**

| Tingkat Risiko | Tool | Metode Persetujuan |
|---|---|---|
| **Rendah (`low`)** | `recordSale`, `recordKasbonPayment` | Klik **Konfirmasi** atau ucapkan variasi setuju (*"OK"*, *"Oke oke"*, *"Ya lanjut"*, *"Oke simpan"*) |
| **Sedang (`medium`)** | `prepareStockOpname`, `prepareTransactionCorrection`, `draftPurchaseOrder`, `manageSupplier` (`create`/`update`), `manageProduct` (`create`/`update`), `manageCustomer` (`update`), `receivePurchaseOrder` (`po`/`direct`), `updateStoreSettings` (profil, `waMode`, TTS) | Klik **Konfirmasi** atau ucapkan variasi setuju (*mendukung **chained intent***, mis. *"Oke oke kirim WA nya ke supplier ya."*) |
| **Tinggi (`high`)** | `sendPurchaseOrderWA`, `sendKasbonReminderWA`, `deleteProduct`, `manageSupplier` (`delete`), `cancelTransaction` | **Wajib klik di layar + verifikasi PIN 6 digit** (tidak dapat disetujui lewat suara; ubah PIN juga diblokir dari suara) |

### Logika Domain Pintar, Keamanan & Pengalaman Pengguna
- **3-Tier Supplier Matching (`backend/src/services/restock.service.js`):**
  1. **Tier 1:** Supplier aktif dengan riwayat harga terakhir pada tabel `supplier_price_history`.
  2. **Tier 2:** `defaultSupplierId` aktif pada produk atau kecocokan kategori produk dengan `specialtyCategories` supplier.
  3. **Tier 3:** Belum ada supplier yang cocok (ditandai jelas agar pemilik memilih/menambahkan supplier).
- **Harga Referensi Dinamis:** setiap penerimaan barang / PO otomatis memperbarui riwayat harga supplier sehingga draf PO berikutnya memakai estimasi harga beli terbaru.
- **Out-of-Context Guardrail:** agen dibatasi khusus pada operasional warung dan menolak sopan permintaan di luar topik tanpa memanggil tool.
- **Simulasi WA Sandbox:** secara default `waMode` disetel ke `sandbox` sehingga seluruh pesan tagihan kasbon dan PO restock tersimpan di tabel `wa_sandbox_messages` dan dapat diinspeksi di halaman **Pengaturan** tanpa mengirim pesan sungguhan saat demo. Mode `real` (contoh Fonnte) juga didukung secara opsional.
- **Proteksi Autentikasi & Anti-Bot (`backend/src/middlewares/rateLimit.js`):** *rate limiting* berlapis berbasis IP dan identifier (termasuk normalisasi titik/`+alias` Gmail) untuk register/login/auth umum, dipasangkan dengan *anti-bot honeypot* di sisi frontend (`HoneypotField`) dan backend (`antiBotHoneypot`).
- **PWA, Mode Gelap & Panduan Interaktif:** dapat di-install ke layar utama HP/desktop (`vite-plugin-pwa`), mendukung tema Terang/Gelap (`ThemeContext`), halaman *Landing Page* interaktif (GSAP + Lenis), serta **Tutorial Penggunaan Interaktif** (`TutorialOverlay`) yang memandu seluruh 7 menu utama aplikasi.

---

## 3. Tech Stack & Arsitektur Sistem

```mermaid
flowchart LR
    U["Pemilik Warung<br/>(Mic / Wake Word 'Hi Notara' / Sentuh / PWA)"] --> FE["Frontend PWA<br/>React 19 + Vite 8 + Tailwind CSS v4<br/>(Vercel Static / SPA)"]
    FE -->|"REST + JWT + Multipart Audio<br/>(/api/* same-origin / proxy)"| BE["Backend API<br/>Express 5 (ESM) + Zod 4<br/>(Vercel Serverless api/index.js / Node)"]
    BE -->|"Whisper STT<br/>whisper-large-v3-turbo"| STT["Groq Whisper API"]
    BE -->|"Vercel AI SDK v7<br/>Model Factory + Auto-Fallback"| LLM["Groq / Google Gemini / DeepSeek"]
    LLM -->|"5 Read Tools /<br/>15 Write Tools (HITL + PIN)"| BE
    BE -->|"Normalizer Terbilang ID<br/>+ language_code: id"| TTS["ElevenLabs TTS<br/>(Fallback: Web Speech API)"]
    BE -->|"Drizzle ORM + pg.Pool<br/>(Auto SSL / Pooler-ready)"| DB["PostgreSQL + pg_trgm<br/>(Supabase / Lokal, 14 Tabel)"]
    BE -->|"Mode Sandbox / Real"| WA["WA Sandbox DB /<br/>WA Gateway (Fonnte)"]
```

### Rincian Tech Stack

| Layer | Teknologi & Library Utama | Peran |
|---|---|---|
| **Frontend Core** | React `19.3`, Vite `8.4`, React Router `7.18` | SPA cepat dengan *lazy-loaded routes* dan *code splitting* Rolldown |
| **Styling & UI** | Tailwind CSS `v4` (`@tailwindcss/vite`), Lucide React, `class-variance-authority`, `clsx`, `tailwind-merge` | Sistem desain responsif mobile-first dengan dukungan Dark/Light Mode |
| **Visualisasi & Animasi** | Recharts `3.11`, GSAP `3.15` (ScrollTrigger), Lenis `1.3` | Grafik omzet/laba interaktif di Laporan serta animasi halus pada Landing Page |
| **PWA & Voice Browser** | `vite-plugin-pwa` `2.0` (Workbox), Web Speech API, Web Audio API | Installable PWA, caching aset, Wake Word `"Hi Notara"`, Live Transcript, Silence Detection, dan fallback TTS |
| **HTTP & Auth Frontend** | Axios `1.22`, `@react-oauth/google` | Komunikasi REST `/api/*`, dukungan mode Mock lokal, dan Google OAuth 2.0 |
| **Backend API** | Node.js (ESM), Express `5.3`, Zod `4.6`, Multer `2.5`, CORS, `express-rate-limit` `8.7` | REST API modular, validasi skema ketat, upload audio multipart, dan proteksi brute-force/anti-bot |
| **Autentikasi & Keamanan** | `jsonwebtoken`, `bcryptjs`, `google-auth-library` | JWT session, hashing password & PIN 6 digit, verifikasi ID token Google |
| **Database & ORM** | PostgreSQL (`pg_trgm`), Drizzle ORM `0.45`, `drizzle-kit` `0.31`, `pg` `8.23` | 14 tabel relasional, *fuzzy search* nama produk, manajemen pooler Supabase/lokal |
| **AI & Voice Engine** | Vercel AI SDK v7 (`ai@7.1.4`), `@ai-sdk/groq`, `@ai-sdk/google`, `@ai-sdk/deepseek`, `groq-sdk`, ElevenLabs REST API | Orkestrasi *tool-calling* multi-provider dengan auto-fallback, Whisper STT, dan ElevenLabs TTS |
| **Tooling & Testing** | npm Workspaces, `concurrently`, `nodemon`, Oxlint `1.94`, Node.js built-in test runner (`node --test`) | Pengembangan monorepo paralel, linting cepat, dan pengujian unit/integrasi |
| **Deployment** | Vercel (1 Project Monorepo via `vercel.json` + `api/index.js`) + Supabase PostgreSQL | Hosting frontend statis & backend Express serverless dalam satu domain |

---

## 4. Struktur Monorepo

```text
WarungJarvis/
├── package.json                  # Root npm workspaces (frontend + backend) & script concurrently
├── vercel.json                   # Konfigurasi 1 Project Vercel (build frontend/dist + serverless /api/*)
├── api/
│   └── index.js                  # Entrypoint Vercel Serverless Function (mengimpor Express app)
├── frontend/                     # Aplikasi React + Vite + PWA
│   ├── vite.config.js            # Konfigurasi Vite, PWA manifest/workbox, chunking & dev proxy /api -> :5001
│   ├── .env.example              # Template environment variables frontend
│   ├── tests/                    # Unit test frontend (wakeWord, liveTranscript, tutorial)
│   └── src/
│       ├── App.jsx               # Routing publik (/landing, /privacy, /login, /register) & terproteksi
│       ├── pages/                # Landing, PrivacyPolicy, Login, Register, CompleteStoreSetup, Home, Products, Transactions, Restock, Reports, AgentHistory, Settings
│       ├── components/           # AppShell, HITLCard, PinModal6Digit, JarvisVoiceDrawer, TutorialOverlay, Landing components, Auth & UI primitives
│       ├── context/              # AuthContext, JarvisContext (Wake Word/STT/TTS), ThemeContext, TutorialContext
│       ├── hooks/                # useWakeWord, usePwaInstall, useTypewriter
│       ├── lib/                  # wakeWord, silenceDetector, liveTranscript, audioFeedback, tutorialPosition, utils
│       ├── data/                 # mockData.js & tutorialSteps.js
│       └── services/api.js       # Axios client (same-origin / VITE_API_BASE_URL & mode mock lokal)
├── backend/                      # Express 5 API
│   ├── drizzle.config.js         # Konfigurasi Drizzle Kit (auto SSL lokal vs remote/Supabase)
│   ├── .env.example              # Template environment variables backend
│   ├── tests/                    # Unit test backend (agent-voice-po, supabase-serverless)
│   └── src/
│       ├── index.js              # Entrypoint Express (trust proxy, CORS multi-origin + Vercel origins, graceful shutdown)
│       ├── ai/                   # Model factory + fallback, jarvis.agent.js, 5 read tools, 15 write tools, HITL & executor
│       ├── controllers/          # Controller REST API
│       ├── services/             # Logika bisnis (dashboard, product, transaction, kasbon, restock 3-tier, po, opname, report, voice, audit, settings)
│       ├── routes/               # Definisi endpoint Express
│       ├── middlewares/          # Verifikasi JWT, PIN 6 digit, rateLimit berlapis & antiBotHoneypot
│       ├── db/                   # Pool PostgreSQL (connection.js auto SSL), schema 14 tabel, init-extensions, seeder idempoten
│       └── utils/                # serializers.js & tts-normalizer.js
└── docs/
    └── PRD_WarungJarvis_v2.1.md  # Dokumen spesifikasi kebutuhan produk
```

---

## 5. Cara Setup & Instalasi Lokal

### Prasyarat
- **Node.js** `>= 20` (disarankan LTS) dan **npm** `>= 10`.
- **PostgreSQL** `>= 15` lokal (atau database **Supabase PostgreSQL**) dengan dukungan ekstensi `pg_trgm`.
- **API Key minimal:** **Groq API Key** (untuk AI Agent default + Groq Whisper STT).
  - **ElevenLabs** & **Google OAuth** bersifat opsional: TTS otomatis fallback ke Web Speech API browser, dan login email/akun demo tetap berjalan tanpa Google OAuth.
  - **Mode UI-Only (Tanpa Backend/DB):** jika hanya ingin mencoba antarmuka frontend, Anda dapat mengatur `VITE_USE_MOCK=true` di `frontend/.env` lalu menjalankan `npm run dev:fe`.

> **Catatan Port Backend `5001` (Penting untuk macOS):**  
> Backend berjalan di port default `5001` (bukan `5000`) agar tidak bentrok dengan layanan **AirPlay Receiver** di macOS. Vite dev server (`5173`) sudah dikonfigurasi mem-proxy seluruh request `/api` ke `http://localhost:5001`.

### Langkah 1 — Clone Repository & Install Dependencies
```bash
git clone <url-repo-notara>
cd WarungJarvis
npm install
```
Perintah `npm install` di root otomatis memasang seluruh dependensi untuk workspace `frontend` dan `backend`.

### Langkah 2 — Siapkan Database PostgreSQL

Pilih salah satu opsi berikut sesuai sistem operasi atau preferensi Anda:

- **macOS (DBngin atau Homebrew):**
  - **DBngin:** buat & jalankan instance PostgreSQL lokal, lalu buat database `warung_jarvis` (via TablePlus atau `createdb`).
  - **Homebrew:**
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
  - Install PostgreSQL via installer resmi (EDB) atau Docker Desktop, lalu buat database lewat **pgAdmin** atau `psql`:
    ```sql
    CREATE DATABASE warung_jarvis;
    ```
- **Cloud (Supabase):**
  - Buat project di Supabase, salin connection string **Session Pooler (port `5432`)** untuk setup/migrasi dan **Transaction Pooler (port `6543`)** untuk runtime serverless.

### Langkah 3 — Salin & Isi File Environment Variables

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

Buka `backend/.env` dan isi minimal `DATABASE_URL`, `JWT_SECRET`, serta `GROQ_API_KEY` (lihat tabel lengkap di [Bagian 6](#6-konfigurasi-environment-variables)).  
Pada `frontend/.env`, pastikan `VITE_USE_MOCK=false` dan biarkan `VITE_API_BASE_URL=` kosong agar request lokal diteruskan lewat Vite proxy.

### Langkah 4 — Aktifkan Ekstensi `pg_trgm`, Push Skema & Seed Data Demo
```bash
npm run db:setup --workspace=backend
```
Perintah ini menjalankan secara berurutan:
1. `node src/db/init-extensions.js` (`CREATE EXTENSION IF NOT EXISTS pg_trgm`)
2. `drizzle-kit push --force` (membuat 14 tabel relasional)
3. `node src/db/seed.js` (mengisi data demo **Warung Berkah Jaya** secara **idempoten**, aman dijalankan berulang)

> **Tips:** Anda juga bisa menginspeksi data database secara visual menggunakan Drizzle Studio:
> ```bash
> npm run db:studio --workspace=backend
> ```

### Langkah 5 — Jalankan Aplikasi (Backend + Frontend)
```bash
npm run dev
```
- **Frontend PWA:** `http://localhost:5173`
- **Backend API:** `http://localhost:5001`
- **Health Check:** `http://localhost:5001/api/health` → `{ "status": "ok", "database": "connected", "service": "Notara Backend", ... }`

Untuk menjalankan secara terpisah:
```bash
npm run dev:be   # Backend nodemon (:5001)
npm run dev:fe   # Frontend Vite (:5173)
```

---

## 6. Konfigurasi Environment Variables

### Backend (`backend/.env`)

| Variabel | Wajib | Default / Contoh | Keterangan |
|---|---|---|---|
| `PORT` | Tidak | `5001` | Port HTTP Express saat dijalankan secara lokal / VPS |
| `NODE_ENV` | Produksi | `production` | Mengaktifkan listen di `0.0.0.0` saat non-Vercel |
| `FRONTEND_URL` | Ya | `http://localhost:5173` | Origin CORS yang diizinkan; pisahkan koma untuk multi-origin (domain Vercel otomatis diizinkan via `VERCEL_URL`) |
| `DATABASE_URL` | Ya | `postgresql://user:password@localhost:5432/warung_jarvis` | Connection string PostgreSQL (lokal, Supabase Session Pooler `:5432` untuk migrasi, atau Transaction Pooler `:6543` untuk runtime) |
| `PG_POOL_MAX` | Opsional | `3` | Batas maksimum koneksi `pg.Pool` per instance (default `3`, optimal untuk serverless) |
| `PGSSLMODE` | Opsional | *(otomatis)* | Host lokal non-SSL; host remote otomatis `ssl: { rejectUnauthorized: false }`. Set `disable` atau `verify-full` bila perlu override |
| `JWT_SECRET` | Ya | *(string acak panjang)* | Secret untuk signing token autentikasi JWT |
| `GOOGLE_CLIENT_ID` | Opsional | `*.apps.googleusercontent.com` | Verifikasi ID token Google OAuth di server |
| `AI_PROVIDER` | Ya | `groq` | Provider AI utama: `groq`, `google`, atau `deepseek` |
| `GROQ_API_KEY` | Ya* | `gsk_...` | Dipakai untuk AI Agent (saat `AI_PROVIDER=groq` / fallback) **dan** Groq Whisper STT |
| `GROQ_CHAT_MODEL` | Tidak | `openai/gpt-oss-120b` | Model chat default untuk provider `groq` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Opsional | — | Wajib jika `AI_PROVIDER=google` (atau untuk mengaktifkan fallback ke Gemini) |
| `GEMINI_MODEL` | Tidak | `gemini-3.5-flash-lite` | Model chat default untuk provider `google` |
| `DEEPSEEK_API_KEY` | Opsional | `sk-...` | Wajib jika `AI_PROVIDER=deepseek` (atau untuk fallback ke DeepSeek) |
| `DEEPSEEK_MODEL` | Tidak | `deepseek-chat` | Model chat default untuk provider `deepseek` |
| `AI_FALLBACK_ENABLED` | Opsional | `true` | Set `false` untuk mematikan perpindahan otomatis ke model/provider cadangan |
| `GEMINI_FALLBACK_MODELS` | Opsional | `gemini-3.5-flash-lite,gemini-2.5-flash,gemini-2.5-flash-lite,gemini-3-flash-preview` | Urutan fallback model sesama Google Gemini (dipisah koma) |
| `GROQ_FALLBACK_MODELS` | Opsional | `openai/gpt-oss-120b,openai/gpt-oss-20b` | Urutan fallback model sesama Groq (dipisah koma) |
| `ELEVENLABS_API_KEY` | Opsional | `sk_...` | Jika kosong/error/kuota habis, TTS otomatis fallback ke Web Speech API |
| `ELEVENLABS_VOICE_ID` | Opsional | `21m00Tcm4TlvDq8ikWAM` | ID suara ElevenLabs |
| `ELEVENLABS_MODEL_ID` | Tidak | `eleven_flash_v2_5` | Model ElevenLabs (mendukung `language_code: 'id'`) |
| `WA_GATEWAY_URL` | Opsional | `https://api.fonnte.com/send` | Endpoint WA Gateway jika mode `real` diaktifkan di Pengaturan |
| `WA_GATEWAY_TOKEN` | Opsional | — | Token autentikasi WA Gateway mode `real` |

### Frontend (`frontend/.env`)

| Variabel | Wajib | Default / Contoh | Keterangan |
|---|---|---|---|
| `VITE_USE_MOCK` | Ya | `false` | `false` untuk terhubung ke Express API, `true` untuk mencoba UI dengan data contoh lokal tanpa backend |
| `VITE_API_BASE_URL` | Opsional | *(kosong)* | Kosongkan saat dev lokal (lewat Vite proxy) dan saat deploy **1 Project Vercel gabungan** (same-origin `/api/*`). Isi domain backend tanpa trailing slash hanya jika backend di-deploy di domain terpisah |
| `VITE_GOOGLE_CLIENT_ID` | Opsional | `*.apps.googleusercontent.com` | Client ID Google OAuth untuk tombol Masuk/Daftar dengan Google |

---

## 7. Cara Penggunaan

### A. Masuk ke Aplikasi (Akun Demo atau Daftar Baru)

Saat pertama kali membuka `http://localhost:5173`, pengunjung akan melihat **Landing Page** Notara. Klik **Coba Demo** atau **Masuk** untuk menuju halaman autentikasi:

- **Akun Demo Siap Pakai (Warung Berkah Jaya):**
  - Klik tombol **Masuk Akun Demo** langsung di halaman login, atau masuk manual dengan:
  - **Email:** `budi@warungberkah.id`
  - **Password:** `password123`
  - **PIN Aksi Berisiko Tinggi (6 digit):** `123456`
- **Daftar Akun Baru:** buat akun dengan email & password (atau Google OAuth), lalu lengkapi profil warung dan PIN 6 digit pada halaman **Lengkapi Toko** (`/lengkapi-toko`).

### B. Navigasi 7 Menu Utama Aplikasi

1. **Beranda (`/`):** ringkasan omzet, untung bersih, total kasbon aktif, stok menipis, kartu perintah suara AI Notara, sakelar mode siaga **"Hi Notara"**, peringatan proaktif (restock & kasbon jatuh tempo), serta 5 transaksi terbaru dengan tombol koreksi cepat.
2. **Produk & Stok (`/produk`):** terdiri dari 3 tab — **Katalog Produk** (cari via nama/alias, tambah manual atau via suara), **Supplier** (daftar kontak WA & kategori spesialisasi), dan **Stok Opname** (penyesuaian stok fisik rak vs sistem).
3. **Transaksi & Kasbon (`/transaksi`):** daftar transaksi penjualan tunai/kasbon, koreksi nota, pembatalan nota (butuh PIN), serta manajemen piutang kasbon pelanggan (catat cicilan/pelunasan & kirim pengingat WA).
4. **Restock & PO (`/restock`):** rekomendasi restock otomatis berbasis kecepatan jual & 3-tier supplier matching, pembuatan draf PO, kirim PO ke WA supplier (butuh PIN), terima barang dari PO, dan *direct receive* (beli langsung tanpa PO).
5. **Laporan (`/laporan`):** grafik omzet & estimasi laba (Recharts), margin keuntungan, produk terlaris, dan daftar *dead stock* per rentang waktu (`Hari Ini`, `Kemarin`, `7 Hari`, `30 Hari`).
6. **Riwayat Agen (`/riwayat-agen`):** jejak audit lengkap (*audit trail*) semua perintah suara/teks ke AI Notara beserta status persetujuan kartu HITL dan perubahan data sebelum/sesudah.
7. **Pengaturan (`/pengaturan`):** ubah profil warung, ganti PIN 6 digit, pilih mode WhatsApp (`Sandbox` vs `Real`), inspeksi kotak keluar **WA Sandbox**, atur preferensi suara TTS (`ElevenLabs` / `Browser Web Speech` & auto-play), aktifkan **Tutorial Penggunaan Interaktif**, atau **Reset Data Demo** (dilindungi PIN `123456`).

### C. Menggunakan Asisten Suara (Tekan Mic atau Hands-Free `"Hi Notara"`)

Ada tiga cara memberi perintah ke Notara:
1. **Tekan Tombol Mikrofon Oranye:** tersedia di Beranda dan tombol melayang di setiap halaman. Ucapkan perintah Anda, lalu tekan berhenti (atau tunggu deteksi hening otomatis) untuk diproses.
2. **Mode Siaga Hands-Free `"Hi Notara"`:** aktifkan sakelar **"Hi Notara"** di Beranda. Saat tangan sibuk, cukup ucapkan:
   - *"Hi Notara"* → laci suara terbuka dan siap mendengar perintah berikutnya, **atau**
   - *"Hi Notara, catat Aqua 600ml laku 5 botol"* → langsung memproses perintah dalam satu ucapan.
3. **Ketik Perintah Teks:** buka laci asisten Notara lalu ketik perintah bila sedang berada di tempat ramai atau tanpa mikrofon.

### D. Mekanisme Persetujuan HITL & PIN 6 Digit

Setiap kali AI mendeteksi perintah yang **mengubah data**, Notara tidak langsung mengeksekusi secara sepihak, melainkan memunculkan **Kartu Konfirmasi (HITL)** yang berlaku 15 menit:
- **Risiko Rendah & Sedang:** periksa ringkasan pada kartu, lalu klik **Konfirmasi** atau ucapkan *"OK"* / *"Oke simpan"*. Anda juga bisa menyambung perintah berikutnya (*chained intent*), mis. *"Oke simpan, sekalian kirim WA ke supplier ya"*.
- **Risiko Tinggi:** wajib klik tombol di layar dan memasukkan **PIN 6 digit** (`123456` untuk akun demo). Konfirmasi suara sengaja diblokir untuk keamanan.

### E. Contoh Perintah untuk Mencoba Semua Fitur

1. **Read-Only (langsung dijawab tanpa kartu HITL):**
   - *"Berapa omzet dan untung hari ini?"*
   - *"Siapa saja yang punya kasbon aktif dan sudah lewat jatuh tempo?"*
   - *"Barang apa yang stoknya habis atau menipis dan perlu restock?"*
   - *"Laporan penjualan 7 hari terakhir dan produk paling laris."*
2. **Write — Risiko Rendah (HITL konfirmasi klik/suara):**
   - *"Catat penjualan tunai Indomie Goreng 3 bungkus dan Aqua 600ml 2 botol."*
   - *"Bu Siti beli Bimoli 1 liter 1 pouch, masuk kasbon."*
   - *"Bu Siti bayar kasbon Rp20.000."*
3. **Write — Risiko Sedang (HITL konfirmasi klik/suara):**
   - *"Tambah produk baru Teh Botol Sosro harga modal 3.200 harga jual 4.500 stok 24 botol."*
   - *"Stok fisik Aqua 600ml setelah dihitung tinggal 15 botol."*
   - *"Buatkan draf pesanan restock untuk barang yang stoknya menipis."*
4. **Write — Risiko Tinggi (Wajib klik + PIN `123456`):**
   - *"Kirim pengingat WhatsApp kasbon ke Bu Siti."* *(tersimpan aman di WA Sandbox)*
   - *"Kirim PO restock terbaru ke WhatsApp supplier."* *(tersimpan aman di WA Sandbox)*
   - *"Batalkan transaksi terakhir karena salah input."*
5. **Uji Guardrail Out-of-Context:**
   - *"Buatkan saya kode Python untuk sorting array."* → ditolak sopan oleh Notara tanpa memanggil tool apa pun.

---

## 8. Ringkasan Endpoint API & Skema Database

### Endpoint API (`/api/*`)

| Modul | Prefix | Endpoint Utama |
|---|---|---|
| **Health** | `/api/health` | `GET /` (status server & konektivitas database) |
| **Auth** | `/api/auth` | `POST /register` *(rate-limit + honeypot)*, `POST /login` *(rate-limit + honeypot)*, `POST /google`, `POST /demo`, `POST /complete-onboarding`, `GET /me` |
| **Demo** | `/api/demo` | `POST /reset` *(PIN)* |
| **Dashboard & Laporan** | `/api/dashboard`, `/api/reports` | `GET /dashboard/summary`, `GET /reports` |
| **Produk & Opname** | `/api/products`, `/api/stock-opname` | `GET /`, `GET /similar`, `POST /`, `PATCH /:id`, `DELETE /:id` *(PIN)*, `GET/POST /stock-opname` |
| **Supplier** | `/api/suppliers` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` *(PIN)* |
| **Transaksi** | `/api/transactions` | `GET /`, `POST /`, `PATCH /:id/correct`, `POST /:id/cancel` *(PIN)* |
| **Kasbon & Pelanggan** | `/api/kasbon`, `/api/customers` | `GET /kasbon`, `POST /kasbon/:customerId/payments`, `POST /kasbon/:customerId/remind`, `PATCH /customers/:id` |
| **Restock & PO** | `/api/restock`, `/api/purchase-orders` | `GET /restock/recommendations`, `GET/POST /purchase-orders`, `PATCH /:id`, `POST /:id/send` *(PIN)*, `POST /:id/receive`, `POST /direct-receive`, `POST /:id/cancel` |
| **AI Agent** | `/api/agent` | `POST /chat`, `GET /pending`, `POST /actions/:id/approve`, `POST /actions/:id/reject` |
| **Voice** | `/api/voice` | `POST /transcribe` *(multipart `audio`)*, `POST /tts` *(mengembalikan `audio/mpeg` atau JSON fallback `webspeech`)* |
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

## 9. Panduan Deployment Produksi (Vercel + Supabase)

Repository ini sudah dikonfigurasi untuk deployment **1 Project Vercel gabungan** (Frontend PWA statis + Backend Express Serverless pada domain yang sama) dengan **Supabase PostgreSQL**.

### A. Siapkan Database di Supabase
1. Buat project baru di [Supabase](https://supabase.com).
2. Dari menu **Connect** di dashboard Supabase, ambil dua jenis connection string:
   - **Session Pooler (port `5432`)** — digunakan sekali dari terminal lokal untuk setup ekstensi, push skema, dan seed data:
     ```bash
     DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" npm run db:setup --workspace=backend
     ```
   - **Transaction Pooler (port `6543`)** — digunakan pada Environment Variable `DATABASE_URL` di Vercel agar tahan beban koneksi serverless.
3. Koneksi SSL remote otomatis diatur oleh `backend/src/db/connection.js` (termasuk membersihkan `?sslmode=require` agar tidak memicu `SELF_SIGNED_CERT_IN_CHAIN` pada `pg` v8.23+).

### B. Deploy 1 Project Monorepo di Vercel
1. Import repository GitHub ini di [Vercel](https://vercel.com) dengan **Root Directory** di root repo (`./`).
2. Root `vercel.json` otomatis mengatur:
   - `buildCommand`: `npm run build --workspace=frontend`
   - `outputDirectory`: `frontend/dist`
   - `api/index.js` sebagai Serverless Function (`maxDuration: 60`) untuk seluruh rute `/api/(.*)`
   - Rewrite SPA `/((?!api/).*)` → `/index.html`
3. Tambahkan **Environment Variables** pada project Vercel:
   - **Database & Server:**
     - `DATABASE_URL` = *(Supabase Transaction Pooler port `6543`)*
     - `PG_POOL_MAX` = `3`
     - `JWT_SECRET` = *(string acak minimal 32 karakter)*
     - `FRONTEND_URL` = `https://<domain-vercel-anda>.vercel.app`
   - **AI & Voice:**
     - `AI_PROVIDER` = `groq` *(atau `google` / `deepseek`)*
     - `GROQ_API_KEY`, `GROQ_CHAT_MODEL=openai/gpt-oss-120b`
     - Opsional fallback & TTS: `GOOGLE_GENERATIVE_AI_API_KEY`, `DEEPSEEK_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID=eleven_flash_v2_5`
   - **Frontend & OAuth:**
     - `VITE_USE_MOCK` = `false`
     - `VITE_API_BASE_URL` = *(kosongkan agar same-origin `/api/*`)*
     - Opsional: `GOOGLE_CLIENT_ID` & `VITE_GOOGLE_CLIENT_ID` (daftarkan domain Vercel pada *Authorized JavaScript Origins* di Google Cloud Console)
4. Klik **Deploy**, lalu verifikasi endpoint `https://<domain-vercel-anda>.vercel.app/api/health`.

> **Opsi Backend Terpisah (Railway / VPS):** jika ingin men-deploy `backend/` secara terpisah (mis. di Railway dengan `npm start`), atur `VITE_API_BASE_URL=https://<domain-backend-anda>` pada frontend dan daftarkan domain frontend pada `FRONTEND_URL` di backend.

---

## 10. Pengujian & Pemeriksaan Kualitas

Jalankan rangkaian unit test, linter, dan build produksi untuk memverifikasi kondisi codebase:

```bash
# Unit test backend (AI agent, TTS normalizer, PO, & koneksi Supabase serverless)
node --test backend/tests/*.test.mjs

# Unit test frontend (Wake Word "Hi Notara", Live Transcript, & Tutorial)
node --test frontend/tests/*.test.mjs

# Linting & build produksi frontend
npm run lint --workspace=frontend
npm run build --workspace=frontend
```

> Proyek ini dikembangkan untuk **Tech League 2026**. Dokumentasi spesifikasi produk lengkap tersedia di [`docs/PRD_WarungJarvis_v2.1.md`](docs/PRD_WarungJarvis_v2.1.md).

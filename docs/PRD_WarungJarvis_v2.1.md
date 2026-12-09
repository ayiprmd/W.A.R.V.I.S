# Product Requirements Document (PRD) — Warung Jarvis

**Versi:** 2.1 (Final — Lengkap: Fondasi, Komponen Global, Halaman 1–8 + Penyempurnaan Alur End-to-End Antar Fitur)

**Target Kompetisi:** Tech League 2026 — Software Development Competition (GDG on Campus IPB University)

**Tema:** *Agentic Era: Human-AI Collaboration in the Digital Economy*
**Catatan Revisi 2.1:** Struktur bagian dan penomoran halaman dari v2.0 tidak diubah. Seluruh penambahan/perbaikan ditandai **[v2.1]** agar mudah ditinjau. Fokus revisi: (1) menutup alur yang sebelumnya berhenti di tengah (nomor WA pelanggan, barang masuk tanpa PO, penerimaan parsial, restock tanpa supplier cocok, koreksi pelunasan kasbon, kegagalan kirim WA, lupa PIN/sandi); (2) melengkapi mekanisme HITL (tolak, gagal, kedaluwarsa, PIN salah, metode persetujuan, persetujuan tertunda); (3) mendaftarkan *tool* suara yang sebelumnya disebut tetapi belum terdefinisi; (4) menyeragamkan definisi metrik, satuan produk, dan pencatatan audit.

## 1. Ringkasan Produk & Prinsip Desain Utama

**Warung Jarvis** adalah aplikasi web *voice-first AI Agent* bagi pemilik warung UMKM, warung sembako, dan toko kelontong kecil untuk mengelola penjualan, stok, kasbon, penagihan, dan pemesanan ke supplier cukup dengan berbicara—dengan kendali persetujuan manusia (*Human-in-the-Loop*) berjenjang berdasarkan tingkat risiko.

### Prinsip Desain Wajib: Mobile-First Progressive Web App (PWA)

* **Dirancang Utama untuk Layar HP (360px–430px):** Seluruh tata letak, navigasi, dan ukuran tombol wajib dirancang *mobile-first* agar pemilik UMKM dapat mengelola toko langsung dari smartphone dengan satu tangan saat melayani pembeli, tanpa perlu membuka laptop. Tampilan tablet/desktop merupakan perluasan responsif dari tata letak mobile.
* **Progressive Web App (PWA):** Menggunakan `vite-plugin-pwa` dengan `manifest.json` (ikon aplikasi, nama "Warung Jarvis", mode tampilan `standalone`) dan *Service Worker* agar pemilik warung bisa memasangnya (*Add to Home Screen*) layaknya aplikasi native, serta menampilkan layar status yang jelas jika koneksi internet terputus.
* **Ergonomi Satu Tangan (*Thumb-Zone*):** Aksi paling sering digunakan—yaitu tombol bicara **Jarvis (Push-to-Talk / Tap-to-Talk)** dan navigasi utama—wajib berada di area bawah layar (*bottom navigation / floating dock*) dengan ukuran *touch target* minimal `48x48 px`.

### Arsitektur Teknis Singkat (Monorepo)

* **Struktur Repositori:** Satu repositori publik (Monorepo) berisi folder `/frontend` dan `/backend`.
* **Frontend:** **React JS (Vite)**, React Router, Tailwind CSS, shadcn/ui, `vite-plugin-pwa`, TanStack Query (untuk sinkronisasi data & *auto-refetch*), dan `@ai-sdk/react`.
* **Backend:** **Express.js (Node.js)** dengan validasi kontrak request/response menggunakan **Zod**, autentikasi **JWT + Google OAuth 2.0**, CORS terkonfigurasi, serta seluruh *API key* (AI, Database, WhatsApp) tersimpan aman hanya di sisi server.
* **AI Agent Pipeline (Telinga → Otak → Mulut):**
  1. **STT (Telinga):** Groq Whisper (`whisper-large-v3-turbo`) untuk mengubah rekaman audio menjadi teks Bahasa Indonesia kasual + istilah produk warung.
  2. **LLM & Tool Calling (Otak):** DeepSeek-V4.1-Flash (`deepseek-flash`) via **Vercel AI SDK** (`ai` + `@ai-sdk/deepseek`), dilengkapi mekanisme `needsApproval` untuk gerbang HITL.
  3. **TTS (Mulut):** ElevenLabs (Flash v2.5 Free Tier) untuk membacakan teks ringkasan dari DeepSeek, dengan *auto-fallback* ke **Web Speech API (`window.speechSynthesis` `id-ID`)** bila kuota habis atau API *timeout*.
* **Database:** **PostgreSQL** (standar, bebas *vendor lock-in*) dengan **Drizzle ORM** untuk transaksi atomik (*all-or-nothing*), isolasi data ketat per `store_id` di lapisan backend, serta ekstensi `pg_trgm` untuk *fuzzy matching* nama produk.
* **Integrasi WhatsApp:** REST API Gateway (Fonnte/Wablas atau WhatsApp Cloud API) dengan mode **Simulasi Inbox WA (Sandbox)** dan **Real WhatsApp** untuk keperluan pengujian juri.

## 2. Role & Hak Akses

| Role | Deskripsi | Hak Akses Utama |
| ----- | ----- | ----- |
| **Guest (Belum Login)** | Pengunjung atau juri yang baru membuka tautan aplikasi | Hanya dapat mengakses Halaman 1 (`/login`, `/register`) dan tombol instan **"Masuk Mode Demo"**. Semua rute operasional dan API data toko diblokir (`401 Unauthorized`). |
| **Pemilik Warung (Owner)** | Pengguna terdaftar pemilik akun toko (via Email/Password atau Google OAuth) | Akses penuh (CRUD) hanya terhadap data tokonya sendiri (terisolasi per `store_id`), menggunakan seluruh fitur suara/teks Jarvis, menyetujui aksi risiko rendah/sedang/tinggi (termasuk validasi PIN), melihat laporan & riwayat agen, serta mengatur profil dan integrasi WA toko. |
| **Demo User (Mode Sandbox)** | Juri atau penguji yang masuk lewat tombol Demo Mode | Hak akses operasional penuh setara **Pemilik Warung** pada sesi data contoh (*dummy*) terisolasi. Mendapat tambahan kontrol **"Reset Demo Data"** dan pengaturan mode simulasi/kirim WhatsApp uji coba. |

## 3. Peta Halaman (Sitemap)

1. **Komponen Global (Persistent App Shell & Jarvis Voice Dock)** — *(Selesai di Bagian 4)*
2. **Halaman 1 — Autentikasi & Akses Demo (`/login`, `/register`)** — *(Selesai di Bagian 5)*
3. **Halaman 2 — Beranda & Pusat Komando Jarvis (`/`)** — *(Selesai di Bagian 6)*
4. **Halaman 3 — Produk, Supplier & Stok Opname (`/produk`)** — *(Selesai di Bagian 7)*
5. **Halaman 4 — Riwayat Transaksi & Kasbon (`/transaksi`)** — *(Selesai di Bagian 8)*
6. **Halaman 5 — Restock Proaktif & Pesanan Supplier (`/restock`)** — *(Selesai di Bagian 9)*
7. **Halaman 6 — Laporan & Analitik (`/laporan`)** — *(Selesai di Bagian 10)*
8. **Halaman 7 — Riwayat Aktivitas Agen / Audit Trail (`/riwayat-agen`)** — *(Selesai di Bagian 11)*
9. **Halaman 8 — Pengaturan Toko & Integrasi (`/pengaturan`)** — *(Selesai di Bagian 12)*

## 4. Spesifikasi Detail — Komponen Global (Persistent App Shell)

**Tujuan:** Menjadi kerangka tetap yang membungkus seluruh halaman operasional (Halaman 2 sampai Halaman 8) agar pemilik warung bisa berpindah menu dengan satu ibu jari dan langsung memanggil **Jarvis** (suara atau teks) kapan saja tanpa harus kembali ke Beranda.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Tidak ditampilkan di Halaman 1 `/login` & `/register`).

### 4.1 Daftar Komponen UI

* **A. Komponen Top Bar & Status Toko:** Komponen header tipis di bagian atas layar yang menampilkan nama warung aktif (ditarik dari sesi/tabel `stores`), indikator status koneksi internet (*online/offline*), tombol lonceng notifikasi proaktif dengan *badge* jumlah peringatan aktif (stok menipis & kasbon lewat jatuh tempo), serta ikon pintas **Pengaturan (Gear)** menuju `/pengaturan`.
* **B. Komponen Banner Demo Mode (Kondisional):** Komponen pita tipis tepat di bawah Top Bar yang **hanya muncul** jika role pengguna adalah `Demo User`. Menampilkan label `"Mode Demo Aktif (Data Contoh)"` beserta tombol pintas **"Reset Demo"** agar juri bisa mengembalikan data warung ke kondisi awal kapan saja.
* **C. Komponen Bottom Navigation Bar (Mobile `< 768px`) / Sidebar (Desktop `>= 768px`):**
  * **Tampilan Mobile (5 Slot Tetap):** Menggunakan tata letak ergonomis 5 slot sejajar (`Beranda` | `Transaksi` | `Tombol Mic Jarvis` | `Produk` | `Lainnya`):
    * **Slot 1 — Beranda (`/`)**
    * **Slot 2 — Transaksi (`/transaksi`)**, menampilkan *badge* kecil jika ada kasbon jatuh tempo.
    * **Slot 3 (Tengah) — Komponen D (Tombol Mic Jarvis FAB)** yang menonjol ke atas di tengah bar.
    * **Slot 4 — Produk (`/produk`)**
    * **Slot 5 — Lainnya**, menampilkan *dot* indikator merah jika ada peringatan restock. Saat ditekan, membuka **Bottom Sheet Menu Lainnya** berisi 4 kartu menu besar yang mudah ditekan ibu jari: **Restock & PO (`/restock`)** *(dengan badge jumlah stok menipis)*, **Laporan & Analitik (`/laporan`)**, **Riwayat Aktivitas Agen (`/riwayat-agen`)**, dan **Pengaturan Toko (`/pengaturan`)**.
  * **Tampilan Desktop (`>= 768px`):** *Bottom Navigation Bar* disembunyikan dan diganti **Sidebar Kiri** yang langsung menampilkan seluruh 7 halaman secara sejajar tanpa menu `Lainnya`, sementara tombol Mic Jarvis bergeser menjadi *floating button* di pojok kanan bawah layar.
* **D. Komponen Tombol Pemicu Jarvis (Floating Mic Button):** Komponen tombol bulat besar (`56x56 px`) di slot tengah *Bottom Navigation* (mobile) atau pojok kanan bawah (desktop). **Tidak memindahkan halaman**, melainkan langsung membuka/mengaktifkan interaksi suara. Memiliki 4 *state* visual yang jelas: **Idle** (ikon mikrofon statis), **Listening** (animasi gelombang suara merah saat merekam), **Processing** (animasi *spinner* saat dikirim ke Groq Whisper & DeepSeek), dan **Speaking** (animasi equalizer saat ElevenLabs/TTS membacakan jawaban).
* **E. Komponen Jarvis Interaction Drawer (Bottom Sheet):** Komponen panel geser dari bawah layar yang terbuka saat pengguna berinteraksi dengan Jarvis. Di dalamnya memuat:
  * **E1. Area Transkrip & Balasan Agen:** Menampilkan teks hasil tangkapan suara pengguna (dari Groq Whisper) dan teks jawaban singkat dari DeepSeek.
  * **E2. Kartu Persetujuan HITL Dinamis (Approval Card):** Kartu interaktif yang muncul otomatis ketika DeepSeek memanggil *tool* yang membutuhkan konfirmasi. Tampilannya menyesuaikan tingkat risiko:
    * *Risiko Rendah* (catat penjualan/kasbon/tambah produk/pelunasan): Menampilkan ringkasan item + total harga + tombol cepat **"OK / Simpan"**, **"Edit"**, **"Batal"** (bisa juga dikonfirmasi lewat ucapan `"OK"`).
    * *Risiko Sedang* (koreksi/pembatalan transaksi, penyesuaian stok opname): Menampilkan perbandingan data sebelum & sesudah beserta dampak ke stok/keuangan + tombol **"Konfirmasi Perubahan"** dan **"Batal"**.
    * *Risiko Tinggi* (kirim WA ke supplier/pelanggan, buat PO, hapus data): Menampilkan draf pesan/pesanan + alasan agen + kolom input **PIN 6 digit** + tombol **"Approve & Eksekusi"** dan **"Tolak"**.
    * **[v2.1] Siklus Status Kartu E2:** `Menunggu` → `Berhasil Dieksekusi` / `Ditolak` / `Gagal` / `Kedaluwarsa` (15 menit tanpa tindakan). Pada status `Gagal`, kartu menampilkan alasan singkat dan tombol **"Coba Lagi"** serta **"Tutup"**. Tombol **"Edit"** pada Risiko Rendah membuka mode ubah item/jumlah/nominal langsung di kartu; hasil ubahan dikirim sebagai `editedArgs`.
    * **[v2.1] Antrean Persetujuan:** Bila satu perintah menghasilkan lebih dari satu kartu (misal beberapa PO ke supplier berbeda), kartu tampil berurutan sebagai *carousel* "1/N" dengan tombol **"Approve Semua (N)"** yang meminta **satu kali** input PIN untuk seluruh kartu Risiko Tinggi dalam antrean yang sama. Kartu tetap dapat disetujui/ditolak satu per satu.
  * **E3. Input Teks Cadangan (Fallback Input):** Kolom ketik perintah + tombol kirim di bagian bawah drawer. Selalu tersedia jika warung sedang bising atau mikrofon bermasalah, dan otomatis disorot dengan pesan saran apabila STT gagal menangkap suara 2 kali berturut-turut.
  * **E4. Pemutar Audio TTS & Tombol Mute/Stop:** Komponen kontrol audio kecil di pojok drawer untuk menghentikan suara Jarvis yang sedang berbicara atau mengaktifkan mode senyap (*mute*).
* **F. Komponen Drawer Notifikasi Proaktif:** Komponen panel daftar peringatan yang terbuka saat lonceng di Komponen A ditekan. Menampilkan kartu peringatan stok hampir habis (dari perhitungan kecepatan jual) dan kartu kasbon lewat jatuh tempo, masing-masing dilengkapi tombol aksi cepat (misal: **"Urus Restock"** atau **"Tagih WA"**, label diseragamkan dengan kartu kasbon di Beranda). **[v2.1]** Setiap kartu juga memiliki tombol kecil **"Nanti"** untuk menunda kartu tersebut selama 24 jam.
* **G. Komponen Toast Feedback & Offline Guard:** Komponen notifikasi melayang singkat di bagian atas layar untuk memberi tahu hasil aksi (berhasil tersimpan, gagal koneksi, atau mode fallback suara aktif).

### 4.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Perintah Suara hingga Eksekusi Aksi & HITL

1. **Aksi di Komponen D (Tombol Mic):** Pengguna menekan Komponen D untuk mulai bicara (misal: *"Nabati keju satu, teh pucuk satu"*).
   * *Efek di Komponen D:* Browser meminta/menggunakan izin mikrofon (`MediaRecorder`), *state* berubah ke **Listening** (animasi gelombang aktif).
   * *Efek di Komponen E:* **Jarvis Interaction Drawer (Komponen E)** otomatis terbuka setengah layar menampilkan indikator *"Mendengarkan..."*.
2. **Selesai Bicara:** Pengguna menekan lagi Komponen D (atau otomatis berhenti setelah jeda hening).
   * *Efek di Komponen D & E:* *State* berubah ke **Processing**. File audio dikirim ke `POST /api/voice/stt`.
   * *Proses Backend (STT):* Backend Express meneruskan audio ke **Groq Whisper**, lalu mengembalikan teks transkrip ke frontend.
   * *Efek di Komponen E1:* Teks transkrip langsung muncul sebagai gelembung ucapan pengguna. Frontend otomatis mengirim teks tersebut ke `POST /api/agent/chat` (Vercel AI SDK + DeepSeek).
3. **Proses Otak (DeepSeek) & Klarifikasi / HITL:**
   * *Jika ada ambiguitas (misal 2 varian Nabati):* DeepSeek mengembalikan teks pertanyaan klarifikasi. Teks tampil di **Komponen E1**, lalu frontend memanggil `POST /api/voice/tts` (ElevenLabs) untuk membacakannya melalui **Komponen E4** (Komponen D masuk *state* **Speaking**). Setelah selesai bicara, pengguna bisa langsung menekan Komponen D lagi untuk menjawab atau mengoreksi.
   * *Jika siap dieksekusi (memicu tool dengan `needsApproval`):* DeepSeek mengembalikan *pending tool call* beserta argumen dan alasannya. **Komponen E2 (Approval Card)** otomatis muncul sesuai tingkat risikonya, sementara **Komponen E4** membacakan ringkasan singkatnya.
4. **Persetujuan Manusia & Penyelesaian:**
   * Pengguna mengonfirmasi (mengucapkan `"OK"` / menekan tombol di **Komponen E2**, atau memasukkan PIN jika risiko tinggi).
   * Frontend mengirim keputusan ke `POST /api/agent/approve`.
   * *Proses Backend:* Backend memvalidasi PIN (untuk risiko tinggi), mengeksekusi *tool* dalam transaksi atomik PostgreSQL (potong stok + catat keuangan/kasbon + catat *audit log* agen), atau memicu API WhatsApp.
   * *Efek Akhir:* **Komponen E2** berubah status menjadi `"Berhasil Dieksekusi"`, **Komponen G (Toast)** menampilkan konfirmasi sukses, **Komponen E4** membacakan konfirmasi singkat, dan halaman yang sedang dibuka di belakang drawer otomatis menyegarkan datanya (*query invalidation* via TanStack Query).

#### Alur 2: Fallback Saat Mikrofon Gagal / Suara Tidak Jelas / TTS Error

1. **Gagal STT:** Jika `POST /api/voice/stt` gagal, audio kosong, atau pengguna gagal 2 kali berturut-turut, **Komponen D** kembali ke *state* **Idle** tanpa mengubah data apa pun. **Komponen E3 (Input Teks Cadangan)** otomatis diberi fokus (*auto-focus*) dan menampilkan pesan bantu: *"Suara kurang jelas. Silakan ketik perintah di sini."*
2. **Input Teks:** Pengguna mengetik perintah di **Komponen E3** dan menekan kirim. Teks langsung dikirim ke endpoint yang sama (`POST /api/agent/chat`) sehingga alur DeepSeek, *tool calling*, dan **Komponen E2 (HITL)** berjalan 100% identik dengan jalur suara.
3. **Gagal TTS (ElevenLabs Timeout / Kuota Habis):** Jika `POST /api/voice/tts` mengembalikan error, **Komponen E4** otomatis beralih memanggil `window.speechSynthesis` bawaan browser (Bahasa Indonesia) tanpa memunculkan error yang mengganggu, sehingga Jarvis tetap berbicara.

#### Alur 3: Interaksi Notifikasi Proaktif & Reset Demo

1. **Notifikasi Proaktif:** Pengguna menekan ikon lonceng di **Komponen A** → **Komponen F (Drawer Notifikasi)** terbuka. Saat pengguna menekan tombol **"Urus Restock"** pada salah satu kartu peringatan, **Komponen F** menutup dan otomatis membuka **Komponen E (Jarvis Drawer)** dengan perintah siap jalan (`"Stok [nama produk] hampir habis, urus restock"`) ke `POST /api/agent/chat`.
   * **[v2.1]** Untuk kartu kasbon, tombol **"Tagih WA"** membuka **Komponen E** dengan perintah *"Buatkan draf pesan WhatsApp penagihan kasbon yang sopan untuk [nama pelanggan]"* (alur identik dengan Halaman 4 Alur 3). Produk yang sudah memiliki PO berstatus `waiting` tidak lagi tampil sebagai kartu stok menipis, melainkan sebagai kartu info *"Pesanan Sedang Diproses — [Supplier], [tanggal]"*. Tombol **"Nanti"** menyembunyikan kartu selama 24 jam (`POST /api/notifications/snooze`) dan mengurangi *badge* lonceng.
   * **[v2.1] Definisi pemicu `Proaktif`:** istilah *proaktif* pada audit berarti perintah dimulai dari tombol aksi kartu peringatan/chip, **bukan** eksekusi otomatis. Agen tidak pernah mengeksekusi aksi tulis tanpa persetujuan pengguna.
2. **Reset Demo (Khusus Demo User):** Pengguna menekan **"Reset Demo"** di **Komponen B** → muncul dialog konfirmasi singkat → jika disetujui, memanggil `POST /api/demo/reset` → database sesi demo dikembalikan ke data awal → **Komponen G (Toast)** menampilkan `"Data demo berhasil direset"` dan halaman aktif dimuat ulang.

#### Alur 4 **[v2.1]**: Penolakan, Kegagalan Eksekusi, PIN Salah, Persetujuan Tertunda & Offline

1. **Tolak (`decision: 'reject'`):** Tidak ada perubahan data. Kartu **E2** berubah ke `Ditolak`, backend menulis `agent_audit_logs` (`status = rejected`), **Komponen E1** menampilkan balasan singkat *"Oke, dibatalkan. Mau diubah dulu?"* (dibacakan **E4**), dan pengguna dapat langsung berbicara/mengetik revisi sehingga agen menyusun kartu baru.
2. **Gagal Eksekusi** (stok tidak cukup, validasi gagal, galat database): seluruh transaksi di-*rollback*, audit ditulis `status = failed` beserta alasan, kartu **E2** menjadi `Gagal`, dan Jarvis menjelaskan penyebabnya dalam bahasa sehari-hari. Kegagalan **pengiriman WA** ditangani khusus (lihat Halaman 4 Alur 3 dan Halaman 5 Alur 2).
3. **PIN Salah:** `/api/agent/approve` dan seluruh endpoint ber-PIN mengembalikan `403` dengan pesan inline *"PIN salah (sisa percobaan: n)"*. Setelah 5 kali salah berturut-turut, PIN dikunci 5 menit (`429`) dan pesan menampilkan tautan **"Lupa PIN?"** (Halaman 8 Komponen B). `Demo User` tidak terkena penguncian.
4. **Persetujuan Tertunda:** Setiap *pending tool call* disimpan di tabel `pending_approvals` (`toolCallId`, `store_id`, `riskLevel`, `payload`, `expires_at` = 15 menit). Jika drawer ditutup atau halaman dimuat ulang, kartu dipulihkan lewat `GET /api/agent/pending` saat drawer dibuka kembali, dan *badge* kecil *"1 menunggu persetujuan"* tampil di **Komponen D**. Kartu yang kedaluwarsa menjadi `Kedaluwarsa` (audit `status = expired`) dan Jarvis menawarkan menyusun ulang. `/api/agent/approve` bersifat *idempotent*: `toolCallId` yang sudah diproses mengembalikan `409` beserta hasil sebelumnya, dan tombol dinonaktifkan selama proses berjalan untuk mencegah dobel-tap.
5. **Persetujuan Lisan "OK":** Jika ada tepat satu kartu Risiko Rendah berstatus `Menunggu` dan hasil STT berisi kata persetujuan (*ok, ya, simpan, lanjut*), frontend langsung memanggil `/api/agent/approve` dengan `approvalMethod: 'voice_ok'` tanpa mengirimnya ke `/api/agent/chat`. Di luar kondisi itu, ucapan diperlakukan sebagai pesan biasa. Risiko Sedang dan Tinggi **tidak** dapat disetujui lisan. Metode lain dicatat sebagai `screen` (tombol) atau `pin`.
6. **Offline:** Saat **Komponen A** menunjukkan offline, seluruh aksi tulis (approve, simpan form, kirim chat) dinonaktifkan dengan toast *"Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung."* Tidak ada antrean aksi offline agar tidak ada eksekusi tertunda tanpa persetujuan.

### 4.3 Kebutuhan Endpoint API & Logika Backend (Komponen Global)

| Endpoint | Method | Fungsi & Logika Backend |
| ----- | ----- | ----- |
| `/api/voice/stt` | `POST` | Menerima `multipart/form-data` (audio blob via `multer`), meneruskan ke **Groq Whisper** (`whisper-large-v3-turbo`, `language: 'id'`), mengembalikan `{ transcript: string }`. |
| `/api/voice/tts` | `POST` | Menerima `{ text: string }`, membersihkan simbol Markdown bila ada, memanggil **ElevenLabs Flash v2.5**, mengembalikan stream/buffer `audio/mpeg`. |
| `/api/agent/chat` | `POST` | Endpoint utama **Vercel AI SDK** + **DeepSeek-V4.1-Flash**. Memuat konteks toko aktif (`store_id` dari token JWT), mengeksekusi *read-only tools* langsung, dan menahan *write/external tools* menggunakan mekanisme `needsApproval` beserta metadata `riskLevel` (`low`/`medium`/`high`). |
| `/api/agent/approve` | `POST` | Menerima `{ toolCallId, decision: 'approve' \| 'reject', approvalMethod: 'voice_ok' \| 'screen' \| 'pin', pin?: string, editedArgs?: object }`. Memvalidasi PIN (khusus `high`, dengan pembatasan 5 percobaan), memastikan *idempotency* per `toolCallId`, mengeksekusi aksi lewat **layanan domain bersama** dalam transaksi atomik PostgreSQL, dan mencatat ke `agent_audit_logs` (`approved` / `rejected` / `failed` / `expired`). |
| `/api/agent/pending` | `GET` | **[v2.1]** Mengembalikan kartu persetujuan berstatus `Menunggu` milik `store_id` aktif yang belum kedaluwarsa, untuk memulihkan **Komponen E2** setelah drawer ditutup atau halaman dimuat ulang. |
| `/api/notifications/proactive` | `GET` | Menghitung daftar produk dengan estimasi stok habis ≤ 3 hari dan daftar pelanggan kasbon lewat jatuh tempo untuk `store_id` aktif. **[v2.1]** Produk nonaktif dikecualikan; produk yang sudah ada di PO `waiting` dikembalikan sebagai kartu info (bukan peringatan); kartu yang sedang di-*snooze* tidak ikut dihitung pada *badge*. |
| `/api/notifications/snooze` | `POST` | **[v2.1]** Menerima `{ type: 'low_stock' \| 'kasbon', entityId }` dan menyembunyikan kartu tersebut selama 24 jam untuk `store_id` aktif. |
| `/api/demo/reset` | `POST` | Khusus role `Demo User`. Menghapus data transaksi/stok sesi demo aktif dan menyuntikkan ulang *seed data* warung contoh secara atomik. |
**[v2.1] Catatan Arsitektur — Layanan Domain Bersama & Tabel Tambahan:**

* **Layanan domain bersama:** Seluruh aksi tulis (penjualan, kasbon, pelunasan, koreksi/pembatalan, produk, penyesuaian stok, opname, PO, penerimaan barang, pengingat WA) diimplementasikan sebagai fungsi `services/*` tunggal yang dipanggil **baik** oleh *route* UI (form/tombol) **maupun** eksekusi `/api/agent/approve`. Dengan begitu validasi, transaksi atomik, pembatasan PIN, dan penulisan audit identik di jalur suara dan jalur manual. Pemetaan: `recordSale`/`recordKasbon`/`recordKasbonPayment`/`prepareTransactionCorrection` (serta form manual Catat Kasbon & Catat Bayar) → *transactions service*; `addProductViaVoice`/`updateProduct`/`deleteProduct`/`applyStockAdjustment` → *products & stock service*; `addSupplier` → *suppliers service*; `draftPurchaseOrder`/`receiveRestockViaVoice` → *purchase-orders service*; `sendKasbonReminders` → *kasbon-reminders service*.
* **Tabel/kolom tambahan:** `pending_approvals`; `customers.phone`; `products.sell_unit`, `products.purchase_unit`, `products.units_per_purchase`, `products.needs_recount`; `transactions.type` (`sale_cash` / `sale_kasbon` / `kasbon_money` / `kasbon_payment`) dan `transactions.source` (`agent` / `manual` / `opname`); `purchase_orders.source` (`agent` / `direct`), `wa_status` (`simulated` / `sent` / `failed`), `quoted_total`; `purchase_order_items.qty_ordered` / `qty_received`; `stock_opname_sessions` (`in_progress` / `submitted`); `notification_snoozes`; `agent_audit_logs.trigger_type` (`voice` / `text` / `proactive` / `manual`), `status`, `approval_method`.

## 5. Spesifikasi Detail — Halaman 1: Autentikasi & Akses Demo (`/login`, `/register`)

**Tujuan:** Menjadi pintu masuk aplikasi yang cepat dan ramah perangkat mobile bagi pemilik warung untuk mendaftar/masuk ke akun tokonya (baik via Email/Password maupun **Google OAuth**), sekaligus menyediakan jalur instan **1 klik ("Masuk Mode Demo")** tanpa login bagi dewan juri agar langsung bisa menguji seluruh fitur dengan data warung contoh.

**Akses Role:** Khusus `Guest` (pengguna belum login). Jika pengguna dengan role `Owner` (yang sudah melengkapi profil toko & PIN) atau `Demo User` mengakses `/login` atau `/register`, sistem otomatis mengarahkan (*redirect*) ke Halaman 2 (`/`).

### 5.1 Daftar Komponen UI

* **A. Komponen Header Branding:** Komponen ringkas di bagian atas layar menampilkan logo **Warung Jarvis**, judul aplikasi, dan satu kalimat penjelasan nilai utama (*"Kelola stok, penjualan, kasbon, dan restock warung cukup dengan suara"*). Dirancang kompak agar tombol aksi utama langsung terlihat tanpa perlu *scroll* jauh di layar HP.
* **B. Komponen Kartu Akses Instan Demo Mode:** Komponen kartu yang menonjol (warna aksen kontras) tepat di bawah Header Branding. Memuat tombol utama **"Masuk Mode Demo (Load Demo Data)"** dengan keterangan singkat *"Coba langsung dengan data warung contoh tanpa perlu daftar"* serta catatan kecil bahwa PIN demo adalah `123456`.
* **C. Komponen Tab Switcher Autentikasi:** Komponen dua tab berdampingan (**"Masuk"** dan **"Daftar Toko"**) yang mengganti tampilan antara rute `/login` dan `/register` secara mulus tanpa muat ulang halaman.
* **D. Komponen Tombol Google OAuth (Reusable):** Komponen tombol *full-width* (`48 px`) dengan ikon Google dan garis pemisah `"atau"` di bawahnya. Label tombol menyesuaikan rute aktif: **"Masuk dengan Google"** pada tab `/login` dan **"Daftar dengan Google"** pada tab `/register`.
* **E. Komponen Form Login Email (Tampil di `/login`):**
  * Input **Email** (validasi format email).
  * Input **Kata Sandi** dengan ikon *toggle* tampilkan/sembunyikan sandi.
  * Pesan *error inline* berwarna merah jika kredensial salah atau kolom kosong.
  * Tombol submit full-width **"Masuk ke Toko"** (tinggi minimal `48 px`) dengan *state loading* (*spinner* + nonaktifkan tombol saat memproses).
* **F. Komponen Form Registrasi Toko Baru (Tampil di `/register`):**
  * Input **Nama Pemilik** (teks, wajib).
  * Input **Nama Warung** (teks, wajib, misal: *"Warung Berkah Jaya"*).
  * Input **Email** (format email, unik).
  * Input **Kata Sandi** (minimal 8 karakter) + **Konfirmasi Kata Sandi**.
  * Input **PIN Keamanan 6 Digit** (`inputMode="numeric"`, `maxLength={6}`) disertai keterangan singkat: *"Digunakan untuk menyetujui aksi penting seperti kirim WhatsApp ke supplier atau hapus data."*
  * Tombol submit full-width **"Daftar & Buka Toko"** dengan *state loading*.
* **G. Komponen Modal Lengkapi Toko / Onboarding Google OAuth (Kondisional):** Komponen *Bottom Sheet* / Modal wajib isi (tidak bisa ditutup sebelum selesai) yang **hanya muncul** ketika pengguna mendaftar atau masuk via **Google OAuth** dengan status `is_onboarding_complete = false` (belum memiliki data warung & PIN). Menampilkan informasi *read-only* Nama & Email dari akun Google, input **Nama Warung**, input **PIN Keamanan 6 Digit**, serta tombol **"Simpan & Buka Toko"**.
* **H. Komponen Banner Install PWA (Kondisional):** Komponen pita kecil di bagian bawah halaman yang hanya muncul jika browser mendukung *event* `beforeinstallprompt` dan aplikasi belum terpasang. Memuat tombol **"Pasang di Layar Utama"** agar pemilik warung bisa langsung menginstal PWA.
* **I. Komponen Overlay Loading & Toast Feedback:** Komponen *loading* layar penuh singkat khusus saat menyiapkan *seed data* Mode Demo atau memproses *callback* Google OAuth, serta *toast* untuk notifikasi berhasil/gagal/info.
* **J. Komponen Tautan & Form Lupa Kata Sandi (Tampil di `/login`) [v2.1]:** Tautan *"Lupa kata sandi?"* di bawah input sandi yang membuka *Bottom Sheet* berisi input **Email** dan tombol **"Kirim Tautan Reset"**. Tautan dalam email membuka rute publik `/reset-password?token=...` berisi **Kata Sandi Baru** + **Konfirmasi** (minimal 8 karakter) dan tombol **"Simpan Kata Sandi"**.

### 5.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Masuk Instan via Mode Demo (Jalur Utama Juri / *Smoke Test*)

1. **Aksi di Komponen B:** Pengguna (atau juri) menekan tombol **"Masuk Mode Demo (Load Demo Data)"**.
   * *Efek di Komponen B & I:* Tombol menjadi nonaktif, **Komponen I (Overlay Loading)** muncul menampilkan pesan *"Menyiapkan data contoh warung..."*.
2. **Proses Backend (`POST /api/auth/demo`):**
   * Backend Express membuat sesi *sandbox* baru (`store_id` khusus demo), lalu menyuntikkan *seed data* warung contoh secara atomik ke PostgreSQL (produk sembako & minuman dengan varian ukuran seperti Nabati Keju 250g/500g, Teh Pucuk, Aqua 1L; daftar 2–3 supplier khusus sektor lengkap dengan riwayat harga kulakan terakhir; riwayat penjualan 7 hari terakhir agar kecepatan jual terbaca; serta 2 pelanggan kasbon contoh).
   * Backend mengembalikan token sesi (JWT) dengan klaim `role: 'demo'` dan profil toko contoh (`Warung Demo Jarvis`).
3. **Penyelesaian di Frontend:**
   * Frontend menyimpan token sesi, menutup **Komponen I**, lalu melakukan *redirect* ke **Halaman 2 (`/`)**.
   * Di Halaman 2, **Komponen Global B (Banner Demo Mode)** otomatis tampil karena role terdeteksi sebagai `Demo User`.

#### Alur 2: Login Pemilik Warung (Email & Password di `/login`)

1. **Aksi di Komponen E:** Pengguna mengisi Email dan Kata Sandi lalu menekan **"Masuk ke Toko"**. Tombol masuk ke *state loading*.
2. **Proses Backend (`POST /api/auth/login`):**
   * Backend mencari user berdasarkan email, memverifikasi `password_hash` via `bcrypt`.
   * *Jika akun terdaftar khusus lewat Google tanpa password:* Backend mengembalikan status `400` dengan pesan sopan `"Akun ini terdaftar lewat Google, silakan gunakan tombol Masuk dengan Google"`.
   * *Jika cocok:* Backend mengambil data `stores` terkait dan menerbitkan JWT.
3. **Penyelesaian di Frontend:**
   * *Jika sukses:* Sesi disimpan dan pengguna diarahkan ke **Halaman 2 (`/`)**.
   * *Jika gagal (`401 Unauthorized`):* Tombol kembali aktif dan pesan *error inline* muncul di **Komponen E**.

#### Alur 3A: Registrasi Akun Toko Baru — Jalur Manual (Email & Password di `/register`)

1. **Aksi di Komponen C & F:** Pengguna memilih tab **"Daftar Toko"** di **Komponen C** → **Komponen F (Form Registrasi)** ditampilkan. Pengguna mengisi seluruh kolom (Nama Pemilik, Nama Warung, Email, Kata Sandi, Konfirmasi, dan PIN 6 digit), lalu menekan **"Daftar & Buka Toko"**.
2. **Validasi Client-Side:** Frontend memeriksa kecocokan Kata Sandi & Konfirmasi, panjang minimal 8 karakter, serta memastikan PIN tepat 6 digit angka. Jika gagal, pesan *error inline* muncul tepat di bawah kolom terkait tanpa memanggil API.
3. **Proses Backend (`POST /api/auth/register`):**
   * Backend memvalidasi payload dengan skema **Zod**.
   * Backend melakukan *hashing* Kata Sandi dan PIN 6 digit dengan `bcrypt`, lalu membuat baris baru di tabel `users` (`is_onboarding_complete = true`) dan `stores` (`whatsapp_mode = 'sandbox'`) dalam satu transaksi atomik PostgreSQL.
   * Jika email sudah terdaftar, backend mengembalikan `409 Conflict`.
4. **Penyelesaian di Frontend:**
   * *Jika sukses:* Frontend menyimpan sesi (`role: 'owner'`), menampilkan **Komponen I (Toast)** `"Toko berhasil dibuat!"`, dan mengarahkan pengguna ke **Halaman 2 (`/`)**.
   * *Jika gagal:* *State loading* berhenti dan pesan error (misal `"Email sudah terdaftar"`) tampil di **Komponen F**.

#### Alur 3B: Registrasi & Login Menggunakan Akun Google (di `/register` maupun `/login`)

1. **Aksi di Komponen D:** Pengguna menekan tombol **"Daftar dengan Google"** (di `/register`) atau **"Masuk dengan Google"** (di `/login`).
   * *Efek di Komponen D & I:* Tombol masuk ke *state loading*, lalu memicu popup Google Identity Services.
   * *Jika pengguna menutup/membatalkan popup:* Tombol di **Komponen D** kembali aktif, tidak ada perubahan data, dan **Komponen I (Toast)** menampilkan `"Proses Google dibatalkan"`.
2. **Proses Backend (`POST /api/auth/google`):**
   * Frontend mengirim `idToken` dari Google ke `POST /api/auth/google`.
   * Backend memverifikasi `idToken` via `google-auth-library`, mengambil `google_id`, `email`, dan `name`, lalu menangani **3 skenario status email** di PostgreSQL:
     * **Skenario 1 — Email belum terdaftar (User Baru):** Backend membuat record `users` baru (`password_hash = null`, `is_onboarding_complete = false`), lalu menerbitkan JWT sementara dengan `needsOnboarding: true`.
     * **Skenario 2 — Email sudah terdaftar via Google:** Backend mengecek `is_onboarding_complete`. Jika `true`, langsung menerbitkan JWT penuh (`needsOnboarding: false`, `authStatus: 'existing_google'`). Jika `false` (dulu sempat menutup halaman sebelum selesai *onboarding*), menerbitkan JWT sementara (`needsOnboarding: true`).
     * **Skenario 3 — Email sudah terdaftar secara manual (Account Linking):** Karena email Google sudah terverifikasi, backend menautkan `google_id` ke record `users` yang ada dalam transaksi aman, lalu menerbitkan JWT penuh (`needsOnboarding: false`, `authStatus: 'linked'`).
3. **Penyelesaian di Frontend:**
   * *Jika `needsOnboarding === true` (Skenario 1 atau resume onboarding):* Frontend membuka **Komponen G (Modal Lengkapi Toko)** dengan Nama & Email terisi otomatis. Pengguna mengisi **Nama Warung** dan **PIN 6 digit** lalu menekan **"Simpan & Buka Toko"** → memanggil `POST /api/auth/complete-onboarding` → Backend membuat baris `stores` (dengan `pin_hash` bcrypt), mengubah `is_onboarding_complete = true` secara atomik, dan mengembalikan JWT penuh → **Komponen G** tertutup, **Komponen I (Toast)** menampilkan `"Toko berhasil disiapkan!"`, dan pengguna diarahkan ke **Halaman 2 (`/`)**.
   * *Jika `needsOnboarding === false` (Skenario 2 atau 3):* Frontend menyimpan JWT penuh, menampilkan **Komponen I (Toast)** info singkat (*"Akun Google sudah terdaftar, langsung masuk ke toko Anda"* bila dipicu dari `/register`), lalu langsung *redirect* ke **Halaman 2 (`/`)**.

#### Alur 4: Proteksi Rute (*Auth Guard*) & Resume Onboarding

* Setiap kali aplikasi dibuka, frontend memanggil `GET /api/auth/me` untuk mengecek validitas token.
* Jika valid dan `needsOnboarding === true` (misalnya pengguna menutup browser saat berada di Modal Onboarding Google), frontend otomatis menahan pengguna di `/login` dan langsung memunculkan kembali **Komponen G (Modal Lengkapi Toko)** sampai Nama Warung & PIN selesai disimpan.
* Jika valid dan `needsOnboarding === false` saat pengguna berada di `/login` atau `/register`, sistem otomatis *redirect* ke `/`.
* Jika tidak valid (`401`) dan pengguna mencoba membuka halaman operasional (Halaman 2–8), sistem menghapus sesi lokal dan me-*redirect* ke `/login` disertai pesan *toast* `"Silakan masuk terlebih dahulu"`.

#### Alur 5 **[v2.1]**: Lupa Kata Sandi (Email & Password)

1. **Permintaan Reset:** Pengguna menekan *"Lupa kata sandi?"* di **Komponen J** → mengisi email → `POST /api/auth/forgot-password`. Respons selalu `200` dengan pesan netral *"Jika email terdaftar, tautan reset telah dikirim"* (mencegah penebakan email terdaftar).
2. **Pengiriman Tautan:** Backend membuat token sekali pakai (berlaku 30 menit, disimpan ter-*hash*) dan mengirim email berisi tautan reset. Jika akun hanya terdaftar via Google (tanpa password), email berisi petunjuk *"Akun ini masuk lewat Google"* beserta tautan ke `/login`.
3. **Penyelesaian:** Pengguna membuka tautan → mengisi Kata Sandi Baru + Konfirmasi → `POST /api/auth/reset-password` → *hash* password diperbarui dan token dihanguskan → *redirect* ke `/login` dengan toast *"Kata sandi berhasil diubah, silakan masuk"*. Token kedaluwarsa/sudah dipakai mengembalikan `400` dan halaman menampilkan tombol **"Kirim Ulang Tautan"**.
4. **Lupa PIN** ditangani di Halaman 8 (Komponen B) karena pengguna sudah masuk. Mode Demo tidak memerlukan alur ini (PIN tetap `123456`).

### 5.3 Kebutuhan Endpoint API & Logika Backend (Halaman 1)

| Endpoint | Method | Fungsi & Logika Backend |
| ----- | ----- | ----- |
| `/api/auth/demo` | `POST` | Membuat sesi `Demo User` terisolasi (`store_id` khusus demo), menjalankan fungsi `seedDemoStore(storeId)` secara atomik di PostgreSQL (produk, varian, supplier khusus sektor + riwayat harga kulakan, riwayat transaksi, kasbon, PIN default `123456` ter-hash), dan mengembalikan token JWT + profil toko demo. |
| `/api/auth/google` | `POST` | Menerima Google `idToken`, memverifikasi via `google-auth-library`, lalu menangani 3 skenario (buat user baru `is_onboarding_complete = false`, login user Google eksisting, atau *account linking* `google_id` ke user manual eksisting). Mengembalikan JWT + `needsOnboarding` + `authStatus`. |
| `/api/auth/complete-onboarding` | `POST` | Khusus user Google dengan `is_onboarding_complete = false`. Validasi **Zod** (`storeName`, `pin` 6 digit), membuat baris di tabel `stores` (dengan `pin_hash` bcrypt) + mengubah `is_onboarding_complete = true` secara atomik, dan mengembalikan JWT penuh. |
| `/api/auth/register` | `POST` | Validasi input dengan **Zod** (`ownerName`, `storeName`, `email`, `password`, `pin` 6 digit). Hash password & PIN via `bcrypt`, membuat baris tabel `users` (`is_onboarding_complete = true`) + `stores` secara atomik di PostgreSQL, mengembalikan token JWT + profil toko. |
| `/api/auth/login` | `POST` | Verifikasi email & password via `bcrypt`, menolak dengan pesan khusus jika akun hanya terdaftar lewat Google tanpa password, menarik metadata `stores` milik user, dan mengembalikan token JWT + profil toko. |
| `/api/auth/me` | `GET` | Middleware autentikasi JWT. Mengembalikan profil user aktif (`userId`, `storeId`, `storeName`, `role`, `needsOnboarding`, `whatsappMode`) untuk keperluan *Auth Guard*, *resume onboarding*, dan **Komponen Global A & B**. |
| `/api/auth/logout` | `POST` | Menghapus *httpOnly cookie* / menginvalidasi sesi aktif di backend dan mengembalikan status `200 OK` (dipanggil dari Halaman 8 Pengaturan). |
| `/api/auth/forgot-password` | `POST` | **[v2.1]** Validasi **Zod** (`email`), membuat token reset sekali pakai (ter-*hash*, 30 menit), mengirim email lewat penyedia email server-side, dan selalu mengembalikan respons netral `200`. Dibatasi laju (*rate limit*) per email/IP. |
| `/api/auth/reset-password` | `POST` | **[v2.1]** Menerima `{ token, newPassword }`, memvalidasi token (belum dipakai & belum kedaluwarsa), meng-*hash* password baru dengan `bcrypt`, dan menghanguskan token. |
**[v2.1] Catatan Sesi Demo:** Setiap `POST /api/auth/demo` membuat toko demo baru dengan masa berlaku 24 jam; toko demo kedaluwarsa (beserta seluruh datanya) dibersihkan oleh *scheduled job* harian. Logout dari Mode Demo tidak menghapus toko demo sebelum masa berlakunya habis.

## 6. Spesifikasi Detail — Halaman 2: Beranda & Pusat Komando Jarvis (`/`)

**Tujuan:** Menjadi layar utama operasional harian pemilik warung yang langsung bisa digunakan dalam 1 detik setelah membuka aplikasi. Menampilkan ringkasan kondisi keuangan hari ini secara *real-time*, pusat pemicu perintah suara/teks cepat, peringatan proaktif (stok menipis & kasbon jatuh tempo), serta daftar transaksi terakhir agar pemilik warung bisa memantau dan mengoreksi operasional tanpa berpindah-pindah halaman.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 6.1 Daftar Komponen UI

* **A. Komponen Grid Ringkasan Harian (4 Kartu Metrik):** Komponen 2x2 *card grid* di bagian atas Beranda yang menarik data agregasi harian secara *real-time* dari PostgreSQL (`GET /api/dashboard/summary`):
  * **A1. Kartu Omzet Hari Ini:** Menampilkan **omzet penjualan** hari ini (tunai + kasbon, Rp), jumlah transaksi tercatat, dan baris kecil **Kas masuk** (tunai + pelunasan kasbon). **[v2.1]** Rumus mengikuti *Definisi Metrik Baku* pada Bagian 10.3.
  * **A2. Kartu Untung Bersih Hari Ini:** Menampilkan estimasi laba bersih hari ini (`harga jual - harga modal` seluruh item terjual).
  * **A3. Kartu Total Kasbon Aktif:** Menampilkan total piutang pelanggan yang belum lunas (Rp) beserta jumlah pelanggan yang masih berutang.
  * **A4. Kartu Peringatan Stok:** Menampilkan jumlah produk yang stoknya menipis/kritis (berwarna merah jika `> 0`, hijau jika aman).
  * *State:* Menampilkan *skeleton loader* saat memuat data, dan `Rp0` dengan label `"Belum ada transaksi hari ini"` jika toko baru.
  * **[v2.1]** Seluruh angka A1–A4 memakai *Definisi Metrik Baku* (Bagian 10.3) sehingga identik dengan Halaman 6 (`/laporan`) untuk periode Hari Ini.
* **B. Komponen Kartu Pusat Komando Jarvis (Hero Voice Card):** Komponen kartu utama di tengah layar yang dirancang untuk *tap* satu ibu jari. Menampilkan sapaan dinamis sesuai waktu (*"Selamat pagi, mau catat apa?"*), tombol mikrofon besar sekunder **"Tekan & Bicara ke Jarvis"** (tersinkronisasi dengan **Komponen Global D**), serta baris horizontal **Quick Prompt Chips** yang dapat digeser (*horizontal scroll*):
  * Chip `"Catat Penjualan"`
  * Chip `"Catat Kasbon"`
  * Chip `"Hari ini untung berapa?"`
  * Chip `"Stok minuman hampir habis, urus"`
* **C. Komponen Daftar Peringatan Proaktif (Proactive Action Cards):** Komponen daftar kartu aksi (*maksimal 3 kartu terpenting*) yang ditarik dari `GET /api/notifications/proactive`. Hanya tampil jika ada peringatan aktif (jika tidak ada, tampilkan kartu hijau tipis `"Semua stok & kasbon aman"`).
  * **C1. Kartu Stok Menipis:** Menampilkan nama produk, sisa stok, kecepatan jual (misal: *"Nabati Keju 500g sisa 15, laku 12/hari — habis ±1 hari lagi"*), dan tombol aksi **"Urus Restock"**.
  * **C2. Kartu Kasbon Jatuh Tempo:** Menampilkan nama pelanggan, nominal utang, umur utang (misal: *"Bu Siti — Rp15.000, lewat 7 hari"*), dan tombol aksi **"Tagih WA"**.
* **D. Komponen Aktivitas & Transaksi Terakhir Hari Ini:** Komponen daftar ringkas berisi maksimal **5 transaksi terbaru** hari ini (penjualan tunai, kasbon baru, dan pelunasan kasbon) yang ditarik dari `GET /api/dashboard/recent-transactions`. Setiap baris memuat:
  * Ikon jenis transaksi (Tunai / Kasbon / Pelunasan), ringkasan item atau nama pelanggan, waktu (`HH:mm`), dan nominal (Rp).
  * Tombol pintas **"Koreksi"** pada tiap baris untuk memicu koreksi/pembatalan cepat.
  * Tautan **"Lihat Semua →"** di pojok kanan atas yang mengarah ke Halaman 4 (`/transaksi`).
  * *State Kosong:* Menampilkan ilustrasi ringkas dan teks `"Belum ada transaksi hari ini. Tekan tombol mikrofon untuk mulai mencatat."`

### 6.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Memuat Beranda & Auto-Sync Setelah Aksi Jarvis

1. **Saat Halaman 2 Dibuka:** Frontend memanggil 3 query secara paralel via TanStack Query: `GET /api/dashboard/summary`, `GET /api/notifications/proactive`, dan `GET /api/dashboard/recent-transactions`.
   * *Efek di Komponen A, C, D:* Masing-masing menampilkan *skeleton loader*, lalu merender data aktual toko aktif (`store_id` dari JWT).
2. **Saat Pengguna Selesai Mengonfirmasi Aksi di Jarvis (Komponen Global E2):**
   * Misal pengguna baru saja mencatat penjualan *"Nabati keju 500g satu, teh pucuk satu"* dan menekan **"OK / Simpan"** (atau mengucapkan `"OK"`).
   * Setelah `POST /api/agent/approve` mengembalikan `200 OK`, frontend menjalankan `queryClient.invalidateQueries(['dashboard', 'notifications'])`.
   * *Efek di Komponen A, C, D:* **Komponen A1 & A2** langsung bertambah angkanya, **Komponen D** langsung memunculkan transaksi baru di baris paling atas, dan **Komponen C1** otomatis muncul/diperbarui jika pemotongan stok barusan membuat suatu produk masuk kategori hampir habis.

#### Alur 2: Interaksi Quick Prompt Chips di Komponen B

1. **Aksi di Komponen B:** Pengguna menekan salah satu chip (misal `"Hari ini untung berapa?"` atau `"Stok minuman hampir habis, urus"`).
   * *Efek di Komponen B & Komponen Global E:* **Komponen Global E (Jarvis Interaction Drawer)** otomatis terbuka, teks chip langsung masuk ke **Komponen Global E1** sebagai perintah pengguna, dan langsung dikirim ke `POST /api/agent/chat` (tanpa perlu melewati Groq Whisper STT).
2. **Proses Backend (DeepSeek):**
   * *Jika chip adalah pertanyaan laporan (`"Hari ini untung berapa?"`):* DeepSeek memanggil *read-only tool* `getSalesReport(period: 'today')`, tidak memerlukan persetujuan HITL, lalu mengembalikan ringkasan angka + data mini-grafik ke **Komponen Global E1** dan membacakannya via **Komponen Global E4 (TTS)**.
   * *Jika chip adalah perintah restock (`"Stok minuman hampir habis, urus"`):* DeepSeek mengaktifkan mode perencanaan (*task decomposition*), memanggil `checkLowStock()` → `findRelevantSuppliers()` → `draftPurchaseOrder()` yang memiliki flag `needsApproval: true` (`riskLevel: 'high'`), sehingga **Komponen Global E2** menampilkan draf PO lengkap dengan alasan agen dan kolom **PIN 6 digit**.
3. **[v2.1] Chip `Catat Penjualan` & `Catat Kasbon`:** Kedua chip membuka **Komponen Global E** dan langsung mengaktifkan mikrofon (*state* **Listening**) dengan petunjuk *"Sebutkan barang dan jumlahnya"* (penjualan) atau *"Sebutkan nama pelanggan dan barang/nominalnya"* (kasbon). Tidak ada pemanggilan `/api/agent/chat` sebelum pengguna berbicara atau mengetik; setelah itu alur identik dengan Alur 1 Komponen Global.

#### Alur 3: Aksi Langsung dari Kartu Peringatan Proaktif (Komponen C)

1. **Aksi di Komponen C1 ("Urus Restock"):** Pengguna menekan **"Urus Restock"** pada kartu produk menipis (misal Nabati Keju 500g).
   * *Efek:* Membuka **Komponen Global E (Jarvis Drawer)** dengan perintah otomatis *"Stok Nabati Keju 500g menipis, carikan supplier yang sesuai dan buatkan draf pesanan restock"* → DeepSeek memproses dan memunculkan kartu persetujuan PO (Risiko Tinggi + PIN) di **Komponen Global E2**.
   * *Penyelesaian:* Setelah pengguna memasukkan PIN dan menekan **"Approve & Eksekusi"**, PO tersimpan dengan status `"menunggu barang"`, pesan WA terkirim (atau masuk Inbox Simulasi di Mode Sandbox), dan **Komponen C1** menyegarkan statusnya menjadi `"Pesanan Sedang Diproses"`.
2. **Aksi di Komponen C2 ("Tagih WA"):** Pengguna menekan **"Tagih WA"** pada kartu kasbon jatuh tempo (misal Bu Siti).
   * *Efek:* Membuka **Komponen Global E (Jarvis Drawer)** dengan perintah otomatis *"Buatkan draf pesan WhatsApp penagihan kasbon yang sopan untuk Bu Siti"* → DeepSeek menarik rincian utang Bu Siti dan memunculkan draf pesan WA + tombol **Approve & PIN** di **Komponen Global E2**.
   * *Penyelesaian:* Setelah disetujui, pesan WA terkirim, status penagihan tercatat di database, dan **Komponen Global G (Toast)** menampilkan `"Pesan penagihan ke Bu Siti berhasil dikirim"`.
3. **[v2.1] Status Kartu Setelah Aksi & Pelanggan Tanpa Nomor:** Setelah PO tersimpan, kartu **C1** berubah menjadi kartu info *"Pesanan Sedang Diproses — [Supplier], [tanggal]"* dan tidak lagi dihitung sebagai peringatan stok. Setelah pengingat terkirim, kartu **C2** menampilkan label *"Ditagih hari ini"* (utang tetap tampil sampai lunas). Jika pelanggan belum punya nomor WA, Jarvis lebih dulu bertanya *"Nomor WA Bu Siti berapa?"* dan menyimpannya lewat `updateCustomerContact` sebelum menyusun draf.

#### Alur 4: Navigasi Pintas dari Kartu Metrik (Komponen A) & Koreksi Cepat (Komponen D)

1. **Tap Kartu Metrik (Komponen A):**
   * Tap **A1/A2 (Omzet/Untung)** → *navigate* ke Halaman 6 (`/laporan`).
   * Tap **A3 (Total Kasbon)** → *navigate* ke Halaman 4 (`/transaksi?tab=kasbon`).
   * Tap **A4 (Peringatan Stok)** → *navigate* ke Halaman 5 (`/restock`).
2. **Tap Tombol "Koreksi" di Komponen D:**
   * Pengguna menekan **"Koreksi"** pada salah satu baris transaksi terakhir → **Komponen Global E (Jarvis Drawer)** terbuka dengan konteks transaksi tersebut (`"Mau koreksi atau batalkan transaksi #[ID] (Nabati Keju 1x, Teh Pucuk 1x)?"`) → pengguna cukup bicara atau ketik perubahannya (misal *"Aqua-nya salah, harusnya dua"* atau *"Batalkan saja"*).
   * DeepSeek memanggil *tool* `prepareTransactionCorrection` (`riskLevel: 'medium'`), menampilkan perbandingan dampak stok & omzet di **Komponen Global E2**, dan setelah pengguna menekan **"Konfirmasi Perubahan"**, stok & keuangan dikembalikan secara atomik lalu **Komponen A & D** otomatis diperbarui.
3. **[v2.1] Koreksi pada Baris `Kasbon` dan `Pelunasan`:** Tombol **"Koreksi"** pada baris kasbon/pelunasan membuka **Komponen Global E** dengan konteks terkait (*"Mau koreksi nominal atau batalkan pembayaran Bu Siti Rp10.000?"*). `prepareTransactionCorrection` mendukung seluruh jenis transaksi (`sale_cash`, `sale_kasbon`, `kasbon_money`, `kasbon_payment`) dengan aturan pada Halaman 4 Alur 1.

#### Alur 5 **[v2.1]**: Penanganan Pengecualian Saat Mencatat Penjualan & Kasbon

1. **Produk Tidak Ditemukan di Katalog:** Jarvis bertanya *"Produk X belum ada di katalog. Mau ditambahkan dulu?"* Jika ya, agen menanyakan harga modal, harga jual, dan stok awal lalu memanggil `addProductViaVoice` (kartu Risiko Rendah). Setelah produk tersimpan, agen **otomatis melanjutkan** `recordSale`/`recordKasbon` yang tadi tertunda.
2. **Stok Tidak Cukup:** Stok tidak pernah dibuat negatif. Jarvis menawarkan *"Stok Aqua tinggal 2, dicatat 3. Mau (a) dicatat 2 saja, atau (b) tetap dicatat 3 dan stok jadi 0 lalu ditandai perlu dicek?"* Opsi (b) menandai produk `needs_recount = true` sehingga produk tersebut diurutkan paling atas pada Stok Opname berikutnya.
3. **Pelanggan Kasbon Baru:** Agen membuat pelanggan baru dan menanyakan *"Nomor WA-nya berapa? Boleh dilewati."* Nomor tersimpan di `customers.phone`; bila dilewati, pelanggan tampil dengan badge *"Nomor WA belum ada"* dan dapat dilengkapi di Halaman 4 Komponen I.
4. **Nama Pelanggan Mirip:** Pencocokan nama pelanggan memakai `pg_trgm`; bila ada dua atau lebih yang mirip (misal dua "Bu Siti"), Jarvis meminta klarifikasi sebelum menyiapkan kartu persetujuan.

### 6.3 Kebutuhan Endpoint API & Logika Backend (Halaman 2)

| Endpoint / Tool | Method / Jenis | Fungsi & Logika Backend |
| ----- | ----- | ----- |
| `/api/dashboard/summary` | `GET` | Menghitung agregasi harian untuk `store_id` aktif (zona waktu WIB / UTC+7): omzet penjualan hari ini (tunai + kasbon), kas masuk hari ini (tunai + pelunasan kasbon), total laba bersih hari ini, jumlah transaksi hari ini, total piutang kasbon aktif + jumlah pelanggan berutang, serta jumlah produk berstatus stok menipis. |
| `/api/dashboard/recent-transactions` | `GET` | Mengembalikan 5 transaksi terakhir hari ini (gabungan `sales`, `kasbon_created`, `kasbon_payment`) diurutkan `created_at DESC` lengkap dengan ringkasan item dan status pembatalan. |
| `getSalesReport` | *DeepSeek Tool (Read-Only)* | Dipanggil agen saat user bertanya laporan (misal *"Hari ini untung berapa?"*). Mengembalikan angka omzet, modal, untung bersih, dan data ringkas tanpa mengubah database. |
| `recordSale` | *DeepSeek Tool (HITL Low)* | Menyiapkan transaksi penjualan (validasi stok & *fuzzy match* varian produk via `pg_trgm`). Saat di-approve, memotong stok, mencatat transaksi & laba (harga modal disalin ke baris transaksi), serta menulis `agent_audit_logs` dalam 1 transaksi atomik. **[v2.1]** Menangani produk tidak ditemukan dan stok tidak cukup sesuai Alur 5; produk nonaktif tidak ikut dicocokkan. |
| `recordKasbon` | *DeepSeek Tool (HITL Low)* | Menyiapkan pencatatan kasbon uang/barang (membuat pelanggan baru bila belum ada). Saat di-approve, memotong stok (jika berupa barang) dan menambah saldo piutang pelanggan secara atomik. **[v2.1]** Menerima `customerPhone` opsional (format `628...`) untuk pelanggan baru dan melakukan klarifikasi nama pelanggan yang mirip. |
| `prepareTransactionCorrection` | *DeepSeek Tool (HITL Medium)* | Menyiapkan koreksi/pembatalan transaksi tertentu beserta perhitungan selisih stok & omzet/piutang. Saat dikonfirmasi di layar, membalikkan stok & catatan keuangan secara atomik dan mencatat jejak perubahan. **[v2.1]** Mendukung seluruh jenis transaksi (`sale_cash`, `sale_kasbon`, `kasbon_money`, `kasbon_payment`) dan menolak perubahan yang membuat sisa utang negatif (lihat Halaman 4 Alur 1). |

## 7. Spesifikasi Detail — Halaman 3: Produk, Supplier & Stok Opname (`/produk`)

**Tujuan:** Menjadi pusat pengelolaan inventaris toko yang mencakup katalog produk beserta varian ukuran/harga, daftar **Supplier Khusus Sektor** dengan **Harga Referensi Dinamis** (tanpa membebani pemilik menginput harga beli statis satu per satu), serta alur **Stok Opname** terpandu (manual maupun suara) untuk mendeteksi dan menyesuaikan selisih stok fisik dengan catatan sistem.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 7.1 Daftar Komponen UI

* **A. Komponen Tab Switcher Inventaris:** Komponen 3 tab di bagian atas halaman untuk berpindah konteks tanpa keluar dari `/produk`:
  1. **Katalog Produk** (default)
  2. **Supplier**
  3. **Stok Opname**
* **B. Komponen Bar Pencarian, Filter & Aksi Cepat (Tab Katalog Produk):**
  * Input pencarian (*search bar*) dengan *debounce* 300ms untuk mencari produk berdasarkan nama, panggilan sehari-hari (*alias*), atau varian.
  * Baris chip filter status stok: **Semua**, **Menipis**, **Habis**, serta filter kategori (**Air Mineral**, **Minuman Kemasan**, **Makanan Ringan**, **Sembako**, **Rokok**, **Lainnya**).
  * Dua tombol aksi di atas daftar: **"+ Tambah Manual"** dan **"Tambah via Suara"** (ikon mikrofon).
* **C. Komponen Daftar Kartu Produk (Tab Katalog Produk):** Komponen daftar vertikal yang menarik data produk dari `GET /api/products`. Setiap kartu menampilkan:
  * Nama produk + badge varian ukuran (misal: `Nabati Keju` — `250g`), kategori, serta nama panggilan/alias bila ada.
  * Informasi harga: **Modal** (`Rp2.000`) dan **Jual** (`Rp3.000`) beserta margin per pcs.
  * Indikator **Sisa Stok** berwarna dinamis (hijau = aman, kuning = menipis, merah = habis) dan nama supplier terkait (bila sudah ada).
  * Tombol aksi **Edit** (ikon pensil) dan **Hapus** (ikon tempat sampah).
  * *State Kosong:* Menampilkan pesan `"Belum ada produk. Tambahkan produk pertama secara manual atau cukup ucapkan ke Jarvis."`
* **D. Komponen Bottom Sheet Form Produk (Tambah & Edit):** Panel geser dari bawah untuk menambah atau mengubah produk. Memuat input:
  * **Nama Produk**, **Varian/Ukuran** (misal `250 gram`, `1 liter`), **Alias/Panggilan** (opsional, misal `"nabati"`), **Kategori**.
  * **Harga Modal (Rp)**, **Harga Jual (Rp)**, **Stok Saat Ini**, dan **Batas Peringatan Stok Minimum**. **[v2.1]** Pada mode **Edit**, *Stok Saat Ini* bersifat *read-only* dan digantikan tombol **"Koreksi Stok"** (jumlah baru + alasan → tercatat di `stock_adjustments` dengan `reason = 'manual_edit'` + audit) serta tombol **"Catat Barang Masuk"** (membuka Halaman 5 Komponen H).
  * **[v2.1] Satuan:** **Satuan Jual** (pcs/botol/bungkus; default `pcs`) dan **Satuan Kulakan** opsional beserta **Isi per Satuan Kulakan** (misal `dus` = `24` pcs). Stok dan harga modal selalu disimpan per Satuan Jual; konversi dari satuan kulakan dilakukan otomatis saat penerimaan barang (Halaman 5).
  * Pilihan **Supplier Utama (Opsional):** Dropdown daftar supplier toko dengan fitur **Smart Sort** — supplier yang memiliki **Sektor Khusus** cocok dengan kategori produk yang dipilih otomatis naik ke urutan paling atas dengan label `"Sesuai Sektor"`.
  * **Peringatan Deteksi Produk Mirip (Kondisional):** Banner kuning di dalam form yang muncul otomatis jika sistem mendeteksi nama produk mirip/berpotensi dobel di database (`pg_trgm`), dilengkapi tombol **"Gabung ke Produk Eksisting"** atau **"Tetap Buat Baru"**.
  * Tombol **"Simpan Produk"** (`state loading`) dan **"Batal"**.
* **E. Komponen Modal Konfirmasi Hapus Produk (HITL Risiko Tinggi):** Dialog konfirmasi khusus saat pengguna menekan tombol **Hapus** di Komponen C. Menampilkan nama produk yang akan dihapus, peringatan dampaknya, input **PIN 6 digit**, serta tombol **"Hapus Permanen"** dan **"Batal"**.
* **F. Komponen Daftar & Form Supplier Khusus Sektor (Tab Supplier):**
  * **Baris Filter Sektor:** Chip filter untuk menyaring supplier berdasarkan spesialisasi sektornya (`Semua`, `Air Mineral`, `Minuman Kemasan`, `Sembako`, `Snack`, `Rokok`, dll.).
  * **Daftar Kartu Supplier** yang ditarik dari `GET /api/suppliers`: menampilkan **Nama Supplier**, **Nomor WhatsApp**, **Badge Sektor Khusus** (misal `[Air Mineral]` `[Minuman Kemasan]`), serta ringkasan **Riwayat Harga Terakhir** (*last known price*, bersifat *read-only* yang otomatis terekam dari transaksi kulakan sebelumnya—menampilkan `"Belum ada riwayat kulakan"` jika supplier baru).
  * Tombol **"+ Tambah Supplier"**, tombol **Edit**, dan **Hapus** (dengan konfirmasi PIN).
  * **Bottom Sheet Form Supplier:** Input **Nama Supplier**, **Nomor WhatsApp** (format `628...`), **Sektor / Kategori Khusus** (*Multi-Select Tag / Chip* — bisa pilih preset atau ketik tag kustom), dan **Catatan** (opsional). **Tidak ada kewajiban mengisi tabel harga statis** agar pemilik warung tidak terbebani input manual.
* **G. Komponen Panel Stok Opname Terpandu (Tab Stok Opname):**
  * **G1. Kartu Mulai Stok Opname:** Pilihan cakupan kategori (*Semua Produk*, *Air Mineral*, *Minuman Kemasan*, *Makanan Ringan*, *Sembako*) dengan dua tombol mulai: **"Mulai Cek Manual"** dan **"Pandu dengan Suara Jarvis"**.
  * **G2. Daftar / Kartu Penghitungan Fisik:** Menampilkan produk satu per satu (atau daftar berurutan) dengan kolom **Stok Sistem**, input angka **Stok Fisik**, dan lencana **Selisih** otomatis (misal `-3`, `+1`, atau `Sesuai`).
  * **G3. Ringkasan Selisih & Persetujuan Penyesuaian (HITL Risiko Sedang):** Muncul setelah penghitungan selesai. Hanya menyorot produk yang memiliki selisih, menyediakan pilihan **Penyebab Selisih** per item (*Lupa catat penjualan*, *Rusak/Kedaluwarsa*, *Hilang*, *Lainnya*), menampilkan ringkasan perubahan stok sebelum vs sesudah, serta tombol **"Konfirmasi Penyesuaian Stok"**.
  * **G4. Riwayat Opname & Lanjutkan Sesi [v2.1]:** Daftar sesi opname sebelumnya (tanggal, cakupan kategori, jumlah produk berselisih, total selisih, penyebab) dari `GET /api/stock-opname`, tampil di bawah **G1**, beserta kartu *"Lanjutkan Opname"* bila ada sesi `in_progress`.

### 7.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Menambah & Mengedit Produk (Manual & Suara) + Deteksi Dobel

1. **Jalur Manual (Komponen B → D):**
   * Pengguna menekan **"+ Tambah Manual"** di **Komponen B** → **Komponen D (Form Produk)** terbuka.
   * Saat pengguna selesai mengetik **Nama Produk**, frontend memanggil `GET /api/products/check-similar?q=...`. Jika ditemukan produk dengan kemiripan tinggi (misal sudah ada `Nabati Keju 250g`), banner kuning di **Komponen D** muncul menawarkan apakah ingin menggabung/menambah stok produk yang ada atau tetap membuat varian baru.
   * **[v2.1] Hasil tombol banner:** **"Gabung ke Produk Eksisting"** menutup form baru dan membuka **Komponen D** mode Edit milik produk eksisting dengan kolom *Tambah Stok* terisi dari stok yang sudah diketik (harga modal/jual dapat diperbarui); tidak ada produk baru dibuat. **"Tetap Buat Baru"** menutup banner dan melanjutkan simpan sebagai varian/produk terpisah. Jalur suara menyamainya: jawaban *"gabung"* mengubah `addProductViaVoice` menjadi penambahan stok pada produk eksisting.
   * Saat pengguna memilih **Kategori** (misal `Air Mineral`), dropdown Supplier di **Komponen D** otomatis menaikkan supplier sektor `Air Mineral` ke atas.
   * Pengguna melengkapi form dan menekan **"Simpan Produk"** → memanggil `POST /api/products` (atau `PATCH /api/products/:id` saat edit) → PostgreSQL menyimpan data secara atomik → **Komponen D** tertutup, **Komponen Global G (Toast)** menampilkan `"Produk berhasil disimpan"`, dan **Komponen C** otomatis menyegarkan daftar.
2. **Jalur Suara Jarvis (Komponen B → Komponen Global E):**
   * Pengguna menekan **"Tambah via Suara"** di **Komponen B** → **Komponen Global D & E** langsung aktif mendengarkan.
   * Pengguna mengucapkan: *"Tambah Nabati keju 250 gram, modal 2 ribu, jual 3 ribu, stok 40"*.
   * Groq Whisper mengubah ke teks → DeepSeek memanggil *tool* `checkSimilarProduct` lalu `addProductViaVoice` (`riskLevel: 'low'`). Jika ada produk mirip, Jarvis menanyakan lewat suara apakah ingin digabung; jika tidak, **Komponen Global E2** menampilkan ringkasan produk + tombol **"OK / Simpan"**.
   * Setelah pengguna menjawab `"OK"` atau menekan tombol, produk tersimpan di PostgreSQL dan **Komponen C** langsung memuat produk baru tersebut.
3. **[v2.1] Jalur Suara — Ubah Produk:** *"Harga jual Aqua jadi 4 ribu"* → DeepSeek memanggil `updateProduct` (`riskLevel: 'low'`; hanya nama/harga/alias/kategori/batas minimum/supplier, **tidak** boleh mengubah stok) → kartu **E2** menampilkan nilai lama vs baru → setelah **"OK / Simpan"**, **Komponen C** terbarui. Perubahan stok hanya lewat Koreksi Stok, Stok Opname, atau Barang Masuk.

#### Alur 2: Menghapus Produk (HITL Risiko Tinggi)

1. **Aksi di Komponen C:** Pengguna menekan tombol **Hapus** pada salah satu kartu produk → **Komponen E (Modal Hapus + PIN)** terbuka.
2. **Validasi & Eksekusi:** Pengguna memasukkan **PIN 6 digit** lalu menekan **"Hapus Permanen"** → frontend mengirim `DELETE /api/products/:id` dengan payload `{ pin }`.
3. **Proses Backend:** Backend memverifikasi `pin_hash` toko; jika salah mengembalikan `403 Forbidden` (pesan *error inline* di Komponen E). Jika benar, backend melakukan *soft-delete* (`is_active = false`) agar riwayat transaksi lama tidak rusak, mencatat ke `agent_audit_logs`, dan mengembalikan `200 OK`.
4. **Penyelesaian:** **Komponen E** tertutup, kartu produk hilang dari **Komponen C**, dan **Komponen Global G (Toast)** menampilkan `"Produk berhasil dihapus"`.
5. **[v2.1] Aturan Ketergantungan:** Penghapusan produk ditolak (`409`) bila produk masih tercantum pada PO berstatus `waiting`, dengan pesan *"Produk masih ada di pesanan yang menunggu barang. Selesaikan atau batalkan PO terlebih dahulu."* Produk nonaktif otomatis dikecualikan dari pencarian *fuzzy match* suara, rekomendasi restock, dan stok opname, tetapi tetap terbaca di riwayat transaksi.
6. **[v2.1] Jalur Suara:** *"Hapus produk Kopi Sachet X"* → `deleteProduct` (`riskLevel: 'high'`) → kartu **E2** dengan input PIN; aturan pada langkah 5 berlaku identik.

#### Alur 3: Mengelola Supplier Khusus Sektor & Harga Referensi Dinamis (Tab Supplier)

1. **Aksi di Komponen A & F:** Pengguna memilih tab **Supplier** → **Komponen F** memuat daftar supplier dari `GET /api/suppliers`.
2. **Tambah/Edit Supplier:** Pengguna menekan **"+ Tambah Supplier"**, cukup mengisi **Nama Supplier** (misal *Agen Tirta Jaya*), **Nomor WA**, dan memilih **Tag Sektor Khusus** (`Air Mineral`, `Minuman Kemasan`), lalu menekan **"Simpan"** → `POST /api/suppliers`.
3. **Mekanisme Pencocokan 3-Tier & Belajar Harga Otomatis:**
   * Saat pengguna meminta Jarvis mengurus stok (misal *"Urus stok Aqua, Vit, dan Le Minerale"*), *tool* `findRelevantSuppliers` mencari secara berjenjang: **(1)** Supplier dengan riwayat kulakan/mapping produk eksak → **(2)** Supplier yang `specialty_categories`-nya cocok dengan kategori produk (`Air Mineral`) → **(3)** Jika belum ada yang cocok, agen bertanya balik ke pemilik tanpa menebak.
   * Harga beli dari supplier **tidak wajib diinput manual**; agen cukup menyusun draf WA pemesanan + tanya total harga terbaru. Ketika barang datang dan pemilik melapor lewat suara/form di Halaman 5 (misal *"Aqua 3 dus dari Agen Tirta datang, total 126 ribu"*), sistem otomatis memperbarui **Harga Modal** produk sekaligus merekam `Rp42.000/dus` sebagai **Harga Referensi Terakhir** pada kartu **Agen Tirta Jaya** di **Komponen F** untuk perbandingan restock berikutnya.
4. **[v2.1] Tier 3 — Belum Ada Supplier Cocok:** Agen bertanya *"Belum ada supplier untuk Air Mineral. Mau tambah supplier? Sebutkan nama dan nomor WA-nya."* → jawaban pengguna memicu `addSupplier` (`riskLevel: 'low'`, kartu **E2** berisi nama, nomor WA, sektor) → setelah disetujui, agen **otomatis melanjutkan** penyusunan draf PO dengan supplier baru. Di layar, Halaman 5 menyediakan tombol **"Tambah Supplier"** dengan perilaku yang sama (Halaman 5 Alur 4).
5. **[v2.1] Hapus/Nonaktif Supplier & Satuan Harga:** Ditolak (`409`) bila supplier masih memiliki PO `waiting`. Harga Referensi Terakhir disimpan per Satuan Kulakan beserta ekuivalen per Satuan Jual (misal `Rp42.000/dus` = `Rp1.750/botol`) agar dapat dibandingkan langsung dengan Harga Modal produk.

#### Alur 4: Stok Opname Terpandu & Penyesuaian Selisih (HITL Risiko Sedang)

1. **Jalur Manual (Komponen G1 → G2 → G3):**
   * Pengguna memilih kategori (misal *Minuman Kemasan*) di **Komponen G1** dan menekan **"Mulai Cek Manual"** → memanggil `POST /api/stock-opname/start` → **Komponen G2** menampilkan daftar produk kategori tersebut beserta stok sistemnya.
   * Pengguna mengisi jumlah fisik tiap produk (misal Teh Pucuk di sistem `15`, fisik `12` → selisih `-3`), lalu menekan **"Tinjau Selisih"**.
   * **Komponen G3** menampilkan ringkasan item berselisih. Pengguna memilih alasan selisih (*"Lupa catat penjualan"*) lalu menekan **"Konfirmasi Penyesuaian Stok"**.
   * Frontend memanggil `POST /api/stock-opname/:sessionId/submit` → Backend memperbarui stok seluruh item berselisih, menyimpan catatan penyesuaian + alasannya di `stock_adjustments`, dan menulis `agent_audit_logs` dalam **1 transaksi atomik**.
   * **Komponen Global G (Toast)** menampilkan `"Stok berhasil disesuaikan"`, dan data di **Komponen C (Katalog Produk)** otomatis tersinkronisasi.
2. **Jalur Suara Jarvis (Komponen G1 → Komponen Global E):**
   * Pengguna menekan **"Pandu dengan Suara Jarvis"** (atau langsung bicara *"Mulai cek stok minuman"*).
   * DeepSeek memandu satu per satu lewat suara (**Komponen Global E4**): *"Teh pucuk di catatan ada 15, fisiknya berapa?"* → pengguna menjawab *"Teh pucuk dua belas"* → Jarvis mencatat selisih `-3` dan menanyakan penyebabnya.
   * Di akhir sesi, DeepSeek memanggil `applyStockAdjustment` (`riskLevel: 'medium'`), menampilkan perbandingan stok sebelum & sesudah di **Komponen Global E2** agar pemilik menekan **"Konfirmasi Perubahan"** di layar sebelum angka di database diubah.
3. **[v2.1] Aturan Penyesuaian & Sesi Opname:**
   * **Selisih dihitung terhadap snapshot, diterapkan ke stok terkini:** Penghitungan disimpan sebagai selisih dari *snapshot* awal (`fisik − snapshot`), lalu diterapkan ke stok terkini (`stok_baru = stok_saat_ini + selisih`) sehingga penjualan yang tercatat selama opname tidak tertimpa. **Komponen G3** menandai produk yang stoknya berubah sejak sesi dimulai.
   * **Alasan "Lupa catat penjualan":** Bila selisih negatif dengan alasan ini, **G3** menampilkan opsi **"Catat juga sebagai penjualan tunai"** (aktif secara default) yang membuat transaksi `sale_cash` bersumber `opname` dalam transaksi atomik yang sama, agar omzet dan laporan tetap konsisten.
   * **Sesi Jalur Suara:** Agen memakai tool `startStockOpname` dan `recordPhysicalCount` (keduanya tanpa persetujuan karena belum mengubah stok) yang menyimpan progres di `stock_opname_sessions`. Sesi `in_progress` dapat dilanjutkan dalam 24 jam dari **Komponen G1** (kartu *"Lanjutkan Opname"*) atau lewat suara; sesi yang berakhir diselesaikan dengan `applyStockAdjustment`.
   * **Produk bertanda "perlu dicek"** (dari penjualan dengan stok tidak cukup, Bagian 6 Alur 5) diurutkan paling atas pada daftar **G2**.

### 7.3 Kebutuhan Endpoint API & Logika Backend (Halaman 3)

| Endpoint / Tool | Method / Jenis | Fungsi & Logika Backend |
| ----- | ----- | ----- |
| `/api/products` | `GET`, `POST` | `GET`: Mengambil daftar produk `store_id` aktif dengan filter pencarian (`pg_trgm`), kategori, dan status stok. `POST`: Validasi **Zod** dan simpan produk baru. |
| `/api/products/check-similar` | `GET` | Menggunakan ekstensi `pg_trgm` PostgreSQL untuk mencari produk dengan tingkat kemiripan nama ≥ 0.4 pada `store_id` aktif guna mencegah duplikasi. |
| `/api/products/:id` | `PATCH`, `DELETE` | `PATCH`: Memperbarui detail/harga produk (**[v2.1]** tidak menerima perubahan `stock`; gunakan `adjust-stock`, opname, atau penerimaan barang). `DELETE`: Wajib validasi **PIN 6 digit** (`bcrypt`), ditolak `409` bila produk masih ada di PO `waiting`, melakukan *soft-delete* (`is_active = false`), dan mencatat audit log. |
| `/api/products/:id/adjust-stock` | `POST` | **[v2.1]** Koreksi stok manual `{ newStock, reason }` (alasan wajib) → memperbarui stok, menyimpan `stock_adjustments` (`reason = 'manual_edit'`), dan menulis audit log secara atomik. |
| `/api/suppliers` | `GET`, `POST` | `GET`: Mengambil daftar supplier beserta `specialty_categories` dan riwayat harga kulakan terakhir (*last known price*). `POST`: Menambah supplier baru dengan `specialty_categories` secara atomik. |
| `/api/suppliers/:id` | `PATCH`, `DELETE` | `PATCH`: Memperbarui nama, WA, catatan, dan `specialty_categories` supplier. `DELETE`: Validasi **PIN 6 digit**, menonaktifkan supplier secara aman. |
| `/api/stock-opname/start` | `POST` | Membuat sesi opname baru berdasarkan filter kategori dan mengambil *snapshot* stok sistem saat ini. |
| `/api/stock-opname/:sessionId/submit` | `POST` | Menerima daftar `{ productId, physicalStock, reason }` (**[v2.1]** plus opsi `recordAsSale` per item berselisih negatif), memperbarui stok produk berdasarkan selisih terhadap *snapshot*, menyimpan log `stock_adjustments`, membuat transaksi `sale_cash` bersumber `opname` bila diminta, dan mencatat `agent_audit_logs` dalam satu transaksi atomik. |
| `/api/stock-opname` | `GET` | **[v2.1]** Daftar sesi opname (riwayat `submitted` dan sesi `in_progress` yang bisa dilanjutkan) milik `store_id` aktif. |
| `findRelevantSuppliers` | *DeepSeek Tool (Read-Only)* | Menjalankan logika **3-Tier Matching** (riwayat harga produk → kecocokan `specialty_categories` → fallback belum ada supplier) untuk merekomendasikan supplier yang relevan dan mengembalikan harga referensi terakhir bila ada. |
| `addProductViaVoice` | *DeepSeek Tool (HITL Low)* | Dipanggil agen saat user menambah produk lewat suara. Mengecek produk mirip terlebih dahulu sebelum menampilkan kartu konfirmasi di **Komponen Global E2**. |
| `applyStockAdjustment` | *DeepSeek Tool (HITL Medium)* | Dipanggil agen di akhir sesi stok opname suara untuk menampilkan pratinjau selisih dan meminta konfirmasi layar sebelum memperbarui stok secara atomik. |
| `checkSimilarProduct` | *DeepSeek Tool (Read-Only)* | **[v2.1]** Mencari produk mirip via `pg_trgm` (≥ 0.4) sebelum `addProductViaVoice`, mengembalikan kandidat untuk klarifikasi/penggabungan. |
| `getProductStock` | *DeepSeek Tool (Read-Only)* | **[v2.1]** Menjawab pertanyaan stok (*"Stok Aqua berapa?"*, *"Apa saja yang hampir habis?"*) beserta kecepatan jual, tanpa mengubah data. |
| `updateProduct` | *DeepSeek Tool (HITL Low)* | **[v2.1]** Mengubah nama/harga/alias/kategori/batas minimum/supplier utama lewat suara dengan pratinjau nilai lama vs baru. Tidak dapat mengubah stok. |
| `deleteProduct` | *DeepSeek Tool (HITL High)* | **[v2.1]** Menyiapkan penghapusan (*soft-delete*) produk dengan input PIN; mengikuti aturan ketergantungan PO `waiting`. |
| `addSupplier` | *DeepSeek Tool (HITL Low)* | **[v2.1]** Menambah supplier (nama, nomor WA `628...`, sektor) lewat suara, terutama pada Tier 3 saat belum ada supplier cocok; setelah disetujui agen melanjutkan penyusunan PO. |
| `startStockOpname` | *DeepSeek Tool (Sesi, tanpa HITL)* | **[v2.1]** Membuat/melanjutkan sesi opname suara per kategori dan mengembalikan produk berikutnya yang perlu dihitung. |
| `recordPhysicalCount` | *DeepSeek Tool (Sesi, tanpa HITL)* | **[v2.1]** Menyimpan jumlah fisik + alasan selisih per produk ke `stock_opname_sessions`; stok belum berubah sampai `applyStockAdjustment` disetujui. |

## 8. Spesifikasi Detail — Halaman 4: Riwayat Transaksi & Kasbon (`/transaksi`)

**Tujuan:** Menjadi buku catatan digital operasional untuk menelusuri, mengoreksi, atau membatalkan transaksi penjualan (dengan gerbang HITL Risiko Sedang yang menampilkan pratinjau dampak stok & keuangan), serta mengelola daftar piutang kasbon pelanggan, mencatat kasbon baru (manual maupun suara), mencatat pelunasan, dan mengirim draf pesan penagihan WhatsApp (HITL Risiko Tinggi).

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 8.1 Daftar Komponen UI

* **A. Komponen Tab Switcher Transaksi:** Dua tab utama di bagian atas halaman: **Riwayat Penjualan** (default) dan **Buku Kasbon** (mendukung *query param* `?tab=kasbon` dari Beranda).
* **B. Komponen Filter & Pencarian Transaksi (Tab Penjualan):**
  * Input pencarian (*search bar*) dengan *debounce* 300ms untuk mencari berdasarkan nama produk atau nama pelanggan.
  * Baris chip filter **Periode**: `Hari Ini`, `7 Hari`, `Bulan Ini`.
  * Baris chip filter **Jenis & Status**: `Semua`, `Tunai`, `Kasbon`, `Pelunasan` **[v2.1]**, `Dibatalkan`.
* **C. Komponen Daftar Kartu Transaksi (Tab Penjualan):** Menarik data *paginated* dari `GET /api/transactions`. Setiap kartu menampilkan:
  * Waktu transaksi (`DD MMM, HH:mm`) dan lencana jenis (`Tunai` / `Kasbon` / `Pelunasan`) serta status (`Selesai`, `Dikoreksi`, `Dibatalkan`).
  * Ringkasan item terjual (misal: *"Nabati Keju 500g (1x), Teh Pucuk (1x)"*).
  * Total nominal transaksi & estimasi laba bersih.
  * Tombol pintas **"Detail / Koreksi"**.
  * *State Kosong:* Menampilkan teks `"Belum ada transaksi pada filter ini."`
* **D. Komponen Bottom Sheet Detail & Koreksi/Pembatalan Transaksi (HITL Risiko Sedang):** Terbuka saat kartu di Komponen C ditekan. Menampilkan:
  * Rincian item, harga satuan, subtotal, dan riwayat jejak koreksi sebelumnya (jika pernah diubah).
  * Dua tombol aksi: **"Ubah Jumlah Item"** (membuka *stepper* `-/+` pada tiap item) dan **"Batalkan Transaksi"**.
  * **Kotak Pratinjau Dampak Real-Time:** Muncul otomatis saat ada perubahan jumlah atau opsi batal dipilih—menunjukkan secara eksplisit berapa stok yang akan dikembalikan/dikurangi dan berapa perubahan omzet/piutang kasbon.
  * Input opsional **Alasan Koreksi/Pembatalan** (contoh: *"Salah sebut jumlah Aqua"*).
  * **[v2.1] Menyesuaikan jenis transaksi:** `Tunai`/`Kasbon` barang → *stepper* jumlah item; `Kasbon` uang → ubah nominal; `Pelunasan` → ubah nominal pembayaran atau batalkan. Koreksi/pembatalan yang membuat sisa utang pelanggan menjadi negatif (utang sudah dibayar sebagian) **ditolak** dengan pesan *"Utang ini sudah dibayar sebagian. Koreksi atau batalkan pelunasan terkait terlebih dahulu."* disertai tombol pintas ke transaksi pelunasan tersebut.
  * Tombol **"Konfirmasi Perubahan"** dan **"Batal"**.
* **E. Komponen Ringkasan & Aksi Massal Kasbon (Tab Kasbon):**
  * Kartu ringkasan menampilkan **Total Piutang Aktif (Rp)** dan **Jumlah Pelanggan Berutang**.
  * Tombol aksi cepat **"Tagih Semua Lewat Jatuh Tempo (WA)"** (aktif jika ada kasbon > 7 hari).
  * Baris chip filter: `Semua`, `Lewat Jatuh Tempo (> 7 Hari)`, `Lunas`.
* **F. Komponen Daftar Kartu Pelanggan Kasbon (Tab Kasbon):** Menarik data dari `GET /api/kasbon`. Setiap kartu menampilkan:
  * Nama Pelanggan dan Nomor WA (jika tersedia).
  * Total sisa utang aktif (`Rp`).
  * **Lencana Umur Utang** (warna merah jika utang tertua > 7 hari, kuning jika 4–7 hari, abu-abu jika ≤ 3 hari).
  * Info status penagihan terakhir (misal: *"Terakhir ditagih 3 hari lalu"*).
  * Dua tombol aksi: **"Catat Bayar"** dan **"Tagih WA"**.
  * **[v2.1]** Badge **"Nomor WA belum ada"** bila `customers.phone` kosong. Mengetuk area kartu (di luar tombol) membuka **Komponen I (Detail Pelanggan)**. Tombol **"Tagih WA"** pada pelanggan tanpa nomor tidak langsung membuka **H**, melainkan membuka **Komponen I** terfokus pada input Nomor WA dengan pesan *"Isi nomor WA dulu untuk menagih"*.
* **G. Komponen Bottom Sheet Catat Pelunasan Kasbon (HITL Risiko Rendah):** Terbuka saat tombol **"Catat Bayar"** ditekan. Menampilkan sisa utang saat ini, input nominal pembayaran (`numeric`), tombol pintas **"Lunas Penuh"**, pratinjau sisa utang setelah bayar, dan tombol **"Simpan Pembayaran"**.
* **H. Komponen Bottom Sheet Draf Penagihan WhatsApp (HITL Risiko Tinggi):** Terbuka saat tombol **"Tagih WA"** (individu) atau **"Tagih Semua Lewat Jatuh Tempo"** (massal) ditekan. Menampilkan:
  * Daftar 1 atau beberapa draf pesan WA sopan yang disusun agen berisi nominal & rincian utang (teks pesan dapat diedit langsung oleh pemilik sebelum dikirim).
  * Alasan agen (*reasoning*, misal: *"Utang Bu Siti sudah melewati 9 hari sejak transaksi terakhir"*).
  * Input **PIN 6 digit** + tombol **"Approve & Kirim WA"** dan **"Tolak"**.
* **I. Komponen Bottom Sheet Detail Pelanggan Kasbon [v2.1]:** Terbuka saat kartu di Komponen F diketuk. Menampilkan **Nama** & **Nomor WA** (dapat diedit inline, format `628...`, tervalidasi **Zod** → `PATCH /api/customers/:id`), **rincian utang aktif** (tanggal, ringkasan barang/nominal, umur tiap entri kasbon), **riwayat pembayaran** (tanggal, nominal, tombol koreksi yang menuju Komponen D), status penagihan terakhir (tanggal & hasil `terkirim`/`gagal`/`simulasi`), serta tombol **"Catat Bayar"** dan **"Tagih WA"**. Menjadi tempat melengkapi nomor WA pelanggan yang dibuat tanpa nomor (lewat suara maupun form manual).
* **J. Tombol "+ Catat Kasbon" & Bottom Sheet Catat Kasbon Manual (HITL Risiko Rendah) [v2.1]:** Tombol di pojok kanan atas Tab Kasbon yang membuka *Bottom Sheet* form manual. Jalur suara/teks tetap tersedia lewat chip `Catat Kasbon` di Beranda dan **Komponen Global D/E**. Form memuat:
  * Pilihan jenis (*segmented control*): **Utang Barang** atau **Utang Uang**.
  * Input **Nama Pelanggan** dengan saran otomatis dari pelanggan yang sudah ada (`pg_trgm`, *debounce* 300ms). Memilih saran memakai pelanggan eksisting; mengetik nama baru membuat pelanggan baru. Jika nama mirip dengan pelanggan eksisting, muncul banner kuning *"Maksud Anda Bu Siti?"* dengan tombol **"Pakai yang Ada"** atau **"Buat Pelanggan Baru"**.
  * Input **Nomor WA** (opsional, format `628...`; terisi otomatis untuk pelanggan eksisting). Jika dikosongkan, pelanggan tampil dengan badge *"Nomor WA belum ada"* dan dapat dilengkapi di **Komponen I**.
  * **Utang Barang:** pencarian produk (nama/alias, produk nonaktif tidak muncul), *stepper* jumlah, harga jual satuan otomatis dari katalog, subtotal & total. Jika jumlah melebihi stok, tampil peringatan inline per item dan tombol simpan nonaktif sampai pengguna menekan **"Samakan dengan Stok Tersedia"** atau mengubah jumlah (stok tidak pernah negatif).
  * **Utang Uang:** input nominal (`numeric`, harus > 0) dan catatan opsional (misal *"pinjam uang belanja"*).
  * **Pratinjau Dampak:** stok yang akan berkurang (untuk barang) serta sisa utang pelanggan sebelum → sesudah.
  * Tombol **"Simpan Kasbon"** (*state loading*) dan **"Batal"**. Form ini sendiri berfungsi sebagai konfirmasi (setara kartu Risiko Rendah), sehingga tidak ada kartu E2 tambahan.

### 8.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Koreksi atau Pembatalan Transaksi (HITL Risiko Sedang)
1. **Aksi di Komponen C → D:** Pengguna menekan kartu transaksi di **Komponen C** → **Komponen D** terbuka menampilkan rincian transaksi.
2. **Pratinjau Dampak:** Pengguna memilih **"Ubah Jumlah Item"** (mengubah jumlah via *stepper*) atau **"Batalkan Transaksi"**. **Kotak Pratinjau Dampak** langsung menghitung selisih stok dan selisih pemasukan/kasbon di layar.
3. **Eksekusi Backend:** Pengguna menekan **"Konfirmasi Perubahan"** → frontend memanggil `POST /api/transactions/:id/correct` atau `POST /api/transactions/:id/cancel` → dalam 1 transaksi atomik PostgreSQL, backend mengembalikan/menyesuaikan stok produk, memperbarui catatan keuangan/piutang, menyimpan jejak koreksi, dan menulis ke `agent_audit_logs`.
4. **Penyelesaian:** **Komponen D** tertutup, **Komponen Global G (Toast)** menampilkan `"Transaksi berhasil diperbarui"`, dan **Komponen C** otomatis *refetch*.
5. **[v2.1] Berlaku untuk Semua Jenis Transaksi:** Endpoint `correct`/`cancel` menerima `sale_cash`, `sale_kasbon`, `kasbon_money`, dan `kasbon_payment`. Membatalkan transaksi bersumber `opname` mengembalikan stok sekaligus membatalkan penyesuaian terkait. Pratinjau dampak selalu menyebut efek ke stok, omzet/kas masuk, dan sisa utang pelanggan sebelum tombol **"Konfirmasi Perubahan"** aktif.

#### Alur 2: Mencatat Pelunasan Kasbon (Manual & Suara)
1. **Jalur Manual (Komponen F → G):** Pengguna menekan **"Catat Bayar"** di **Komponen F** → **Komponen G** terbuka → pengguna mengisi nominal atau tekan **"Lunas Penuh"** lalu **"Simpan Pembayaran"** → memanggil `POST /api/kasbon/:customerId/pay`.
2. **Jalur Suara:** Pengguna mengucapkan *"Bu Siti bayar sepuluh ribu"* via **Komponen Global D** → DeepSeek memanggil *tool* `recordKasbonPayment` → **Komponen Global E2** menampilkan konfirmasi (HITL Rendah) → setelah disetujui, backend mengurangi saldo piutang, mencatat pemasukan kas, menandai lunas jika sisa = 0 secara atomik, dan memperbarui **Komponen E & F**.
3. **[v2.1] Validasi Nominal:** Nominal pembayaran harus > 0. Jika melebihi sisa utang, **Komponen G** menampilkan *"Melebihi sisa utang (Rp15.000). Pakai 'Lunas Penuh'?"* dan jalur suara membuat Jarvis menanyakan hal yang sama; kelebihan bayar tidak pernah disimpan sebagai saldo kredit. Nama pelanggan yang mirip diklarifikasi lebih dulu (`pg_trgm` pada nama pelanggan).

#### Alur 3: Penagihan Kasbon via WhatsApp (Individu & Massal — HITL Risiko Tinggi)
1. **Penyusunan Draf:** Pengguna menekan **"Tagih WA"** di **Komponen F** atau **"Tagih Semua Lewat Jatuh Tempo"** di **Komponen E** (atau via suara: *"Tagih semua yang utangnya lewat seminggu"*) → memanggil `POST /api/kasbon/draft-reminders` → **Komponen H** terbuka menampilkan draf pesan sopan per pelanggan.
2. **Persetujuan & Pengiriman:** Pengguna meninjau/mengedit teks pesan, memasukkan **PIN 6 digit**, lalu menekan **"Approve & Kirim WA"** → `POST /api/kasbon/send-reminders` memverifikasi `pin_hash`, mengirim pesan via WA Gateway (atau menyimpan ke **Simulasi Inbox WA** jika `whatsapp_mode = 'sandbox'`), memperbarui `last_reminded_at`, dan mencatat ke `agent_audit_logs`.
3. **Penyelesaian:** **Komponen H** tertutup, **Komponen Global G (Toast)** menampilkan jumlah pesan terkirim, dan status penagihan pada **Komponen F** terbarui.
4. **[v2.1] Pelanggan Tanpa Nomor & Kegagalan Kirim:** Pada penagihan massal, pelanggan tanpa nomor WA tidak dibuatkan draf dan tampil di bagian **"Dilewati (tanpa nomor)"** pada **Komponen H** dengan tautan ke **Komponen I**. Hasil kirim dicatat **per pesan** (`sent` / `failed` / `simulated` untuk Sandbox); `last_reminded_at` hanya diperbarui untuk pesan `sent`/`simulated`. Jika ada yang gagal, **Komponen H** tetap terbuka menampilkan hasil per penerima beserta tombol **"Kirim Ulang yang Gagal"** (memakai PIN yang sama selama sheet terbuka) dan toast *"2 terkirim, 1 gagal"*; audit mencatat `execution_result` rinci per pesan.

#### Alur 4 **[v2.1]**: Mencatat Kasbon Baru (Manual & Suara)

1. **Jalur Manual (Komponen J):** Pengguna menekan **"+ Catat Kasbon"** → memilih **Utang Barang** atau **Utang Uang** → mengisi nama pelanggan (memilih saran atau membuat baru), nomor WA (opsional), serta item/nominal → meninjau **Pratinjau Dampak** → menekan **"Simpan Kasbon"** → memanggil `POST /api/kasbon`.
2. **Proses Backend:** Memakai layanan domain yang sama dengan `recordKasbon`. Dalam 1 transaksi atomik PostgreSQL: validasi **Zod**, membuat pelanggan baru bila perlu (beserta `customers.phone`), memotong stok (untuk utang barang; ditolak `409` jika stok tidak cukup), menambah saldo piutang, menyimpan transaksi `sale_kasbon` atau `kasbon_money` bersumber `manual`, dan menulis `agent_audit_logs` (pemicu `Manual`).
3. **Penyelesaian:** *Bottom Sheet* tertutup, **Komponen Global G (Toast)** menampilkan `"Kasbon Bu Siti Rp15.000 tersimpan"`, **Komponen E & F** otomatis *refetch*, transaksi muncul di Tab Riwayat Penjualan dengan lencana `Kasbon`, dan Beranda (A3, Komponen D) diperbarui lewat *query invalidation* (`['dashboard', 'kasbon']`).
4. **Jalur Suara:** Pengguna menekan chip `Catat Kasbon` atau berbicara *"Bu Siti kasbon Nabati keju dua"* → `recordKasbon` → **Komponen Global E2** (Risiko Rendah) → setelah **"OK / Simpan"**, hasilnya identik dengan jalur manual. Penanganan pengecualian jalur suara (produk tidak ditemukan, stok tidak cukup, nama mirip) mengikuti Bagian 6 Alur 5.
5. **Pengecualian Jalur Manual:** Nominal ≤ 0 atau item kosong → tombol simpan nonaktif; nomor WA berformat salah → pesan *error inline*; saat offline → tombol simpan dinonaktifkan sesuai aturan offline Komponen Global (Alur 4); kasbon yang sudah tersimpan dapat dikoreksi/dibatalkan lewat Alur 1 Halaman ini.

### 8.3 Kebutuhan Endpoint API & Tool (Halaman 4)

| Endpoint / Tool | Method / Jenis | Fungsi & Logika Backend |
| :--- | :--- | :--- |
| `/api/transactions` | `GET` | Daftar transaksi *paginated* milik `store_id` aktif dengan filter pencarian, periode, dan jenis/status. |
| `/api/transactions/:id/correct` | `POST` | Koreksi jumlah item (penjualan) atau nominal (kasbon uang/pelunasan); hitung selisih dan perbarui stok, keuangan/piutang, serta audit log secara atomik. **[v2.1]** Ditolak `409` bila hasilnya membuat sisa utang pelanggan negatif. |
| `/api/transactions/:id/cancel` | `POST` | Batalkan transaksi (semua jenis); kembalikan seluruh stok & balikkan catatan pemasukan/piutang secara atomik + audit log. **[v2.1]** Ditolak `409` bila pembatalan kasbon membuat sisa utang negatif; pembatalan transaksi bersumber `opname` ikut membatalkan penyesuaian terkait. |
| `/api/kasbon` | `GET`, `POST` | `GET`: Daftar pelanggan kasbon, total sisa utang, umur utang tertua, dan status penagihan terakhir. **[v2.1]** `POST`: Mencatat kasbon baru dari form manual `{ customerId? \| customerName, customerPhone?, type: 'items' \| 'money', items?: [{ productId, qty }], amount?, note? }` secara atomik (membuat pelanggan bila perlu, potong stok bila barang, tambah piutang, simpan transaksi, tulis audit `Manual`). |
| `/api/kasbon/:customerId` | `GET` | **[v2.1]** Detail 1 pelanggan: nomor WA, rincian utang aktif per entri, riwayat pembayaran, dan riwayat penagihan (status per pesan). |
| `/api/customers/:id` | `PATCH` | **[v2.1]** Memperbarui nama dan nomor WA pelanggan (validasi **Zod**, format `628...`), terisolasi per `store_id`, dan mencatat audit log. |
| `/api/customers` | `GET` | **[v2.1]** Pencarian pelanggan (`?q=`, `pg_trgm`, maks. 8 hasil, terisolasi per `store_id`) untuk saran nama di form Catat Kasbon, termasuk nomor WA dan sisa utang saat ini.
| `/api/kasbon/:customerId/pay` | `POST` | Catat pelunasan sebagian/penuh secara atomik, kurangi piutang, dan catat pemasukan kas. |
| `/api/kasbon/draft-reminders` | `POST` | Menyusun draf pesan WA sopan untuk 1 pelanggan atau seluruh pelanggan yang utangnya melewati batas hari. **[v2.1]** Pelanggan tanpa nomor WA dikembalikan pada daftar `skipped` (tanpa draf). |
| `/api/kasbon/send-reminders` | `POST` | Validasi PIN 6 digit (`bcrypt`), kirim pesan WA (patuh `whatsapp_mode` Sandbox/Real), catat `last_reminded_at` & audit log. **[v2.1]** Mengembalikan hasil per pesan (`sent`/`failed`/`simulated`), memperbarui `last_reminded_at` hanya untuk yang berhasil, dan mendukung pengiriman ulang untuk yang gagal. |
| `recordKasbonPayment` | *DeepSeek Tool (HITL Low)* | Mencatat pembayaran kasbon lewat suara setelah konfirmasi ringkas. |
| `sendKasbonReminders` | *DeepSeek Tool (HITL High)* | Menyusun dan mengirim pengingat kasbon WA setelah validasi PIN 6 digit. |
| `getKasbonBalance` | *DeepSeek Tool (Read-Only)* | **[v2.1]** Menjawab *"Utang Bu Siti berapa?"* / *"Siapa saja yang utangnya lewat seminggu?"* tanpa mengubah data. |
| `updateCustomerContact` | *DeepSeek Tool (HITL Low)* | **[v2.1]** Menyimpan/mengubah nomor WA pelanggan lewat suara (dipakai sebelum menyusun draf penagihan bila nomor kosong). |

---

## 9. Spesifikasi Detail — Halaman 5: Restock Proaktif & Pesanan Supplier (`/restock`)

**Tujuan:** Pusat kendali agen restock proaktif (*task decomposition*): memantau kecepatan jual (*sales velocity*), mencocokkan supplier khusus sektor (**3-Tier Matching**), menyusun draf *Purchase Order* (PO) + kirim WhatsApp ke supplier (HITL Risiko Tinggi + PIN), memantau pesanan berstatus `"Menunggu Barang"`, serta mencatat penerimaan barang datang untuk memperbarui stok dan **Harga Referensi Dinamis** secara otomatis.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 9.1 Daftar Komponen UI

* **A. Komponen Tab Switcher Restock:** Tiga tab utama: **Perlu Restock** (default), **Menunggu Barang**, dan **Riwayat PO**.
* **B. Komponen Kartu Pemicu Agen Restock Proaktif (Tab Perlu Restock):** Menampilkan ringkasan jumlah produk kritis yang segera habis beserta tombol utama **"Minta Jarvis Susun Pesanan Semua"** untuk memicu perencanaan multi-produk sekaligus.
* **C. Komponen Daftar Kartu Produk Hampir Habis (Tab Perlu Restock):** Menarik data dari `GET /api/restock/recommendations`. Setiap kartu menampilkan:
  * Nama produk + varian dan kategori sektor.
  * Sisa stok saat ini, kecepatan jual (`laku X/hari`), dan estimasi habis (`±Y hari lagi`).
  * Saran jumlah beli dari agen.
  * **Rekomendasi Supplier Khusus Sektor** (hasil *3-Tier Matching*) beserta **Harga Referensi Terakhir** (jika pernah kulakan sebelumnya) atau label *"Harga mengikuti konfirmasi supplier"*.
  * Tombol **"Buat Draf PO"**.
  * **[v2.1] Kondisi *Sudah Dipesan*:** Produk yang sudah ada di PO `waiting` keluar dari daftar utama dan muncul pada bagian *"Sudah Dipesan (n)"* (ringkas) berisi tautan ke Tab Menunggu Barang, sehingga tidak terjadi PO ganda.
  * **[v2.1] Kondisi *Belum Ada Supplier Cocok*:** Kartu menampilkan label tersebut dan tombol **"Tambah Supplier"** (membuka Bottom Sheet Form Supplier dari Halaman 3 dengan sektor terisi kategori produk). Setelah supplier disimpan, **Komponen D** otomatis terbuka dengan supplier baru (Alur 4).
* **D. Komponen Bottom Sheet Draf PO & Kirim WA (HITL Risiko Tinggi):** Terbuka saat **"Buat Draf PO"** atau pemicu agen ditekan. Menampilkan:
  * Dropdown **Supplier Tujuan** (otomatis terisi supplier khusus sektor, tetap dapat diganti manual).
  * Daftar item pesanan dengan *stepper* `-/+` untuk mengubah jumlah beli.
  * **Estimasi Total Biaya** (dihitung dari harga referensi terakhir, atau menampilkan *"Menunggu konfirmasi harga dari supplier"* jika belum ada riwayat harga).
  * **Kotak Alasan Agen (*Reasoning*):** Menjelaskan dasar rekomendasi (misal: *"Nabati Keju 500g laku 12/hari, stok sisa 15; Agen Sumber Snack adalah supplier khusus sektor Snack dengan harga terakhir Rp2.000/pcs"*).
  * Pratinjau **Teks Pesan WhatsApp** ke supplier (dapat diedit langsung).
  * Input **PIN 6 digit** + tombol **"Approve & Kirim WA ke Supplier"** dan **"Tolak"**.
  * **[v2.1] Multi-Supplier:** Bila perintah mencakup produk dari beberapa supplier (misal **"Minta Jarvis Susun Pesanan Semua"**), draf dipisah **satu PO per supplier** dan tampil sebagai *carousel* "Draf 1/N" (perilaku Antrean Persetujuan Komponen Global E2); tombol **"Approve & Kirim Semua (N PO)"** meminta PIN satu kali.
* **E. Komponen Daftar Kartu Pesanan Aktif (Tab Menunggu Barang):** Menarik data dari `GET /api/purchase-orders?status=waiting`. Setiap kartu menampilkan nama supplier, tanggal kirim WA, daftar item yang dipesan, status `Menunggu Barang`, tombol **"Terima Barang Datang"**, dan tombol **"Batalkan PO"**.
  * **[v2.1] Status kirim WA:** lencana `Terkirim` / `Simulasi` / `Gagal Kirim`. Pada `Gagal Kirim` tampil tombol **"Kirim Ulang"** (PIN) dan **"Buka via WhatsApp"** (tautan `wa.me` berisi teks pesan untuk dikirim manual).
  * **[v2.1] "Catat Konfirmasi Harga":** tombol kecil untuk mengisi total harga yang dikonfirmasi supplier lewat WA (`PATCH /api/purchase-orders/:id/quote`). Nilainya tampil sebagai *Total Dikonfirmasi* dan menjadi nilai awal otomatis di **Komponen F**.
  * **[v2.1] Status Parsial:** PO yang baru diterima sebagian tetap berada di tab ini berstatus `Menunggu Sisa` dengan sisa jumlah per item.
  * **[v2.1] "Batalkan PO":** dialog konfirmasi + tautan opsional **"Beritahu Supplier via WhatsApp"** (`wa.me`, dikirim manual oleh pemilik sehingga tidak melalui gateway dan tidak memerlukan PIN).
  * **[v2.1] Tombol "+ Barang Masuk Langsung"** di bagian atas tab ini membuka **Komponen H**.
* **F. Komponen Bottom Sheet Penerimaan Barang Datang (Update Stok & Harga Dinamis):** Terbuka saat **"Terima Barang Datang"** ditekan. Menampilkan:
  * Daftar item pada PO beserta input **Jumlah Diterima Aktual** (default sesuai jumlah pesan).
  * Input **Total Biaya Nota dari Supplier (Rp)** (atau harga beli satuan per item).
  * Pratinjau otomatis **Harga Modal Baru** per item yang akan diperbarui ke katalog produk dan disimpan sebagai **Harga Referensi Terakhir** supplier tersebut.
  * Tombol **"Konfirmasi Barang Masuk"**.
  * **[v2.1] Satuan & Konversi:** Jumlah dan harga dapat diisi dalam **Satuan Kulakan** (misal `3 dus`); pratinjau menampilkan konversi otomatis ke Satuan Jual (`72 botol`) dan harga per Satuan Jual. Stok bertambah dan **Harga Modal** diperbarui per Satuan Jual (aturan: Harga Modal baru = harga beli satuan terakhir; pemilik dapat mengubah angkanya di pratinjau sebelum konfirmasi).
  * **[v2.1] Pembagian Total Nota:** Bila hanya *Total Biaya Nota* yang diisi, total dibagi ke item secara proporsional terhadap `jumlah diterima × harga referensi terakhir` (jika ada), atau terhadap jumlah unit bila belum ada referensi; hasilnya dapat diedit per item.
  * **[v2.1] Penerimaan Parsial:** Jika jumlah diterima < jumlah dipesan, muncul pilihan **"Tutup PO (sisa dibatalkan)"** atau **"Tunggu Sisa Pengiriman"** (PO `Menunggu Sisa`). Tombol **"+ Item di Luar Pesanan"** menambahkan produk yang datang tetapi tidak ada di PO.
* **G. Komponen Daftar Riwayat PO (Tab Riwayat PO):** Menarik data dari `GET /api/purchase-orders?status=completed,cancelled`, menampilkan daftar PO selesai/dibatalkan beserta tanggal terima dan total biaya aktual.
  * **[v2.1]** Setiap PO bertanda sumber (`Pesanan Agen` / `Langsung`) dan status akhir (`Selesai` / `Selesai Sebagian` / `Dibatalkan`), serta dapat diketuk untuk melihat detail item, jumlah diterima, harga satuan aktual, dan status WA.
* **H. Komponen Bottom Sheet Barang Masuk Langsung (Tanpa PO) [v2.1]:** Dibuka dari tombol **"+ Barang Masuk Langsung"** di Tab Menunggu Barang (atau tombol **"Catat Barang Masuk"** pada kartu produk di Halaman 3). Memuat pilihan Supplier (opsional, atau *"Beli di pasar/toko"*), daftar item + jumlah (Satuan Kulakan/Jual), Total Biaya Nota, dan pratinjau Harga Modal Baru yang sama dengan **Komponen F**. Untuk kulakan langsung yang umum dilakukan pemilik warung tanpa PO.

### 9.2 Alur Interaksi End-to-End Antar Komponen

#### Alur 1: Perencanaan & Penyusunan Draf PO oleh Agen (*Task Decomposition*)
1. **Pemicu:** Pengguna menekan **"Buat Draf PO"** di **Komponen C**, menekan **"Minta Jarvis Susun Pesanan Semua"** di **Komponen B**, atau berbicara *"Stok minuman hampir habis, urus"* via **Komponen Global D**.
2. **Orkestrasi DeepSeek:** Backend mengaktifkan *thinking mode* pada DeepSeek-V4.1-Flash dan menjalankan rantai *tool*: `checkLowStock()` → `findRelevantSuppliers()` (*3-Tier Matching*, mengelompokkan produk satu sektor ke 1 supplier spesialis) → `draftPurchaseOrder()`.
3. **Tampilan Draf:** **Komponen D** (atau **Komponen Global E2**) terbuka menampilkan draf PO lengkap dengan alasan agen dan teks pesan WA.

#### Alur 2: Persetujuan & Pengiriman WA ke Supplier (HITL Risiko Tinggi)
1. **Aksi di Komponen D:** Pengguna meninjau/mengubah jumlah beli atau teks WA, memasukkan **PIN 6 digit**, lalu menekan **"Approve & Kirim WA ke Supplier"**.
2. **Proses Backend (`POST /api/purchase-orders`):** Validasi `pin_hash`, simpan PO berstatus `waiting` ke PostgreSQL, kirim pesan WA melalui WA Gateway (atau simpan ke **Simulasi Inbox WA** jika `whatsapp_mode = 'sandbox'`), dan catat ke `agent_audit_logs`.
3. **Penyelesaian:** **Komponen D** tertutup, **Komponen Global G (Toast)** menampilkan `"Pesanan terkirim ke [Nama Supplier]"`, dan PO langsung muncul di **Komponen E (Tab Menunggu Barang)**.
4. **[v2.1] Jika Pengiriman WA Gagal (Mode Real):** PO tetap tersimpan berstatus `waiting` dengan `wa_status = 'failed'` (stok & keuangan tidak berubah), toast menampilkan *"Pesanan tersimpan, tetapi WA belum terkirim. Coba kirim ulang."*, dan kartu di **Komponen E** menampilkan tombol **Kirim Ulang** (`POST /api/purchase-orders/:id/resend-wa`, PIN) serta **Buka via WhatsApp**. Audit mencatat `execution_result: po_saved_wa_failed`. Pada Mode Sandbox pesan disimpan ke Simulasi Inbox dengan `wa_status = 'simulated'`.

#### Alur 3: Penerimaan Barang Datang & Belajar Harga Referensi Otomatis
1. **Aksi di Komponen E → F (atau via Suara):** Saat barang tiba, pengguna menekan **"Terima Barang Datang"** di **Komponen E** (atau bicara *"Nabati keju 20 dari Agen Sumber Snack datang, total 40 ribu"*) → **Komponen F** terbuka.
2. **Eksekusi Atomik (`POST /api/purchase-orders/:id/receive`):** Pengguna mengisi jumlah aktual & total nota lalu menekan **"Konfirmasi Barang Masuk"**. Dalam 1 transaksi atomik PostgreSQL, backend:
   * Menambah stok produk sesuai jumlah diterima.
   * Menghitung & memperbarui harga modal produk (`cost_price`).
   * Menyimpan harga beli satuan ke tabel **Harga Referensi Terakhir** supplier untuk perbandingan siklus restock berikutnya.
   * Mengubah status PO menjadi `completed` dan mencatat ke `agent_audit_logs`.
3. **Penyelesaian:** PO berpindah dari **Komponen E** ke **Komponen G (Riwayat PO)** dan **Komponen Global G (Toast)** menampilkan `"Stok & harga modal berhasil diperbarui"`.
4. **[v2.1] Pencocokan PO pada Jalur Suara:** Untuk `receiveRestockViaVoice`, agen mencari PO `waiting` dari supplier yang disebut yang memuat produk tersebut. Tepat satu → dipakai; lebih dari satu → Jarvis bertanya PO yang mana; tidak ada → Jarvis menawarkan *"Tidak ada pesanan menunggu. Catat sebagai barang masuk langsung?"* (Alur 5).

#### Alur 4 **[v2.1]**: Restock Tanpa Supplier Cocok (Tier 3)

1. **Aksi di Komponen C:** Pada kartu *Belum Ada Supplier Cocok*, pengguna menekan **"Tambah Supplier"** → Bottom Sheet Form Supplier (reuse Halaman 3 Komponen F) terbuka dengan sektor terisi → **"Simpan"** (`POST /api/suppliers`).
2. **Lanjutan Otomatis:** Sheet tertutup dan **Komponen D** terbuka dengan supplier baru sebagai Supplier Tujuan → lanjut ke Alur 2 (PIN & kirim WA).
3. **Jalur Suara:** Lihat Halaman 3 Alur 3 langkah 4 (`addSupplier` lalu penyusunan PO otomatis dilanjutkan).
4. **Jika Pengguna Tidak Menambah Supplier:** Produk tetap di daftar dengan label *Belum Ada Supplier Cocok*; tidak ada PO yang dibuat tanpa supplier.

#### Alur 5 **[v2.1]**: Barang Masuk Langsung & Penerimaan Parsial

1. **Barang Masuk Langsung (tanpa PO):** Pengguna menekan **"+ Barang Masuk Langsung"** → **Komponen H** → mengisi supplier (opsional), item, jumlah, dan total nota → **"Konfirmasi Barang Masuk"** → `POST /api/purchase-orders/direct-receive`. Dalam 1 transaksi atomik: membuat PO bersumber `direct` berstatus langsung `completed`, menambah stok, memperbarui harga modal, merekam Harga Referensi Terakhir supplier (jika supplier dipilih), dan menulis audit log. PO muncul di **Komponen G** bertanda `Langsung`; toast `"Stok & harga modal berhasil diperbarui"`.
2. **Penerimaan Parsial:** Pada **Komponen F**, jika jumlah diterima < dipesan dan pengguna memilih **"Tunggu Sisa Pengiriman"**, PO berstatus `Menunggu Sisa`; stok hanya bertambah sebesar jumlah diterima dan Harga Referensi direkam dari bagian yang diterima. Penerimaan berikutnya memakai alur yang sama sampai sisa nol atau PO ditutup manual lewat **"Tutup PO"**.
3. **Barang di Luar Pesanan:** Item tambahan dari **"+ Item di Luar Pesanan"** harus berupa produk yang ada di katalog; bila belum ada, tombol **"Tambah Produk"** membuka Halaman 3 Komponen D lalu kembali ke sheet penerimaan.

### 9.3 Kebutuhan Endpoint API & Tool (Halaman 5)

| Endpoint / Tool | Method / Jenis | Fungsi & Logika Backend |
| :--- | :--- | :--- |
| `/api/restock/recommendations` | `GET` | Menghitung *sales velocity* (7–14 hari), estimasi hari habis, saran jumlah beli, dan pencocokan supplier 3-Tier. **[v2.1]** Produk nonaktif dikecualikan; produk di PO `waiting` dipisah ke kelompok *Sudah Dipesan*; produk tanpa supplier cocok ditandai `no_supplier`; harga referensi ditampilkan per Satuan Kulakan dan per Satuan Jual. |
| `/api/purchase-orders` | `GET`, `POST` | `GET`: Daftar PO per status (`waiting`, `partial`, `completed`, `cancelled`). `POST`: Validasi PIN 6 digit, simpan PO, kirim WA ke supplier (Sandbox/Real), catat audit log. **[v2.1]** Menerima array `orders[]` dengan satu PIN (Approve Semua), menyimpan `wa_status` (`simulated`/`sent`/`failed`), dan tetap menyimpan PO bila WA gagal. |
| `/api/purchase-orders/direct-receive` | `POST` | **[v2.1]** Barang masuk langsung tanpa PO: transaksi atomik membuat PO `source = 'direct'` berstatus `completed`, menambah stok, memperbarui harga modal, merekam harga referensi supplier (jika ada), dan menulis audit log. |
| `/api/purchase-orders/:id/quote` | `PATCH` | **[v2.1]** Menyimpan `quoted_total` (total harga yang dikonfirmasi supplier) pada PO `waiting`/`partial` sebagai nilai awal penerimaan barang. |
| `/api/purchase-orders/:id/resend-wa` | `POST` | **[v2.1]** Kirim ulang WA untuk PO ber-`wa_status = 'failed'`; wajib PIN 6 digit, patuh `whatsapp_mode`, memperbarui `wa_status` dan mencatat audit log. |
| `/api/purchase-orders/:id/receive` | `POST` | Transaksi atomik: tambah stok, update harga modal produk, rekam harga referensi terakhir supplier, ubah status PO ke `completed`. **[v2.1]** Mendukung konversi Satuan Kulakan → Satuan Jual, pembagian total nota, item di luar pesanan, dan penerimaan parsial (`partial`/`Menunggu Sisa` atau tutup dengan sisa dibatalkan). |
| `/api/purchase-orders/:id/cancel` | `POST` | Ubah status PO `waiting`/`partial` menjadi `cancelled` + catat audit log. **[v2.1]** Tidak mengirim WA otomatis; pemilik dapat memakai tautan `wa.me` untuk memberi tahu supplier secara manual. |
| `checkLowStock` | *DeepSeek Tool (Read-Only)* | Mengambil daftar produk kritis beserta kecepatan jualnya. |
| `draftPurchaseOrder` | *DeepSeek Tool (HITL High)* | Menyusun draf PO & teks WA ke supplier khusus sektor untuk disetujui dengan PIN. **[v2.1]** Memecah draf menjadi satu PO per supplier (antrean persetujuan, satu PIN untuk semua) dan, pada Tier 3, memanggil `addSupplier` lalu melanjutkan penyusunan. |
| `receiveRestockViaVoice` | *DeepSeek Tool (HITL Low)* | Mencatat barang datang & total nota lewat suara untuk memperbarui stok dan harga referensi. **[v2.1]** Mencocokkan PO `waiting` berdasarkan supplier + produk (bertanya bila lebih dari satu) dan menawarkan barang masuk langsung bila tidak ada PO. |

---

## 10. Spesifikasi Detail — Halaman 6: Laporan & Analitik (`/laporan`)

**Tujuan:** Menyajikan ringkasan kinerja keuangan warung (pemasukan, modal, keuntungan bersih, total piutang), grafik tren sederhana, daftar produk terlaris & jarang laku (*dead stock*), serta catatan rekomendasi bisnis singkat dari agen—bersifat **100% Read-Only** dan terhubung langsung dengan pertanyaan laporan via suara.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 10.1 Daftar Komponen UI

* **A. Komponen Pemilih Periode & Pemicu Tanya Suara:**
  * Baris chip periode: **Hari Ini** (default), **Kemarin**, **Minggu Ini**, **Bulan Ini**.
  * Tombol pintas **"Tanya Jarvis soal Laporan"** (membuka **Komponen Global E** dalam mode siap dengar pertanyaan analitik).
* **B. Komponen Grid Ringkasan Keuangan (4 Kartu Metrik 2x2):** Menarik data dari `GET /api/reports/summary?period=...`:
  * **Total Pemasukan (Omzet)**
  * **Total Modal (HPP)**
  * **Keuntungan Bersih** (disertai persentase margin)
  * **Total Kasbon Belum Kembali**
* **C. Komponen Grafik Tren Pemasukan & Keuntungan:** Grafik batang/garis responsif mobile (*Recharts*) yang menampilkan tren per jam (untuk periode Hari Ini/Kemarin) atau per hari (untuk Minggu Ini/Bulan Ini), dengan *tooltip* angka saat disentuh.
* **D. Komponen Kartu Produk Terlaris & Jarang Laku (2 Sub-Tab):** Menarik data dari `GET /api/reports/products?period=...`:
  * **Sub-Tab Terlaris (Top 5):** Menampilkan nama produk, total unit terjual, dan kontribusi laba.
  * **Sub-Tab Jarang Laku (*Dead Stock*):** Menampilkan produk dengan 0 atau sangat sedikit penjualan dalam 14 hari terakhir beserta sisa stok mengendap.
* **E. Komponen Kartu Catatan & Rekomendasi Singkat Agen:** Kartu ringkasan berbahasa sehari-hari (contoh: *"Kopi Sachet X tidak laku selama 14 hari terakhir dengan sisa 18 pcs — pertimbangkan untuk menghentikan pembelian ulang"*). Bersifat informatif (*read-only*).

### 10.2 Alur Interaksi End-to-End Antar Komponen

1. **Mengganti Periode (Komponen A → B, C, D, E):** Pengguna menekan chip periode (misal **Minggu Ini**) → frontend memanggil `GET /api/reports/summary?period=week` dan `GET /api/reports/products?period=week` → **Komponen B, C, D, dan E** menampilkan *skeleton* singkat lalu memperbarui seluruh angka, grafik, dan daftar produk.
2. **Tanya Laporan via Suara:** Pengguna menekan **"Tanya Jarvis soal Laporan"** atau langsung berbicara *"Minggu ini barang apa yang paling laku?"* via **Komponen Global D** → DeepSeek memanggil *read-only tool* `getDetailedReport(period, metric)` → membacakan jawaban singkat lewat **Komponen Global E4** (ElevenLabs) sekaligus menyinkronkan chip periode di **Komponen A** jika pengguna sedang berada di halaman `/laporan`.
3. **[v2.1] Navigasi Pintas:** Mengetuk kartu *Total Kasbon Belum Kembali* → `/transaksi?tab=kasbon`; mengetuk baris produk pada Sub-Tab Terlaris/Jarang Laku → `/produk?search=[nama]`. Keduanya hanya navigasi, halaman `/laporan` tetap 100% *read-only*.

### 10.3 Kebutuhan Endpoint API & Tool (Halaman 6)

| Endpoint / Tool | Method / Jenis | Fungsi & Logika Backend |
| :--- | :--- | :--- |
| `/api/reports/summary` | `GET` | Agregasi *read-only* pemasukan, HPP/modal, untung bersih, total piutang, dan deret waktu (*time-series*) grafik sesuai `period` (`today`, `yesterday`, `week`, `month`). |
| `/api/reports/products` | `GET` | Daftar Top 5 produk terlaris, daftar produk jarang laku (14 hari), dan catatan rekomendasi singkat. |
| `getDetailedReport` | *DeepSeek Tool (Read-Only)* | Menjawab pertanyaan suara terkait omzet, untung, produk terlaris, *dead stock*, atau total kasbon tanpa mengubah data apa pun. |
**[v2.1] Definisi Metrik Baku (berlaku sama untuk Beranda, Laporan, `getSalesReport`, dan `getDetailedReport`):**

* **Omzet Penjualan** = nilai seluruh penjualan (tunai + kasbon) yang tidak dibatalkan, setelah koreksi.
* **Kas Masuk** = penjualan tunai + pelunasan kasbon pada periode (ditampilkan sebagai informasi tambahan, bukan pengganti Omzet).
* **Total Modal (HPP)** = Σ (jumlah terjual × harga modal saat transaksi). Harga modal disalin ke baris transaksi ketika dicatat, sehingga perubahan harga modal di kemudian hari tidak mengubah laporan lama.
* **Untung Bersih** = Omzet Penjualan − HPP. Laba kasbon diakui saat penjualan, bukan saat dibayar. Transaksi bersumber `opname` ikut dihitung.
* **Total Kasbon Belum Kembali** = Σ kasbon aktif − Σ pelunasan (tidak pernah negatif).
* **Periode** memakai zona waktu WIB: `Hari Ini`, `Kemarin`, `Minggu Ini` (Senin s.d. hari ini), `Bulan Ini` (tanggal 1 s.d. hari ini). Seluruh *tool* laporan memakai *query service* yang sama dengan endpoint `/api/reports/*` dan `/api/dashboard/summary`.

---

## 11. Spesifikasi Detail — Halaman 7: Riwayat Aktivitas Agen / Audit Trail (`/riwayat-agen`)

**Tujuan:** Menjadi pusat transparansi dan akuntabilitas (*audit trail*) yang mencatat seluruh aktivitas yang dilakukan oleh agen AI **Warung Jarvis** dalam bahasa sehari-hari—mulai dari apa yang ditangkap, alasan di balik setiap usulan, tingkat risiko, siapa yang menyetujui beserta metode persetujuannya, hingga hasil eksekusinya.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 11.1 Daftar Komponen UI

* **A. Komponen Ringkasan Aktivitas Agen (Summary Strip):** 3 kartu mini horizontal yang menarik statistik agregat dari `GET /api/agent-logs/summary`: **Total Aksi Agen**, **Disetujui (Approved)**, dan **Ditolak / Gagal**.
* **B. Komponen Bar Filter & Pencarian Audit Trail:**
  * Input pencarian (*search bar*, *debounce* 300ms) untuk mencari berdasarkan kata kunci perintah, nama produk, pelanggan, atau supplier.
  * Chip filter **Tingkat Risiko**: `Semua`, `Risiko Rendah`, `Risiko Sedang`, `Risiko Tinggi`.
  * Chip filter **Status Eksekusi**: `Semua`, `Berhasil`, `Ditolak`, `Gagal`.
  * Dropdown **Periode**: `Hari Ini`, `7 Hari Terakhir`, `30 Hari Terakhir`.
* **C. Komponen Timeline Daftar Aktivitas Agen:** Daftar kronologis (`created_at DESC`) dari `GET /api/agent-logs` (*paginated*). Tiap kartu menampilkan:
  * Waktu (`DD MMM, HH:mm`) & ikon pemicu (`Suara` / `Teks` / `Proaktif` / `Manual` **[v2.1]**).
  * Lencana **Tingkat Risiko** (`Hijau` = Rendah, `Kuning` = Sedang, `Merah` = Tinggi) dan **Status** (`Berhasil`, `Ditolak`, `Gagal`).
  * Ringkasan bahasa manusia (contoh: *"Mengirim pesan WA pesanan restock ke Agen Tirta Jaya"*).
  * Info persetujuan (misal: *"Disetujui lisan 'OK'"*, *"Disetujui di layar"*, atau *"Disetujui dengan PIN 6 digit"*).
  * Tombol **"Lihat Detail"**.
* **D. Komponen Bottom Sheet Detail Audit Log:** Terbuka saat kartu di Komponen C ditekan, memuat 5 blok terstruktur:
  * **D1. Perintah / Pemicu Awal:** Transkrip suara Groq Whisper atau perintah teks/proaktif.
  * **D2. Alasan & Rencana Agen (*Reasoning*):** Dasar logika agen mengusulkan aksi tersebut.
  * **D3. Detail Aksi & Perubahan Data:** Parameter eksekusi (item, nominal, isi draf WA, atau perbandingan stok sebelum vs sesudah).
  * **D4. Bukti Persetujuan HITL:** Nama penyetuju, tingkat risiko, metode verifikasi, dan *timestamp* persetujuan.
  * **D5. Hasil Eksekusi & Tombol "Lihat Data Terkait":** Status akhir dari DB/WA Gateway + tombol pintas ke `/transaksi` atau `/restock` jika relevan.

### 11.2 Alur Interaksi End-to-End Antar Komponen

1. **Memuat & Menyaring (Komponen A, B, C):** Halaman dibuka memanggil `GET /api/agent-logs/summary` dan `GET /api/agent-logs?period=7d&page=1`. Perubahan filter atau pencarian di **Komponen B** memicu *refetch* **Komponen C**.
2. **Menelusuri Detail & Navigasi Pintas (Komponen C → D):** Pengguna menekan kartu di **Komponen C** → **Komponen D** terbuka dan memuat `GET /api/agent-logs/:id`. Menekan **"Lihat Data Terkait"** di **D5** menutup *sheet* dan mengarahkan ke halaman entitas terkait.
3. **Sinkronisasi Otomatis:** Setiap aksi baru yang disetujui/ditolak di **Komponen Global E2** otomatis meng-invalidate `['agent-logs']` sehingga **Komponen A & C** langsung terbarui *real-time*.

4. **[v2.1] Cakupan Pencatatan:** Setiap aksi tulis menghasilkan satu baris log, baik dari Jarvis maupun dari form/tombol manual (pemicu `Manual`; **D1** menampilkan *"Aksi manual dari [nama halaman]"* dan **D2** menampilkan *"—"*). Status log: `Berhasil`, `Ditolak`, `Gagal`, dan `Kedaluwarsa` (persetujuan tertunda yang tidak ditindaklanjuti; dihitung ke kartu **Ditolak / Gagal** pada **Komponen A** dan ikut filter `Ditolak`). Metode persetujuan yang ditampilkan: *"Disetujui lisan 'OK'"* (`voice_ok`), *"Disetujui di layar"* (`screen`), *"Disetujui dengan PIN 6 digit"* (`pin`), dan *"Aksi manual"* (form UI).
5. **[v2.1] Peta "Lihat Data Terkait" (D5):** transaksi/pelunasan → `/transaksi?id=[id]`; pelanggan/penagihan → `/transaksi?tab=kasbon&customer=[id]`; PO → `/restock?tab=[waiting|history]&po=[id]`; produk → `/produk?search=[nama]&highlight=[id]`; supplier → `/produk?tab=supplier&highlight=[id]`; opname → `/produk?tab=opname&session=[id]`; pengaturan (profil, PIN, WA) → `/pengaturan`. Halaman tujuan membuka *bottom sheet*/kartu terkait bila parameter `id`/`po`/`customer`/`session` tersedia.

### 11.3 Kebutuhan Endpoint API (Halaman 7)

| Endpoint | Method | Fungsi & Logika Backend |
| :--- | :--- | :--- |
| `/api/agent-logs/summary` | `GET` | Menghitung total aksi agen, jumlah disetujui, dan jumlah ditolak/gagal untuk `store_id` aktif sesuai periode. |
| `/api/agent-logs` | `GET` | Daftar *paginated* `agent_audit_logs` terisolasi per `store_id` dengan filter kata kunci, `riskLevel`, `status`, `triggerType` (`voice`/`text`/`proactive`/`manual`), dan periode. |
| `/api/agent-logs/:id` | `GET` | Detail lengkap 1 audit log (`input_transcript`, `agent_reasoning`, `tool_name`, `action_payload`, `approval_method`, `approved_by`, `execution_result`, `related_entity_id`). |

---

## 12. Spesifikasi Detail — Halaman 8: Pengaturan Toko & Integrasi (`/pengaturan`)

**Tujuan:** Memberikan kendali penuh bagi pemilik warung (dan juri di Mode Demo) untuk mengelola profil toko, keamanan **PIN 6 digit**, konfigurasi integrasi **WhatsApp** (Mode Simulasi Inbox vs Real WhatsApp + Nomor Uji Coba Juri), preferensi suara **TTS Jarvis**, serta akses **Reset Demo Data** dan **Logout**.

**Akses Role:** Pemilik Warung (`Owner`) dan `Demo User`. (Dibungkus oleh Komponen Global).

### 12.1 Daftar Komponen UI

* **A. Komponen Kartu Profil Warung & Akun:** Menampilkan `Nama Pemilik`, `Email`, `Role`, form edit **Nama Warung**, dan tombol **"Simpan Profil"**. **[v2.1]** Akun yang terdaftar via Google tanpa kata sandi memiliki tombol **"Buat Kata Sandi"** (butuh verifikasi ulang Google); akun yang sudah punya kata sandi memiliki tombol **"Ubah Kata Sandi"** (sandi lama + baru + konfirmasi), sehingga pemilik dapat masuk lewat Email/Password maupun Google.
* **B. Komponen Kartu Keamanan (Ubah PIN Persetujuan):** Menampilkan status PIN aktif (pada Mode Demo disertai keterangan `PIN Default Demo: 123456`) dan tombol **"Ubah PIN"** yang membuka **Bottom Sheet Ubah PIN** (input PIN Lama, PIN Baru, Konfirmasi PIN Baru — semua 6 digit angka).
  * **[v2.1] Lupa PIN:** Tautan **"Lupa PIN?"** tersedia di Bottom Sheet Ubah PIN dan di setiap input PIN (kartu E2, modal hapus, draf WA/PO). Alur: verifikasi identitas dengan **kata sandi akun** (atau login ulang Google untuk akun tanpa sandi) → input PIN Baru + konfirmasi → PIN diganti, penguncian percobaan dihapus, dan tercatat di `agent_audit_logs`. Tidak tersedia untuk `Demo User` (PIN tetap `123456`).
* **C. Komponen Kartu Integrasi WhatsApp (Sandbox vs Real WA):**
  * **C1. Toggle Mode Pengiriman WA:** Dua *radio card*: **Mode Simulasi Inbox (Aman untuk Uji Coba)** *(default)* vs **Mode Real WhatsApp (Gateway Aktif)**.
  * **C2. Input Nomor WA Uji Coba (Override):** Muncul saat *Mode Real WhatsApp* dipilih agar juri dapat memasukkan nomor WA sendiri (`628...`) saat *live demo*.
  * **C3. Tombol "Buka Simulasi Inbox WA":** Membuka **Bottom Sheet Simulasi Inbox WA** yang menampilkan riwayat pesan WA mode simulasi dalam tampilan gelembung chat (nama penerima, nomor, isi pesan, waktu kirim).
  * **[v2.1]** Setiap pesan menampilkan lencana status (`Simulasi` / `Terkirim` / `Gagal`) dan jenis (pesanan supplier / penagihan kasbon). Pada Mode Real dengan Nomor Uji Coba terisi, seluruh pesan dialihkan ke nomor tersebut dan isi pesan diberi awalan *"[UJI COBA untuk: nama penerima asli]"* agar juri mengetahui tujuan aslinya; audit (D3) mencatat pengalihan ini.
* **D. Komponen Kartu Pengaturan Suara Jarvis (TTS):** Toggle mesin suara (**ElevenLabs AI** dengan auto-fallback vs **Suara Browser Web Speech API**), toggle **Mode Senyap (*Mute*)**, dan tombol **"Tes Suara Jarvis"**.
* **E. Komponen Kartu Zona Mode Demo (Kondisional — Khusus `Demo User`):** Menampilkan tombol **"Reset Demo Data ke Kondisi Awal"**.
* **F. Komponen Aksi Akun & Info PWA:** Tombol kondisional **"Pasang Aplikasi di Layar Utama"** dan tombol merah full-width **"Keluar dari Akun (Logout)"**.

### 12.2 Alur Interaksi End-to-End Antar Komponen

1. **Profil & PIN (Komponen A & B):** Simpan nama warung (`PATCH /api/settings/profile`) langsung memperbarui **Komponen Global A (Top Bar)**. Ubah PIN (`PATCH /api/settings/pin`) memverifikasi `PIN Lama` via `bcrypt`, menyimpan hash `PIN Baru`, dan mencatat ke `agent_audit_logs`.
2. **WhatsApp & Simulasi Inbox (Komponen C):** Simpan mode WA / nomor uji coba (`PATCH /api/settings/whatsapp`) tersimpan ke tabel `stores`. Menekan **"Buka Simulasi Inbox WA"** memanggil `GET /api/settings/whatsapp-sandbox-logs` dan menampilkannya di *Bottom Sheet*.
3. **Suara TTS (Komponen D):** Preferensi disimpan ke `localStorage` & `PATCH /api/settings/preferences`. Menekan **"Tes Suara Jarvis"** memutar kalimat contoh lewat `POST /api/voice/tts` (ElevenLabs + *auto-fallback*) atau `window.speechSynthesis`.
4. **Reset Demo & Logout (Komponen E & F):** Reset Demo memanggil `POST /api/demo/reset` lalu mengarahkan ke `/`. Logout memanggil `POST /api/auth/logout`, menghapus token & cache TanStack Query, lalu *redirect* ke `/login`.
5. **[v2.1] Kata Sandi & Lupa PIN (Komponen A & B):** Buat/ubah kata sandi memanggil `PATCH /api/settings/password`. Lupa PIN memanggil `POST /api/settings/pin/reset` (verifikasi kata sandi atau token Google segar), mengganti `stores.pin_hash`, menghapus penguncian PIN, dan mencatat audit.
6. **[v2.1] Efek Reset Demo & Preferensi Suara:** Reset Demo juga menghapus log WA sandbox, audit log, dan `pending_approvals` sesi tersebut (preferensi suara dipertahankan). Preferensi TTS dibaca **Komponen Global E4** dari `GET /api/settings` saat sesi dimulai dan langsung berlaku setelah disimpan.

### 12.3 Kebutuhan Endpoint API (Halaman 8)

| Endpoint | Method | Fungsi & Logika Backend |
| :--- | :--- | :--- |
| `/api/settings` | `GET` | Mengembalikan seluruh konfigurasi toko aktif (`storeName`, `ownerName`, `email`, `role`, `whatsappMode`, `testWaNumber`, `ttsProvider`, `isMuted`). |
| `/api/settings/profile` | `PATCH` | Validasi Zod dan memperbarui `stores.name` milik `store_id` aktif. |
| `/api/settings/pin` | `PATCH` | Memverifikasi `oldPin` (`bcrypt`), melakukan *hashing* `newPin` (6 digit), menyimpannya ke `stores.pin_hash`, dan mencatat ke `agent_audit_logs`. |
| `/api/settings/whatsapp` | `PATCH` | Mengubah `whatsapp_mode` (`sandbox`/`real`) dan menyimpan `test_wa_number` (`628...`). |
| `/api/settings/whatsapp-sandbox-logs` | `GET` | Mengembalikan daftar pesan WA mode simulasi (*sandbox*) untuk `store_id` aktif. |
| `/api/settings/preferences` | `PATCH` | Menyimpan preferensi suara (`ttsProvider`: `elevenlabs`/`browser`, `isMuted`: boolean). |
| `/api/settings/password` | `PATCH` | **[v2.1]** Membuat (akun Google, wajib `idToken` segar) atau mengubah (`oldPassword` + `newPassword`, `bcrypt`) kata sandi akun, dengan validasi **Zod** (minimal 8 karakter). |
| `/api/settings/pin/reset` | `POST` | **[v2.1]** Menerima `{ password \| idToken, newPin }`, memverifikasi identitas, meng-*hash* PIN baru ke `stores.pin_hash`, menghapus penguncian percobaan PIN, dan mencatat ke `agent_audit_logs`. Tidak tersedia untuk `Demo User`. |
# DESIGN.md: Notara

> **Satu-satunya sumber kebenaran visual.** Dipakai dua tahap berurutan:
> (1) menggambar seluruh layar di **FigCraft MCP**, lalu (2) menerjemahkannya ke **React + Vite + Tailwind CSS v4 + shadcn/ui**.
> Jika ada konflik antara file ini dan PRD soal **alur/fitur**, PRD menang. Jika konflik soal **tampilan**, file ini menang.

**Versi:** 2.1 · **Acuan alur:** [`docs/PRD_WarungJarvis_v2.1.md`](docs/PRD_WarungJarvis_v2.1.md) · **Status:** Disetujui

---

## 0. Fakta Repositori yang Diverifikasi (Sebelum Menulis Dokumen Ini)

| Item | Kondisi nyata di repo | Dampak ke desain |
| --- | --- | --- |
| PRD | Ada di `docs/PRD_WarungJarvis_v2.1.md` (bukan `docs/prd.md`) | Semua alur, label tombol, dan copy mengikuti file ini. |
| `frontend/package.json` | `react 19`, `react-router-dom 7`, `axios`, `lucide-react`, `recharts 3`, `@react-oauth/google`; dev: `tailwindcss 4` + `@tailwindcss/vite`, `vite 8`, `vite-plugin-pwa`, `oxlint` | Ikon **hanya** `lucide-react`. Grafik **hanya** `recharts`. Tidak ada library animasi; semua motion pakai CSS/Tailwind. |
| `frontend/vite.config.js` | Plugin `react()`, `tailwindcss()`, `VitePWA` (manifest `theme_color` bawaan template, `background_color: #ffffff`, `orientation: portrait`), proxy `/api` → `localhost:5001` | `theme_color` & `background_color` disinkronkan ke permukaan app → lihat §2.5. |
| `frontend/src/index.css` | Memuat `@import "tailwindcss";` + definisi token CSS v4 (`:root` + `@theme inline`) | Seluruh variabel CSS disinkronkan langsung ke blok token §2.4 (Swiss Modernist / Industrial Utilitarian, tanpa class border kiri berwarna). |
| `frontend/components.json` | **Belum ada** (primitif UI memakai pola shadcn/ui di `frontend/src/components/ui/`) | Token di §2.4 memakai nama variabel standar shadcn/ui (format Tailwind v4: `:root` + `@theme inline`) sehingga kompatibel penuh. |
| Font | Dimuat melalui Google Fonts di `frontend/index.html` | Sistem font terkunci: **Arimo** (`--font-sans`) & **JetBrains Mono** (`--font-mono`) (§3). |
| Struktur folder | `frontend/src/` memuat fondasi `components/ui/`, `context/`, `data/`, `lib/`, `services/` | Halaman UI 1-8 dibangun setelah dokumen desain ini disetujui. |

> [!NOTE]
> PRD juga menyebut TanStack Query dan `@ai-sdk/react`, tetapi keduanya belum ada di `package.json`. Dokumen ini **tidak bergantung** pada keduanya. Semua keputusan desain di sini bisa dibangun hanya dengan dependensi yang sudah terpasang + komponen bergaya shadcn/ui.

---

## 1. Visual Thesis & Target Pengguna

### 1.1 Thesis

**"Buku catatan warung yang bisa diajak bicara."**
Notara harus terasa seperti alat kerja milik pemilik warung sembako: cepat dibaca sambil melayani pembeli, angka besar dan sejajar, tombol besar di bawah jempol, warna dipakai hanya untuk memberi arti (aman / hati-hati / bahaya). Bukan dashboard SaaS, bukan landing page, bukan "aplikasi AI".

Tiga kata kunci yang dipakai untuk menilai setiap layar:
1. **Terbaca:** angka dan status terbaca dalam 1 detik, di bawah lampu terang atau sinar matahari teras warung.
2. **Terjangkau:** aksi utama selalu di sepertiga bawah layar, bisa ditekan dengan jempol satu tangan.
3. **Tenang:** tidak ada gerakan atau warna yang tidak membawa informasi.

### 1.2 Target pengguna

| Persona | Konteks | Kebutuhan desain |
| --- | --- | --- |
| **Pemilik warung (Owner)** | HP Android kelas menengah, layar 360-412px, satu tangan memegang HP, tangan lain melayani pembeli; ruangan terang/teras; sering terganggu. | Teks ≥ 14px untuk informasi penting, angka tabular, target sentuh besar, bahasa sehari-hari, umpan balik suara + visual. |
| **Juri / Penguji (Demo User)** | Laptop atau HP, masuk lewat "Masuk Mode Demo". | Jalur demo 1 klik terlihat tanpa scroll, PIN demo `123456` tertulis jelas, tombol Reset Demo mudah ditemukan. |

### 1.3 Mobile-First PWA

- **Kanvas acuan:** `390 × 844 px` (desain utama di FigCraft).
- **Rentang wajib diuji:** `360px` (sempit) · `390px` (acuan) · `430px` (lebar) · `≥ 768px` (tablet/desktop) · contoh desktop `1280 × 800 px`.
- **Breakpoint tunggal untuk pergantian shell:** `md = 768px` (default Tailwind). Di bawahnya: Top App Bar + Bottom Nav. Di atasnya: Sidebar.
- Orientasi **portrait** (sesuai manifest). Mode `standalone`: hormati `env(safe-area-inset-*)` di atas dan bawah.

### 1.4 Ergonomi satu tangan (thumb-zone)

```
┌──────────────────────────┐  ← Zona atas (sulit dijangkau): info baca-saja
│ Top App Bar (56)         │     nama warung, status, lonceng, pengaturan
│                          │
│  Zona tengah             │  ← Konten scroll: kartu metrik, daftar
│  (scroll, baca)          │
│                          │
│  Zona bawah (jempol)     │  ← Aksi primer: tombol CTA halaman, chip,
│  ──────────────────────  │     "Catat Bayar", "Terima Barang"
│ Bottom Nav (64) + FAB 56 │  ← Navigasi + Mic Notara
└──────────────────────────┘
```

Aturan:
- Setiap elemen interaktif punya **target sentuh minimal `48 × 48 px`** (area klik, boleh lebih besar dari ikon visualnya). **Mic FAB `56 × 56 px`**.
- Jarak antar target sentuh yang bersebelahan **minimal `8px`**.
- Tombol aksi utama di bottom sheet selalu **menempel di bawah** (sticky footer), bukan di atas form.
- Aksi destruktif tidak pernah diletakkan di posisi yang sama dengan aksi primer pada layar berikutnya (mencegah tap ganda tak sengaja).

### 1.5 Keterbacaan & kontras (sudah dihitung, WCAG 2.1)

| Pasangan (teks / latar) | Rasio | Level |
| --- | --- | --- |
| `#202022` / `#FFFFFF` (Text Primary di Surface) | 16.26 : 1 | AAA |
| `#202022` / `#FBFAF6` (Text Primary di Canvas Warm Paper) | 15.57 : 1 | AAA |
| `#202022` / `#F2EFE9` (Secondary Button / Subtle Surface) | 14.17 : 1 | AAA |
| `#66645E` / `#FFFFFF` (Text Secondary di Surface) | 5.92 : 1 | AA |
| `#66645E` / `#FBFAF6` (Text Secondary di Canvas) | 5.66 : 1 | AA |
| `#FFFFFF` / `#202022` (Primary Structural Button / Mic Processing) | 16.26 : 1 | AAA |
| `#FFFFFF` / `#363639` (Primary Structural Button Hover) | 12.04 : 1 | AAA |
| `#FFFFFF` / `#F55814` (Signal Orange CTA bold 15-16px / Mic Idle)* | 3.34 : 1 | AA UI/Large* |
| `#FFFFFF` / `#D9480A` (Signal Orange Hover-Pressed)* | 4.30 : 1 | AA UI/Large* |
| `#202022` / `#FFF1EB` (Text Primary di Soft Orange Tint) | 14.74 : 1 | AAA |
| `#B83B06` / `#FFF1EB` (Deep Orange Text di Soft Orange Tint) | 5.19 : 1 | AA |
| `#FFFFFF` / `#DC2626` (Destructive Button / Mic Listening) | 4.83 : 1 | AA |
| `#FFFFFF` / `#B91C1C` (Destructive Button Hover) | 6.47 : 1 | AA |
| `#166534` / `#EAF6EE` (Badge Pill Aman / Risiko Rendah) | 6.42 : 1 | AA |
| `#854D0E` / `#FEF9C3` (Badge Pill Peringatan / Risiko Sedang) | 6.38 : 1 | AA |
| `#991B1B` / `#FEE2E2` (Badge Pill Kritis / Risiko Tinggi) | 6.80 : 1 | AA |
| `#4A4843` / `#F2EFE9` (Badge Pill Netral / Offline / Dibatalkan) | 7.96 : 1 | AAA |

> [!IMPORTANT]
> - Border `#E5E2DC` di atas `#FFFFFF` hanya **1.29 : 1**: cukup sebagai garis pemisah halus, tetapi **tidak cukup** sebagai satu-satunya penanda sebuah input. Karena itu, setiap input **wajib** punya label teks di atasnya, dan saat fokus mendapat ring `2px solid #202022` (16.26 : 1) dengan offset tipis.
> - **\*Aturan keterbacaan Signal Orange (`#F55814`):** Di atas `#F55814`, teks **wajib** `#FFFFFF` **bold (`700`) berukuran `15px-16px`** atau ikon `#FFFFFF` (`≥ 20px`) agar tajam di bawah cahaya terang. Untuk teks kecil (`12px-14px`) di atas latar oranye lembut `#FFF1EB`, wajib gunakan teks `#202022` (14.74 : 1 AAA) atau `#B83B06` (5.19 : 1 AA). Status tidak boleh hanya disampaikan lewat warna: selalu ada **teks atau ikon** pendamping.

---

## 2. Color Tokens & Pemetaan CSS Variables (Swiss Modernist / Industrial Utilitarian)

### 2.1 Palet terkunci (Warm Paper, Matte Charcoal & Signal Orange, Flat Solid Only)

Tidak boleh ada kode hex lain di UI selain daftar terkunci berikut (pengecualian tunggal: logo resmi Google di tombol OAuth sebagai aset merek pihak ketiga). Seluruh permukaan, tombol, dan aksen wajib **flat solid** tanpa gradient apa pun.

**A. Fondasi Netral (~85% Layar)**

| Token | Hex | Peran |
| --- | --- | --- |
| `canvas` (`--background`) | `#FBFAF6` | Canvas Background (Warm Off-White, latar halaman di belakang semua kartu). |
| `surface` (`--card`) | `#FFFFFF` | Surface (Card, Bottom Sheet, Bottom Nav, Sidebar, Top Bar, Input). |
| `subtle-surface` (`--muted`, `--secondary`) | `#F2EFE9` | Subtle Surface (Secondary Button fill, Input Read-only, Table Header, inset panel, skeleton, Pill BG Netral). |
| `border` (`--border`) | `#E5E2DC` | Border Subtle (`1px solid`): **satu-satunya warna border untuk seluruh card & input**, pemisah baris, serta hover Secondary Button. |
| `text-primary` (`--foreground`, `--primary`) | `#202022` | Matte Charcoal: Text Primary, Primary Structural Button fill, Mic Processing/Speaking fill, dan **Focus Ring Input** (`2px solid #202022`). |
| `text-muted` (`--muted-foreground`) | `#66645E` | Text Secondary / Muted (label sekunder, keterangan, waktu, placeholder). |

**B. Brand Accent & Tombol (Flat Solid, Tanpa Gradient, ~10%)**

| Token | Hex | Peran |
| --- | --- | --- |
| `brand` (Signal Orange) | `#F55814` | Aksen utama brand (~10% layar). Dipakai untuk tombol **Mic Notara (Idle)**, CTA terpenting halaman (mis. *Coba Mode Demo*, *Catat Transaksi*), indikator tab aktif di Bottom Nav, dan ring tipis Mic Speaking. Teks di atasnya wajib `#FFFFFF` bold (`15px-16px`) atau ikon `#FFFFFF`. |
| `brand-hover` | `#D9480A` | Hover / Pressed tombol Signal Orange (`#F55814`). |
| `brand-soft` (`accent`) | `#FFF1EB` | Soft Tint terbatas (badge aktif, chip terpilih, bubble chat user di Notara Drawer, item nav aktif sidebar). Teks di atasnya wajib `#202022` atau `#B83B06`. |
| `brand-soft-foreground` | `#B83B06` | Teks aksen gelap di atas `#FFF1EB` (alternatif `#202022`). |
| `primary` (Structural) | `#202022` | Primary Structural Button (*Simpan*, *Konfirmasi*, *Lanjut*, *Approve & Eksekusi*) dengan teks wajib `#FFFFFF`. |
| `primary-hover` | `#363639` | Hover / Pressed Primary Structural Button (`#202022`). |
| `secondary` | `#F2EFE9` | Secondary Button fill dengan teks `#202022` dan border `1px solid #E5E2DC` (Hover: `#E5E2DC`). |
| `destructive` | `#DC2626` | Destructive Button (*Hapus Produk*, *Reset Data*, *Keluar dari Akun*) dengan teks wajib `#FFFFFF`, fill Mic Listening, dan titik/badge notifikasi merah. |
| `destructive-hover` | `#B91C1C` | Hover / Pressed Destructive Button dengan teks wajib `#FFFFFF`. |

**C. 4 State Tombol Mic Notara (`56×56px`)**

| State | Fill | Ikon / Indikator | Keterangan |
| --- | --- | --- | --- |
| **Idle** | `#F55814` | Ikon `Mic` `#FFFFFF` | Siap menerima perintah suara. |
| **Listening** (Merekam) | `#DC2626` | Gelombang suara `#FFFFFF` | Indikator gelombang suara tegas tanpa efek glow. |
| **Processing** (Memproses AI) | `#202022` | Spinner tenang `#FFFFFF` | Menunggu hasil STT / DeepSeek. |
| **Speaking** (Menjawab) | `#202022` + ring tipis `2px solid #F55814` | Equalizer tenang `#FFFFFF` | Notara sedang membacakan ringkasan. |

**D. Status & HITL Severity (Hanya via Badge Pill Kecil, ~5%, Tanpa Tabrakan dengan Oranye)**

Karena aksen brand berwarna oranye (`#F55814`), status peringatan memakai kuning oker (`#FEF9C3` / `#854D0E`) agar terbedakan jelas. Seluruh status dan tingkat risiko HITL **hanya** ditandai melalui **badge pill kecil** (`rounded-full`) di dalam header card dan label tombol aksi.

| Status / Tingkat Risiko | Pill BG | Pill Text | Pemakaian |
| --- | --- | --- | --- |
| **Aman / Stok Cukup / Risiko Rendah / Berhasil** | `#EAF6EE` | `#166534` | Stok aman, "Berhasil Dieksekusi", "Lunas", badge `Risiko Rendah`, status online/sukses. |
| **Peringatan / Stok Menipis / Kasbon 4-7 Hari / Risiko Sedang** | `#FEF9C3` | `#854D0E` | Stok menipis, kasbon 4-7 hari, banner produk mirip, badge `Risiko Sedang`, indikator menunggu persetujuan. |
| **Kritis / Stok Habis / Kasbon >7 Hari / Risiko Tinggi** | `#FEE2E2` | `#991B1B` | Stok habis, kasbon >7 hari, "Gagal", PIN salah, badge `Risiko Tinggi`. |
| **Netral / Offline / Dibatalkan** | `#F2EFE9` | `#4A4843` | Offline, "Dibatalkan", "Ditolak", "Kedaluwarsa", kasbon ≤3 hari, badge info netral. |

**E. Palet Dark Mode Terkunci (Warm Matte Charcoal)**

Dark Mode mempertahankan identitas hangat dan minimalis Notara tanpa warna biru dingin generik (`slate-900`, `blue-950`), tanpa efek neon glow, dan tanpa gradien ungu. Diaktifkan melalui class `.dark` pada elemen `<html>` (disimpan di `localStorage` dengan key `notara-theme`, default `'light'`).

| Token | Nilai Dark Mode | Menggantikan (Light) | Peran |
| --- | --- | --- | --- |
| `canvas` (`--background`) | `#141415` | `#FBFAF6` | Canvas latar utama halaman. |
| `surface` (`--card`, `--popover`, `--sidebar`) | `#1C1C1E` | `#FFFFFF` | Kartu, Navbar, Sidebar, Bottom Sheet, Dialog. |
| `elevated-surface` (`--muted`, `--secondary`) | `#252528` | `#F2EFE9` | Input read-only, hover ringan, inset panel, secondary button. |
| `border` (`--border`, `--input`) | `#2E2E32` | `#E5E2DC` | Garis struktur dan pembatas kartu 1px solid. |
| `text-primary` (`--foreground`, `--primary`) | `#F5F4F0` | `#202022` | Teks utama, tombol struktural solid (dengan teks `#141415`), focus ring. |
| `text-muted` (`--muted-foreground`) | `#A09E97` | `#66645E` | Teks sekunder, label keterangan, placeholder, sumbu grafik. |
| `brand` (Signal Orange) | `#F55814` (hover `#FF6A2B`, aksen kecil `#FF7338`) | `#F55814` (hover `#D9480A`) | CTA utama, Mic FAB idle, indikator aktif. Teks/ikon aksen kecil memakai `#FF7338` agar kontras tetap tinggi. |
| `brand-soft` (`--brand-soft`, `--accent`) | `rgba(245, 88, 20, 0.16)` (teks `#FF8A54`) | `#FFF1EB` (teks `#B83B06`) | Badge aktif, nav item aktif, bubble chat pengguna. |
| `status-safe` | `rgba(16, 185, 129, 0.15)` (`bg-emerald-500/15`) / `#6EE7B7` | `#EAF6EE` / `#166534` | Badge aman, lunas, berhasil dieksekusi. |
| `status-warning` | `rgba(245, 158, 11, 0.15)` (`bg-amber-500/15`) / `#FCD34D` | `#FEF9C3` / `#854D0E` | Badge stok menipis, risiko sedang, peringatan. |
| `status-critical` | `rgba(239, 68, 68, 0.15)` (`bg-red-500/15`) / `#FCA5A5` | `#FEE2E2` / `#991B1B` | Badge stok habis, kasbon jatuh tempo, risiko tinggi. |
| `status-neutral` | `#252528` / `#C5C3BC` | `#F2EFE9` / `#4A4843` | Badge offline, dibatalkan, netral. |

### 2.2 Aturan Card Tanpa Garis Berwarna & Proporsi `85 / 10 / 5`

**Aturan Wajib Card (Tanpa Garis Berwarna):**
- **Seluruh card** (metric card, product card, supplier card, transaction row, kartu peringatan, dan kartu persetujuan HITL) wajib menggunakan permukaan **`#FFFFFF`** dengan **border netral seragam `1px solid #E5E2DC`** dan tanpa shadow.
- **Dilarang keras** memakai `border-l-3`, `border-l-4`, atau garis tepi berwarna pada sisi card. Tingkat risiko HITL dan status hanya ditampilkan lewat **badge pill kecil** di dalam header card dan label tombol aksi.

**Proporsi Warna `85 / 10 / 5` (luas piksel per layar):**
- **~85% Fondasi Netral:** canvas `#FBFAF6`, surface `#FFFFFF`, subtle surface `#F2EFE9`, border `#E5E2DC`, teks `#202022` / `#66645E`.
- **~10% Brand Signal Orange & Charcoal:** maksimal **satu** tombol Signal Orange (`#F55814`) untuk CTA terpenting halaman + Mic FAB (Idle) + indikator tab aktif; tombol struktural (*Simpan*, *Konfirmasi*, *Lanjut*) memakai Matte Charcoal (`#202022`).
- **~5% Status Semantik:** hanya berupa **badge pill kecil** (tanpa blok kartu penuh berwarna pastel dan tanpa garis tepi berwarna).

**Larangan warna mutlak:**
- **Dilarang** memakai gradient apa pun (semua permukaan, tombol, dan aksen wajib *flat solid*).
- **Dilarang** menggunakan efek glow, glassmorphism, atau shadow berwarna.
- **Dilarang** menggunakan border kartu berwarna atau border kiri tebal berwarna (`border-l-3` / `border-l-4`).
- **Dilarang** menggunakan blok kartu penuh berwarna pastel untuk kartu status atau kartu HITL.
- **Dilarang** memakai teks kecil tipis di atas `#F55814` (wajib `#FFFFFF` bold `15px-16px` atau ikon `#FFFFFF`).

Cek cepat di FigCraft: jika sebuah layar terlihat "berwarna" saat di-zoom out, berarti melanggar.

### 2.3 Pemakaian per komponen

| Komponen | Latar | Teks | Border / Aksen |
| --- | --- | --- | --- |
| Judul utama layar (`text-title`) | transparan | `#202022` | tidak ada |
| Badge / Pita `DEMO` | `#202022` | `#FFFFFF` | tidak ada (`rounded-full` atau `rounded-xs`) |
| Signal Orange CTA (terpenting halaman) | `#F55814` → hover/pressed `#D9480A` | `#FFFFFF` bold (`15px-16px`) | tidak ada |
| Primary Structural Button (Simpan / Konfirmasi / Lanjut) | `#202022` → hover/pressed `#363639` | `#FFFFFF` | tidak ada |
| Secondary Button | `#F2EFE9` → hover/pressed `#E5E2DC` | `#202022` | `1px solid #E5E2DC` |
| Ghost Button | transparan → hover/pressed `#F2EFE9` | `#202022` | tidak ada |
| Destructive Button | `#DC2626` → hover/pressed `#B91C1C` | `#FFFFFF` | tidak ada |
| Input / Select / Textarea | `#FFFFFF` (read-only: `#F2EFE9`) | `#202022`, placeholder `#66645E` | `1px solid #E5E2DC`, fokus ring `2px solid #202022` offset `2px`, pesan error `#991B1B` di bawah input |
| Chip filter (diam / terpilih) | `#FFFFFF` / `#FFF1EB` | `#202022` / `#B83B06` (atau `#202022`) | `1px solid #E5E2DC` / tanpa border warna |
| Tab aktif | `#FFFFFF` | `#202022` bold | garis bawah `2px solid #F55814` |
| Nav item aktif (mobile) | `#FFF1EB` (pill kompak) atau transparan | ikon + label `#F55814` / `#B83B06` | indikator garis tipis `#F55814` |
| Nav item aktif (sidebar) | `#FFF1EB` | ikon `#F55814` + label `#202022` / `#B83B06` | tidak ada |
| Semua Card (Metrik, Produk, Peringatan, HITL) | `#FFFFFF` | isi `#202022`, keterangan `#66645E` | **`1px solid #E5E2DC` seragam** (tanpa garis tepi berwarna) |
| Badge Pill Status / Risiko HITL | `#EAF6EE` / `#FEF9C3` / `#FEE2E2` / `#F2EFE9` | `#166534` / `#854D0E` / `#991B1B` / `#4A4843` | tanpa border (`rounded-full`) |
| Gelembung chat user (Notara Drawer) | `#FFF1EB` | `#202022` (atau `#B83B06`) | tidak ada |
| Table Header / Inset Panel | `#F2EFE9` | `#202022` / `#66645E` | tidak ada |
| Overlay di belakang sheet | `rgba(32, 32, 34, 0.40)` (turunan `#202022`), **tanpa blur** | tidak ada | tidak ada |

### 2.4 Blok siap pakai: `frontend/src/index.css` (Tailwind v4 + shadcn/ui)

> Selaras 100% dengan `frontend/src/index.css`. Nama variabel mengikuti konvensi shadcn/ui untuk Tailwind CSS v4 (`:root` + `@theme inline`) tanpa class border kiri berwarna.

```css
@import "tailwindcss";

/* == 1. Nilai Mentah Design Tokens (DESIGN.md §2.4, Swiss Modernist Flat Solid) == */
:root {
  --radius: 0.75rem; /* 12px: input & tombol */

  /* Fondasi Netral (~85%) */
  --background: #FBFAF6;           /* canvas: Warm Off-White */
  --foreground: #202022;           /* text-primary: Matte Charcoal */
  --card: #FFFFFF;                 /* surface */
  --card-foreground: #202022;
  --popover: #FFFFFF;
  --popover-foreground: #202022;
  --muted: #F2EFE9;                /* subtle surface: table header, read-only, inset panel, skeleton */
  --muted-foreground: #66645E;     /* text-secondary / muted */
  --border: #E5E2DC;               /* border subtle 1px solid (satu-satunya border card & input) */
  --input: #E5E2DC;

  /* Brand Accent & Tombol (Flat Solid, Tanpa Gradient) */
  --brand: #F55814;                /* Signal Orange: Mic Idle, CTA terpenting, tab aktif */
  --brand-foreground: #FFFFFF;
  --brand-hover: #D9480A;
  --brand-soft: #FFF1EB;           /* Soft Tint terbatas: badge aktif, bubble chat user */
  --brand-soft-foreground: #B83B06;

  --primary: #202022;              /* Primary Structural Button: Simpan / Konfirmasi / Lanjut */
  --primary-foreground: #FFFFFF;
  --primary-hover: #363639;
  --secondary: #F2EFE9;            /* Secondary Button fill */
  --secondary-foreground: #202022;
  --secondary-hover: #E5E2DC;
  --accent: #FFF1EB;
  --accent-foreground: #202022;
  --ring: #202022;                 /* focus ring input: 2px solid #202022 */

  /* Destruktif */
  --destructive: #DC2626;          /* Destructive Button, Mic Listening */
  --destructive-foreground: #FFFFFF;
  --destructive-hover: #B91C1C;

  /* Status & HITL Severity (Hanya via Badge Pill Kecil) */
  --status-safe-bg: #EAF6EE;       --status-safe-fg: #166534;
  --status-warning-bg: #FEF9C3;    --status-warning-fg: #854D0E;
  --status-critical-bg: #FEE2E2;   --status-critical-fg: #991B1B;
  --status-neutral-bg: #F2EFE9;    --status-neutral-fg: #4A4843;

  /* Alias semantik teks/ikon */
  --success: #166534;
  --warning: #854D0E;
  --danger: #991B1B;
  --neutral-status: #4A4843;

  /* Grafik (recharts) */
  --chart-1: #202022;              /* Omzet (bar utama) */
  --chart-2: #F55814;              /* Untung bersih (garis aksen Signal Orange) */
  --chart-3: #66645E;              /* Label sumbu */
  --chart-4: #E5E2DC;              /* Grid */
  --chart-5: #FFF1EB;              /* Area / hover */

  /* Sidebar shadcn/ui */
  --sidebar: #FFFFFF;
  --sidebar-foreground: #202022;
  --sidebar-primary: #F55814;
  --sidebar-primary-foreground: #FFFFFF;
  --sidebar-accent: #FFF1EB;
  --sidebar-accent-foreground: #202022;
  --sidebar-border: #E5E2DC;
  --sidebar-ring: #202022;
}

/* == 2. Jembatan ke Utility Tailwind v4 (@theme inline) == */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);

  --color-brand: var(--brand);
  --color-brand-foreground: var(--brand-foreground);
  --color-brand-hover: var(--brand-hover);
  --color-brand-soft: var(--brand-soft);
  --color-brand-soft-foreground: var(--brand-soft-foreground);

  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-hover: var(--primary-hover);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary-hover: var(--secondary-hover);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-destructive-hover: var(--destructive-hover);

  --color-status-safe-bg: var(--status-safe-bg);
  --color-status-safe-fg: var(--status-safe-fg);
  --color-status-warning-bg: var(--status-warning-bg);
  --color-status-warning-fg: var(--status-warning-fg);
  --color-status-critical-bg: var(--status-critical-bg);
  --color-status-critical-fg: var(--status-critical-fg);
  --color-status-neutral-bg: var(--status-neutral-bg);
  --color-status-neutral-fg: var(--status-neutral-fg);

  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
  --color-neutral-status: var(--neutral-status);

  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);

  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);

  /* Sistem Font (§3) */
  --font-sans: "Arimo", ui-sans-serif, system-ui, -apple-system,
    "Segoe UI", Roboto, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco,
    Consolas, monospace;

  /* Skala Tipografi (§3.2) */
  --text-display: 2rem;      --text-display--line-height: 2.5rem;  --text-display--font-weight: 700;
  --text-metric: 1.375rem;   --text-metric--line-height: 1.75rem;  --text-metric--font-weight: 700;
  --text-title: 1.375rem;    --text-title--line-height: 1.75rem;   --text-title--font-weight: 700;
  --text-section: 1.125rem;  --text-section--line-height: 1.5rem;  --text-section--font-weight: 600;
  --text-card: 1rem;         --text-card--line-height: 1.375rem;   --text-card--font-weight: 600;
  --text-body: 1rem;         --text-body--line-height: 1.5rem;
  --text-body-sm: 0.875rem;  --text-body-sm--line-height: 1.25rem;
  --text-label: 0.875rem;    --text-label--line-height: 1.25rem;   --text-label--font-weight: 600;
  --text-caption: 0.75rem;   --text-caption--line-height: 1rem;    --text-caption--font-weight: 500;

  /* Hierarki Radius (§4.3) */
  --radius-xs: 6px;    /* tag kecil */
  --radius-sm: 8px;    /* stepper, tombol kecil, inset panel, kotak PIN */
  --radius-md: 12px;   /* input, tombol 48px, toast, item nav sidebar */
  --radius-lg: 12px;   /* dialog */
  --radius-xl: 16px;   /* kartu */
  --radius-2xl: 24px;  /* sudut atas bottom sheet */

  /* Elevasi Terbatas (§4.4, hanya elemen melayang) */
  --shadow-nav: 0 -1px 0 0 #E5E2DC, 0 -4px 16px 0 rgba(32, 32, 34, 0.06);
  --shadow-fab: 0 4px 12px 0 rgba(32, 32, 34, 0.16);
  --shadow-sheet: 0 -8px 24px 0 rgba(32, 32, 34, 0.10);

  /* Motion (§5.9) */
  --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1);
}

/* == 3. Dasar & Utilitas Numerik == */
@layer base {
  * { @apply border-border outline-ring/50; }
  html { -webkit-tap-highlight-color: transparent; }
  body {
    @apply bg-background text-foreground font-sans text-body antialiased;
  }
}

@layer utilities {
  .tabular-nums {
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1, "lnum" 1;
  }
}
```

**Contoh pemakaian:** `bg-card border border-border rounded-xl` (seluruh kartu termasuk HITL & peringatan) · `bg-status-warning-bg text-status-warning-fg rounded-full px-2.5 py-0.5 text-caption font-semibold` (badge pill Risiko Sedang / Stok Menipis) · `bg-brand text-brand-foreground font-bold` (Signal Orange CTA) · `bg-primary text-primary-foreground` (Primary Structural Button) · `text-metric tabular-nums` (angka metrik) · `font-mono tabular-nums` (PIN 6 digit, kode PO/SKU, timestamp audit).

> [!TIP]
> Opsional saat pengerasan kode: tambahkan `@theme { --color-*: initial; }` **sebelum** blok di atas untuk mematikan palet bawaan Tailwind sehingga warna di luar daftar terkunci tidak bisa dipakai. Jika diaktifkan, definisikan juga `--color-white: #FFFFFF;` dan `--color-black: #202022;`.

### 2.5 Sinkronisasi di luar CSS

| File | Kondisi | Target |
| --- | --- | --- |
| `frontend/vite.config.js` → manifest `theme_color` | Nilai gelap bawaan template | `#FFFFFF` (menyatu dengan Top App Bar) |
| `frontend/vite.config.js` → manifest `background_color` | `#ffffff` | `#FBFAF6` (splash screen = Warm Paper canvas) |
| `frontend/index.html` → `<html lang>` | `id` | `id` (pembaca layar & TTS Bahasa Indonesia) |
| `frontend/index.html` → `<title>` | Disinkronkan | `Notara - Asisten Kasir & Stok Suara untuk UMKM` (tanpa em-dash) |
| `frontend/index.html` → Google Fonts `<link>` | Disinkronkan | Preconnect + muat `Arimo` (`400;500;600;700`) & `JetBrains Mono` (`500;600`) (§3.1) |

---

## 3. Typography & Numeric Rules

### 3.1 Sistem Font (Terkunci)

Dua keluarga font utilitarian dari Google Fonts dengan karakter Neo-Grotesque yang lugas, netral, dan sangat tajam di layar mobile sempit `360px`:

| Token | Font Family | Weights | Ruang Lingkup Pemakaian |
| --- | --- | --- | --- |
| `--font-sans` | **`Arimo`** | `400` Regular, `500` Medium, `600` SemiBold, `700` Bold | Seluruh heading, label tombol, teks UI Bahasa Indonesia, daftar produk/transaksi, dan **seluruh nominal Rupiah** (`Rp 1.245.000`). |
| `--font-mono` | **`JetBrains Mono`** | `500`, `600` | Khusus untuk **input/display PIN 6 digit**, **kode PO/SKU** (mis. `PO-2026-0142`, `SKU-NBT-500`), dan **timestamp audit trail** (mis. `10 Des, 14:32:08`). |

Aturan pemilihan font:
- **Jangan** memakai `JetBrains Mono` untuk nominal Rupiah, judul halaman, atau teks narasi; semua nominal Rupiah tetap menggunakan `Arimo` + `tabular-nums`.
- Bobot `Arimo` yang dipakai hanya: **400** (isi), **500** (caption), **600** (label/judul kartu/tombol struktural), **700** (judul halaman, angka besar, dan teks tombol Signal Orange `#F55814`). Bobot `JetBrains Mono` hanya: **500** (timestamp audit, kode PO/SKU) dan **600** (input/display PIN 6 digit & keypad).
- Fallback:
  - `--font-sans`: `"Arimo", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  - `--font-mono`: `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`

**Cara memuat Google Fonts (siap pakai di Vite/React & FigCraft):**

1. **Via `<link>` di `frontend/index.html`** (disarankan agar `preconnect` lebih cepat dan bisa di-cache oleh Service Worker PWA):
   ```html
   <link rel="preconnect" href="https://fonts.googleapis.com" />
   <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
   <link
     href="https://fonts.googleapis.com/css2?family=Arimo:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap"
     rel="stylesheet"
   />
   ```
2. **Atau via CSS `@import`** (jika ditempel di baris paling atas `frontend/src/index.css`, sebelum `@import "tailwindcss";`):
   ```css
   @import url("https://fonts.googleapis.com/css2?family=Arimo:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap");
   ```
3. **Definisi `@theme` / CSS Variables Tailwind v4** (terhubung penuh ke `font-sans` & `font-mono` di §2.4):
   ```css
   @theme inline {
     --font-sans: "Arimo", ui-sans-serif, system-ui, -apple-system,
       "Segoe UI", Roboto, sans-serif;
     --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco,
       Consolas, monospace;
   }
   ```
   Di **FigCraft**, aktifkan font Google `Arimo` dan `JetBrains Mono` lalu petakan Text Style sesuai tabel §3.2.

### 3.2 Skala tipografi

| Token | Font | Ukuran / line-height | Bobot | Dipakai untuk | Kelas Tailwind |
| --- | --- | --- | --- | --- | --- |
| `display` | Arimo | 32 / 40 | 700 | Satu angka utama di sheet (total nota, total PO) | `text-display` |
| `metric` | Arimo | 22 / 28 | 700 | Nilai di kartu metrik 2×2 (Beranda, Laporan) | `text-metric` |
| `title` | Arimo | 22 / 28 | 700 | Judul utama halaman (`Produk`, `Transaksi`, warna `#202022`) | `text-title` |
| `section` | Arimo | 18 / 24 | 600 | Judul bagian (`Perlu perhatian`, `Transaksi terakhir`), judul sheet | `text-section` |
| `card` | Arimo | 16 / 22 | 600 | Nama produk, nama pelanggan, judul kartu HITL | `text-card` |
| `body` | Arimo | 16 / 24 | 400 | Isi utama, **semua input** (16px mencegah zoom otomatis iOS) | `text-body` |
| `body-sm` | Arimo | 14 / 20 | 400 | Keterangan baris, daftar item operasional, alasan agen, isi pesan WA | `text-body-sm` |
| `label` | Arimo | 14 / 20 | 600 | Label input, label tombol sekunder, tab, chip | `text-label` |
| `caption` | Arimo | 12 / 16 | 500 | Label bottom nav (600), badge pill status (600), keterangan ringkas | `text-caption` |
| `mono-pin` | JetBrains Mono | 24 / 32 | 600 | Input/display PIN 6 digit & angka keypad PIN | `font-mono text-2xl font-semibold tabular-nums` |
| `mono-code` | JetBrains Mono | 12-14 / 16-20 | 500-600 | Kode PO/SKU (`PO-2026-0142`, `SKU-NBT-500`) & timestamp audit trail (`10 Des, 14:32:08`) | `font-mono text-caption`/`text-body-sm tabular-nums` |

Aturan keterbacaan (`360px` Mobile):
- **Ukuran operasional minimum:** minimal **`12px`** untuk caption/badge/label bottom nav, dan minimal **`14px`** untuk body/daftar item agar tetap tajam di layar sempit `360px`. **Tidak ada teks di bawah `12px`.**
- Tombol Signal Orange (`#F55814`): wajib `15px-16px` / **700 Bold** teks `#FFFFFF`. Tombol struktural (`#202022`): `16px / 600`. Tombol sekunder & chip: `14px / 600`.
- Huruf kapital semua (`uppercase`) **dilarang** kecuali badge `DEMO` dan kode PO/SKU. Tidak ada letter-spacing lebar.
- Panjang baris isi maksimal ±60 karakter di desktop (`max-w-prose` untuk teks panjang seperti alasan agen).
- Angka metrik yang panjang (> 11 karakter, mis. `Rp 12.450.000`) turun ke `20px` di layar `360px`; tidak boleh terpotong atau pindah baris.

### 3.3 Aturan numerik (wajib)

1. **Tabular & Lining Numerals (Wajib):** Semua nominal Rupiah (`Rp 1.245.000`), jumlah stok, selisih stok opname, persentase laporan, harga satuan, kolom tabel, rasio antrean (`1/3`), serta angka monospace (PIN, kode PO/SKU, timestamp audit trail) **wajib** menerapkan:
   ```css
   font-variant-numeric: tabular-nums;
   font-feature-settings: "tnum" 1, "lnum" 1;
   ```
   (lewat kelas `tabular-nums` di §2.4) agar kolom angka sejajar vertikal dan tidak bergeser saat angka berubah.
2. **Pembeda karakter `0/O` & `1/I/l`:** Memanfaatkan bentuk Neo-Grotesque presisi `Arimo` dan nol bergaris pada `JetBrains Mono` agar nominal Rupiah, kode PO/SKU, dan PIN tidak pernah tertukar saat dibaca cepat di layar `360px`.
3. **Format Rupiah:** `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })` → tampil `Rp 1.245.000` atau `Rp 126.000` (spasi tak terputus setelah `Rp`, titik pemisah ribuan, tanpa desimal, tetap memakai `Arimo`). Satu formatter untuk seluruh app.
4. **Perataan:** di daftar/tabel, kolom angka **rata kanan**; nama/label rata kiri. Nominal di baris transaksi selalu di sisi kanan baris.
5. **Satuan selalu ditulis:** `Stok tinggal 3 dus`, `sisa 15 pcs`, `laku 12/hari`, `±1 hari lagi`, `Rp 42.000/dus = Rp 1.750/botol`.
6. **Tanda selisih eksplisit:** `+1`, `-3` (pakai karakter minus `−` U+2212 atau `-` konsisten untuk tampilan), `Sesuai` jika nol. Warna teks: negatif `#991B1B`, positif `#166534`, sesuai `#4A4843`.
7. **Waktu & tanggal:** `HH:mm` (24 jam, WIB) untuk hari ini; `DD MMM, HH:mm` (mis. `10 Des, 14:32`) untuk riwayat; timestamp audit trail di Riwayat Agen memakai `JetBrains Mono` (`font-mono tabular-nums`).
8. **Persentase:** satu desimal maksimal, `Margin 33,3%` (koma desimal Indonesia).
9. Angka nol ditulis `Rp 0`, bukan `-` atau kosong.

---

## 4. Layout, Spacing Grid, Border Radius & Elevation

### 4.1 Skala spacing (kelipatan 4px)

| Token | px | Tailwind | Pemakaian utama |
| --- | --- | --- | --- |
| `space-1` | 4 | `1` | Jarak ikon-teks kecil, jarak badge bertumpuk |
| `space-2` | 8 | `2` | Jarak antar chip, antar tombol sejajar, gap baris dalam kartu |
| `space-3` | 12 | `3` | Gap grid kartu metrik, gap antar kartu dalam daftar |
| `space-4` | 16 | `4` | **Padding horizontal layar mobile**, padding dalam kartu |
| `space-5` | 20 | `5` | Padding kartu besar (Hero Voice Card) |
| `space-6` | 24 | `6` | Jarak antar bagian (section) di halaman, padding desktop md |
| `space-8` | 32 | `8` | Padding konten desktop lg, jarak bagian di desktop |
| `space-10/12` | 40/48 | `10/12` | Ruang bawah empty state, jarak header login |

Dilarang nilai di luar skala (mis. 10px, 14px, 18px) untuk spasi.

### 4.2 Grid & tepi layar (equal edges)

**Mobile (`< 768px`)**
- Padding horizontal konten **16px kiri = 16px kanan**, di semua halaman, semua sheet, semua banner. Lebar konten di 390px = **358px**; di 360px = **328px**.
- Grid 4 kolom, gutter 12px. Kartu metrik = 2 kolom × 2 baris (`grid-cols-2 gap-3`).
- Daftar horizontal yang bisa digeser (chip) boleh *bleed* ke tepi layar, tetapi **item pertama tetap sejajar** dengan tepi konten 16px (`px-4` pada container scroll, `scroll-padding-inline: 16px`).
- **Tidak ada ruang kosong tak disengaja:** halaman pendek tetap diakhiri komponen yang berarti (empty state, kartu "Semua aman"); konten tidak boleh berhenti di tengah layar dengan sisa canvas kosong lebih dari 1/3 layar tanpa penjelasan.
- Ruang bawah konten: `padding-bottom = 64px (nav) + 24px + env(safe-area-inset-bottom)` agar item terakhir tidak tertutup nav/FAB.

**Desktop/Tablet (`≥ 768px`)**
- Sidebar tetap **248px** (md) di kiri; konten mengisi sisa lebar.
- Padding konten **24px** (md) / **32px** (`lg ≥ 1024px`) kiri dan kanan, sama.
- Lebar konten maksimum **1040px**, rata kiri terhadap sidebar (tidak di tengah) agar tidak muncul jurang kosong di kiri.
- Grid 12 kolom, gutter 24px.

### 4.3 Hierarki radius

| Elemen | Radius | Token |
| --- | --- | --- |
| Badge pill status / risiko HITL | penuh | `rounded-full` |
| Tag metadata kecil (`DEMO`) | 6px | `rounded-xs` |
| Stepper `−/+`, tombol kecil 40px, inset panel, kotak PIN | 8px | `rounded-sm` |
| Input, tombol 48px, toast, item nav sidebar | 12px | `rounded-md` |
| Kartu (metrik, produk, HITL, peringatan), kartu menu Lainnya | 16px | `rounded-xl` |
| Sudut atas bottom sheet / drawer | 24px | `rounded-t-2xl` |
| Chip filter & quick prompt chip, Mic FAB, avatar inisial | penuh | `rounded-full` |

Aturan: radius anak **lebih kecil** dari induk (kartu 16 → tombol di dalamnya 12 → tag 6; pengecualian: badge pill & chip selalu `rounded-full`). Satu jenis elemen = satu radius, tanpa pengecualian.

### 4.4 Disiplin elevasi

- **Default = flat.** Seluruh kartu, input, daftar, tab: `border 1px solid #E5E2DC`, **tanpa shadow** dan **tanpa garis tepi berwarna**.
- **Shadow hanya untuk 3 elemen melayang:**
  1. **Bottom Nav:** `--shadow-nav` (garis atas `#E5E2DC` + bayangan sangat tipis ke atas).
  2. **Mic FAB:** `--shadow-fab`, plus cincin putih `4px` yang memisahkannya dari nav.
  3. **Bottom Sheet / Drawer / Dialog:** `--shadow-sheet` + overlay `rgba(32, 32, 34, 0.40)` tanpa blur.
- Toast memakai `bg #FFFFFF` + border `1px solid #E5E2DC` + `--shadow-fab` versi sama (melayang di atas konten).
- Shadow selalu netral (turunan `#202022`), **tidak pernah berwarna**.
- Urutan lapisan (`z-index`): konten 0 · top bar/sidebar 10 · bottom nav 20 · FAB 30 · banner offline 40 · overlay+sheet 50 · dialog PIN 60 · toast 70.

### 4.5 Safe area

- Top App Bar: `padding-top: env(safe-area-inset-top)`.
- Bottom Nav: tinggi `64px + env(safe-area-inset-bottom)`; ikon/label tetap di 64px bagian atas.
- Sticky footer bottom sheet: `padding-bottom: 16px + env(safe-area-inset-bottom)`.
- Desktop FAB: `right: 24px; bottom: 24px`.

---

## 5. Component & State Specifications

> Konvensi status tombol untuk **semua** komponen interaktif:
> **Default → Pressed** (`scale(0.97)` + warna hover/pressed, 120ms) **→ Focus-visible** (ring `2px solid #202022`, offset 2px) **→ Disabled** (opacity 0.45, tanpa pressed) **→ Loading** (label diganti spinner 16px + teks tetap, mis. "Menyimpan...", tombol nonaktif untuk mencegah tap ganda).

### 5.1 App Shell: Mobile (`< 768px`)

**A. Top App Bar:** tinggi `56px`, `bg #FFFFFF`, border bawah `1px solid #E5E2DC`, padding x 16px.

```
[ Warung Berkah Jaya  (DEMO) ]           [🔔³] [⚙]
  text-card 600, truncate      badge       48×48 48×48
```
- Kiri: **Nama Warung** (`text-card`, 1 baris, truncate). Bila Demo User: badge `DEMO` (`bg #202022`, teks `#FFFFFF`, `rounded-full`, 12px/600) di sebelah nama. Mengetuk badge membuka dialog **"Reset data demo?"** (lihat keputusan terbuka #3).
- Kanan: ikon **Lonceng** (`Bell`, 24px) dengan badge angka (`bg #DC2626`, teks `#FFFFFF` 12px/600, min 18×18, `rounded-full`) jika ada peringatan aktif → membuka **Drawer Notifikasi Proaktif**. Lalu ikon **Pengaturan** (`Settings`, 24px) → `/pengaturan`.
- Judul halaman **tidak** di top bar; judul halaman ada di konten (`text-title #202022`) agar top bar tetap konsisten.
- Status koneksi: saat online tidak ditampilkan apa-apa (tidak ada titik hijau dekoratif); saat offline muncul **Offline Banner** (§5.8) di bawah top bar.

**B. Bottom Navbar 5 slot:** tinggi `64px` + safe area, `bg #FFFFFF`, `--shadow-nav`, 5 slot lebar sama (390px → 78px/slot).

```
 ┌──────┬──────┬────────┬──────┬──────┐
 │  🏠  │  🧾• │ ( 🎙 ) │  📦  │  ▦ • │
 │Beranda│Transaksi│ Notara │Produk│Lainnya│
 └──────┴──────┴────────┴──────┴──────┘
```
| Slot | Label | Ikon `lucide-react` | Tujuan | Indikator |
| --- | --- | --- | --- | --- |
| 1 | Beranda | `House` | `/` | tidak ada |
| 2 | Transaksi | `ReceiptText` | `/transaksi` | titik 8px `#DC2626` jika ada kasbon > 7 hari |
| 3 | Notara | `Mic` (dalam FAB) | buka Notara Drawer (tidak pindah halaman) | badge pill `1` (`#FEF9C3` / `#854D0E`) jika ada persetujuan tertunda |
| 4 | Produk | `Package` | `/produk` | tidak ada |
| 5 | Lainnya | `LayoutGrid` | buka **Bottom Sheet Lainnya** | titik 8px `#DC2626` jika ada peringatan restock |

- Item biasa: ikon 24px di atas label 12px/600; area tap penuh slot (≥ 48px). Diam: `#66645E`. Aktif: indikator Signal Orange `#F55814` (pill soft tint `bg #FFF1EB` dengan ikon `#F55814` + label `#B83B06` atau `#202022`).
- Titik indikator: 8px `#DC2626` dengan cincin 2px `#FFFFFF`, di kanan-atas ikon.
- **Mic FAB di slot 3:** lingkaran `56×56`, menonjol ke atas sehingga **pusatnya sejajar dengan tepi atas nav** (20px di atas garis nav), cincin putih `4px`, `--shadow-fab`. Label "Notara" 12px/600 `#66645E` tetap di baris label yang sama dengan slot lain.

**C. Bottom Sheet "Lainnya"**
- Handle 32×4 `#E5E2DC` `rounded-full`, judul `Menu lainnya` (`text-section`), tombol tutup `X` 48×48.
- Grid **2×2** kartu menu, gap 12px, padding 16px. Tiap kartu: `bg #FFFFFF`, `border 1px solid #E5E2DC`, `rounded-xl`, tinggi **104px**, padding 16px, isi rata kiri:
  - Ikon 24px `#202022` di atas, label `text-card #202022`, keterangan `text-caption #66645E`.

| Kartu | Ikon | Label | Keterangan / indikator |
| --- | --- | --- | --- |
| 1 | `Truck` | Restock & PO | badge pill `5 menipis` (`bg #FEF9C3`, teks `#854D0E`) |
| 2 | `ChartColumn` | Laporan & Analitik | `Omzet, untung, terlaris` |
| 3 | `History` | Riwayat Aktivitas Agen | `Apa saja yang dikerjakan Notara` |
| 4 | `Store` | Pengaturan Toko | `Profil, PIN, WhatsApp` |

- Pressed: `bg #F2EFE9` + `scale(0.98)`. Menutup sheet otomatis setelah navigasi.

### 5.2 App Shell: Desktop/Tablet (`≥ 768px`)

- **Sidebar kiri 248px**, `bg #FFFFFF`, border kanan `1px solid #E5E2DC`, tinggi penuh, tidak scroll bersama konten.
  - Header sidebar (padding 16px): logo kecil 32×32 + nama warung (`text-card`) + baris kedua `Asisten Usaha` (`text-body-sm #66645E`) + badge `DEMO` (`bg #202022`, teks `#FFFFFF`) bila demo.
  - **7 item sejajar** (tinggi 44px, padding x 12px, gap ikon-teks 12px, `rounded-md`): Beranda · Transaksi · Produk · Restock & PO · Laporan & Analitik · Riwayat Aktivitas Agen · Pengaturan Toko. Aktif: `bg #FFF1EB`, ikon `#F55814`, teks `#202022` (atau `#B83B06`), 600. Hover: `bg #F2EFE9`. Badge pill angka di kanan item (Transaksi: kasbon jatuh tempo; Restock: stok menipis).
  - Tidak ada menu "Lainnya" di desktop.
- **Header konten** (tinggi 64px, di atas area konten, `bg #FBFAF6`, tanpa border): judul halaman `text-title #202022` di kiri; lonceng + status offline di kanan. Tidak ada top bar terpisah.
- **Mic FAB mengambang** `56×56` di kanan bawah (`right/bottom 24px`), state sama dengan mobile.
- **Notara Drawer di desktop** menjadi **sheet kanan** lebar 420px, tinggi penuh, overlay tetap (konten di belakang tetap terlihat redup). Bottom sheet lain (form produk, PO, dll.) menjadi **sheet kanan 480px**; dialog PIN menjadi dialog tengah 400px.

### 5.3 Tombol Mic Notara: 4 state eksplisit

Ukuran visual & tap: **56×56px**, `rounded-full`, ikon 24px. `aria-label` berubah per state. Satu komponen dipakai di 3 tempat: slot tengah nav (mobile), FAB kanan bawah (desktop), dan footer Notara Drawer.

| State | Visual | Ikon | Teks status di drawer | Tap berarti | `aria-label` |
| --- | --- | --- | --- | --- | --- |
| **Idle** | Fill `#F55814`, cincin putih 4px, `--shadow-fab` | `Mic` `#FFFFFF` | `Siap. Tekan mic lalu bicara.` | Mulai merekam | `Bicara ke Notara` |
| **Listening** (Merekam) | Fill `#DC2626`, cincin putih 4px, `--shadow-fab` (tanpa efek glow) | 4 batang gelombang suara tegas `#FFFFFF` (lebar 3px, gap 3px) yang tingginya mengikuti level suara mikrofon asli (8-20px) | `Mendengarkan...` + timer `0:04` (tabular) | Berhenti & kirim | `Berhenti merekam` |
| **Processing** (Memproses AI) | Fill `#202022`, cincin putih 4px, `--shadow-fab` | Spinner tenang 20px `#FFFFFF` (garis 2px, busur 25%, berputar 900ms linear) | `Memproses...` | Tidak ada (tombol `aria-busy`, nonaktif) | `Notara sedang memproses` |
| **Speaking** (Menjawab) | Fill `#202022` + ring tipis `2px solid #F55814`, cincin putih 4px, `--shadow-fab` | 3 batang equalizer tenang `#FFFFFF`, naik-turun pelan (1.2s ease-in-out, fase berbeda) | `Notara bicara` + tombol **Jeda** / **Stop** di header drawer | Hentikan suara Notara | `Hentikan suara Notara` |

Aturan perilaku:
- Pergantian state memakai transisi warna 150ms; **tidak ada** kedip, blink, efek glow, atau scale berulang.
- `prefers-reduced-motion: reduce` → semua animasi berulang dimatikan; state tetap terbaca dari warna, ikon statis (gelombang diam, `Loader` statis, `Volume2`), dan teks status.
- Badge persetujuan tertunda: lingkaran 20px `bg #FEF9C3` teks `#854D0E` 12px/600 (cincin `2px #FFFFFF`) di kanan-atas FAB (`1`), `aria-label="1 menunggu persetujuan"`.
- Bila mikrofon ditolak/gagal 2×: kembali ke Idle, drawer menyorot input teks (lihat §5.4).

### 5.4 Notara Voice Drawer (Bottom Sheet global)

**Snap point (mobile):** `50%` tinggi layar saat mulai mendengarkan → otomatis naik ke `90%` saat kartu persetujuan muncul. Bisa ditarik turun untuk menutup. Overlay `rgba(32, 32, 34, 0.40)`; menutup drawer **tidak** membatalkan kartu (kartu tersimpan sebagai tertunda).

```
┌────────────────────────────────────┐ rounded-t-2xl, bg #FFFFFF
│            ─────  (handle)          │
│ ● Mendengarkan... 0:04    [🔇] [✕] │ Header 56px: status + E4 mute/stop + tutup
├────────────────────────────────────┤
│                 ┌────────────────┐ │ E1 Transkrip
│                 │ Nabati keju     │ │  gelembung pengguna: kanan,
│                 │ satu, teh pucuk │ │  bg #FFF1EB, teks #202022, rounded-xl
│                 └────────────────┘ │
│ Notara                              │  balasan Notara: kiri, tanpa gelembung,
│ Oke, 2 barang. Totalnya Rp 6.500.   │  label "Notara" caption #66645E
│                                     │
│ ┌ Kartu Persetujuan (E2) ─────────┐ │ Slot kartu HITL (§5.5)
│ └─────────────────────────────────┘ │
│ [Catat Penjualan] [Catat Kasbon] → │ Quick prompt chips (hanya saat kosong)
├────────────────────────────────────┤
│ [ Ketik perintah...          ] (🎙)│ E3 Footer sticky: input 48px + Mic 56
└────────────────────────────────────┘
```

- **Header (56px):** titik status 8px (Idle `#66645E`, Listening `#DC2626`, Processing `#202022`, Speaking `#F55814`) + teks status (`text-label`). Kanan: tombol **Mute/Stop** (`VolumeX`/`Square`, 48×48) dan **Tutup** (`X`, 48×48).
- **E1 Transkrip:** gelembung pengguna maks 80% lebar, `bg #FFF1EB`, teks wajib `#202022` (atau `#B83B06`), `body` 16px. Balasan Notara `body` 16px `#202022`. Gelembung terbaru auto-scroll ke bawah. Saat Listening, teks sementara tampil muted (`#66645E`, italic tidak dipakai) dengan placeholder `Mendengarkan...`.
- **Quick Prompt Chips:** tinggi 40px (area tap 48px), `rounded-full`, `bg #FFFFFF`, `border 1px solid #E5E2DC`, `text-label`. Isi persis dari PRD: `Catat Penjualan`, `Catat Kasbon`, `Hari ini untung berapa?`, `Stok minuman hampir habis, urus`. Scroll horizontal, tanpa scrollbar terlihat.
- **E3 Input teks cadangan:** input 48px `rounded-md`, `border 1px solid #E5E2DC`, placeholder `Ketik perintah...`. Saat ada teks, Mic di sebelahnya berganti menjadi tombol **Kirim** (`SendHorizontal`, `bg #F55814`, pressed `#D9480A`, ikon `#FFFFFF`, 56×56), pola yang sudah akrab dari WhatsApp.
  - Saat STT gagal 2×: input mendapat fokus otomatis (ring `2px solid #202022`) + teks bantu di atasnya `Suara kurang jelas. Silakan ketik perintah di sini.` (`#854D0E`, `body-sm`).
- **Offline:** input & mic nonaktif, teks bantu netral `Sedang offline. Notara bisa dipakai lagi setelah tersambung.`

### 5.5 Kartu Persetujuan HITL (3 tingkat risiko)

**Anatomi umum (semua tingkat):** `bg #FFFFFF`, **border netral seragam `1px solid #E5E2DC`** (tanpa garis tepi berwarna dan tanpa shadow), `rounded-xl`, padding 16px, gap vertikal 12px. Perbedaan tingkat risiko hanya ditandai lewat **badge pill kecil** di header card dan label tombol aksi.

```
┌───────────────────────────────────────┐
│ (Risiko Rendah)            (Menunggu)  │ ← baris 1: badge pill risiko (kiri) + status (kanan)
│ Catat penjualan tunai                  │ ← judul aksi (text-card)
│ ───────────────────────────────────── │
│ Nabati Keju 500g        1 ×  Rp 3.500  │ ← isi: baris item, angka rata kanan, tabular
│ Teh Pucuk 350ml         1 ×  Rp 3.000  │
│ ───────────────────────────────────── │
│ Total                        Rp 6.500  │ ← total: text-card 700
│ [          OK / Simpan            ]    │ ← aksi
│ [ Edit ]  [ Batal ]   atau ucapkan "OK"│
└───────────────────────────────────────┘
```

> Kartu HITL berada langsung di permukaan drawer (bukan kartu di dalam kartu). Blok tambahan di dalam kartu (alasan agen, draf pesan) memakai **inset panel**: `bg #F2EFE9`, `rounded-sm`, padding 12px, **tanpa border dan tanpa shadow**.

| | **Risiko Rendah** | **Risiko Sedang** | **Risiko Tinggi** |
| --- | --- | --- | --- |
| Contoh aksi (PRD) | Catat penjualan, catat kasbon, tambah/ubah produk, catat pelunasan, tambah supplier | Koreksi/batal transaksi, penyesuaian stok opname | Kirim WA PO ke supplier, tagih kasbon via WA, hapus produk/supplier, ubah pengaturan sensitif |
| Border card | `1px solid #E5E2DC` (seragam) | `1px solid #E5E2DC` (seragam) | `1px solid #E5E2DC` (seragam) |
| Badge pill header | `Risiko Rendah` (`#EAF6EE` / `#166534`) | `Risiko Sedang` (`#FEF9C3` / `#854D0E`) | `Risiko Tinggi · Butuh PIN` (`#FEE2E2` / `#991B1B`) |
| Isi | Ringkasan item + jumlah + total | Tabel **Sebelum → Sesudah** per item + baris **Dampak** (stok, omzet/kas, sisa utang) | Draf pesan WA (textarea bisa diedit, inset panel) + **Alasan Notara** (inset panel, `body-sm`) + tujuan (nama supplier/pelanggan + nomor) |
| Aksi primer | **`OK / Simpan`** (Structural `#202022`, full width 48px) | **`Konfirmasi Perubahan`** (Structural `#202022`, full width 48px) | **`Approve & Eksekusi`** (Structural `#202022`, full width 48px) → membuka **Modal PIN** (§5.6). Untuk hapus: **`Hapus Permanen`** (Destructive `#DC2626`) → Modal PIN. |
| Aksi lain | `Edit` (Secondary) + `Batal` (Ghost), sejajar 50/50 | `Batal` (Secondary) | `Tolak` (Secondary) |
| Persetujuan lisan | Ya, teks bantu `atau ucapkan "OK"` (`caption #66645E`) | Tidak | Tidak |
| Tombol primer aktif jika | selalu | pratinjau dampak sudah tampil | draf terisi (tidak kosong) |

**Tabel Sebelum → Sesudah (Risiko Sedang):** 3 kolom `Barang | Sebelum | Sesudah`, header tabel `#F2EFE9`, angka rata kanan, nilai berubah ditebalkan (600); baris Dampak memakai teks bertanda: `Stok Aqua 1L +1`, `Omzet -Rp 4.000`.

**Siklus status kartu (pojok kanan atas, badge pill kecil):**

| Status | Badge Pill | Perubahan kartu |
| --- | --- | --- |
| `Menunggu` | Netral (`#F2EFE9` / `#4A4843`) | Tombol aktif. |
| `Berhasil Dieksekusi` | Aman (`#EAF6EE` / `#166534`) + ikon `Check` | Tombol diganti satu baris `Tersimpan 14:32`; kartu tetap terlihat (riwayat percakapan). |
| `Ditolak` | Netral (`#F2EFE9` / `#4A4843`) | Tombol hilang; Notara membalas `Oke, dibatalkan. Mau diubah dulu?` |
| `Gagal` | Kritis (`#FEE2E2` / `#991B1B`) + ikon `CircleAlert` | Alasan singkat `body-sm #991B1B` + tombol `Coba Lagi` (Structural) & `Tutup` (Secondary). |
| `Kedaluwarsa` | Netral (`#F2EFE9` / `#4A4843`) | Teks `Sudah lewat 15 menit.` + tombol `Susun Ulang` (Secondary). |

**Antrean persetujuan (lebih dari 1 kartu):** penanda `1/3` (tabular) di kanan atas + panah `ChevronLeft/Right` 48×48; geser manual (tidak pernah otomatis). Di bawah antrean: tombol `Approve Semua (3)` (Structural `#202022`), meminta PIN **satu kali** untuk semua kartu Risiko Tinggi.

### 5.6 Modal PIN 6 Digit

- **Mobile:** bottom sheet setinggi konten (±520px), di atas drawer/sheet lain (z 60). **Desktop:** dialog 400px di tengah.
- Isi dari atas ke bawah:
  1. Judul `Masukkan PIN` (`text-section`) + tombol tutup.
  2. Konteks satu baris (`body-sm #66645E`): `Untuk kirim pesanan WA ke Agen Tirta Jaya` / `Untuk hapus Kopi Sachet X`.
  3. **6 kotak digit**: masing-masing `44×52`, gap 8px (total 304px, muat di 328px), `rounded-sm`, `border 1px solid #E5E2DC`, kotak aktif mendapat focus ring `2px solid #202022`. Input/tampilan memakai **`JetBrains Mono`** (`font-mono tabular-nums`); digit terisi ditampilkan sebagai titik 12px `#202022` (tersamar).
  4. Baris pesan (tinggi tetap 20px agar layout tidak melompat): kosong / error.
  5. **Keypad angka 3×4**: tombol `1-9`, `0`, `⌫` (`Delete`), sel kiri bawah kosong. Tiap tombol **minimal 96×56**, `bg #FFFFFF`, `border 1px solid #E5E2DC`, `rounded-md`, angka **`JetBrains Mono`** (`font-mono`) 24px/600 tabular. Pressed `bg #F2EFE9` + `scale(0.97)`.
  6. Tautan `Lupa PIN?` (Ghost, 48px), tidak tampil untuk Demo User; Demo User melihat `PIN demo: 123456` (`caption #66645E`, angka `123456` dalam `font-mono`).
- **Perilaku:** kirim otomatis saat digit ke-6 diisi (tidak perlu tombol OK). Keyboard fisik/desktop didukung (input tersembunyi `inputMode="numeric"`, `autocomplete="one-time-code"`, `maxLength={6}`).
- **PIN salah:** kotak tetap berpermukaan `#FFFFFF` dengan border `#E5E2DC` dan ring fokus error `#DC2626`, pesan `PIN salah (sisa percobaan: 3)` (`#991B1B`), digit dikosongkan. Tidak ada animasi goyang.
- **Terkunci (5× salah):** keypad nonaktif, pesan `PIN dikunci 5 menit. Coba lagi pukul 14:37.` + tautan `Lupa PIN?`.
- **Memproses:** keypad nonaktif, baris pesan `Memeriksa PIN...` dengan spinner 16px.

### 5.7 Komponen dasar (dipakai lintas halaman)

| Komponen | Spesifikasi |
| --- | --- |
| **Tombol** | Tinggi 48px (Signal Orange CTA / Structural / Secondary / Destructive), 40px untuk tombol di dalam baris daftar (area tap tetap 48px lewat padding). Padding x 16px. Ikon 20px, gap 8px. Full width di sheet & kartu HITL. |
| **Input / Select / Textarea** | Tinggi 48px, padding x 12px, `text-body` 16px, `border 1px solid #E5E2DC`, read-only `bg #F2EFE9`, focus ring `2px solid #202022`, label `text-label` di atas (gap 8px), teks bantu/error `body-sm` di bawah. Input uang: awalan `Rp` di dalam input, `inputMode="numeric"`, tampil berpemisah ribuan. |
| **Stepper `-/+`** | Tombol 40×40 (`rounded-sm`, `border 1px solid #E5E2DC`) + angka tabular di tengah lebar 48px. Total 128px. |
| **Chip filter** | Tinggi 36px (area tap 48px), `rounded-full`, padding x 12px, `text-label`. Satu baris scroll horizontal. Diam: `bg #FFFFFF`, `border 1px solid #E5E2DC`, teks `#202022`. Terpilih: `bg #FFF1EB`, teks `#B83B06` (atau `#202022`), ikon `Check` 16px di depan. |
| **Tabs** | Tinggi 48px, latar `#FFFFFF` dengan garis bawah `1px solid #E5E2DC`; tab aktif teks `#202022` 600 + garis 2px `#F55814`; tab diam `#66645E`. Lebar tab sama (`flex-1`) untuk 2-3 tab. Menempel (sticky) di bawah top bar saat scroll. |
| **Badge pill status** | Tinggi 22px, padding x 10px, `rounded-full`, `caption` 12px/600, latar & teks mengikuti §2.1D (`#EAF6EE`/`#166534`, `#FEF9C3`/`#854D0E`, `#FEE2E2`/`#991B1B`, `#F2EFE9`/`#4A4843`), tanpa border. Ikon 12px opsional di depan. |
| **Kartu** | `bg #FFFFFF`, **`border 1px solid #E5E2DC` seragam**, `rounded-xl`, padding 16px, tanpa garis tepi berwarna dan tanpa shadow. Kartu yang bisa diketuk: pressed `bg #F2EFE9`. |
| **Baris daftar** | Tinggi min 64px, padding 12px 16px, pemisah `1px solid #E5E2DC` antar baris di dalam satu kartu daftar (bukan kartu per baris jika > 5 item sejenis). |
| **Toast** | Muncul di atas (di bawah top bar), lebar konten (358px), `rounded-md`, `bg #FFFFFF` + `border 1px solid #E5E2DC` + `--shadow-fab` + ikon/badge status + teks `body-sm #202022`. Satu toast sekaligus, 4 detik, bisa digeser. Contoh: `Produk berhasil disimpan`, `2 terkirim, 1 gagal`. |
| **Bottom sheet umum** | Handle, judul `text-section` + `X`, konten scroll, **sticky footer** berisi tombol (Structural di kanan/atas, Batal di kiri/bawah). Padding 16px. Transisi §5.9. |
| **Dialog konfirmasi** | Untuk aksi tanpa PIN (mis. `Reset data demo?`, `Batalkan PO?`): judul, 1-2 kalimat dampak, 2 tombol sejajar. |
| **Banner inline** | Tinggi min 48px, `rounded-md`, `bg #FFFFFF` + `border 1px solid #E5E2DC` (tanpa garis tepi berwarna), badge pill status + teks `#202022` + aksi teks. Contoh banner produk mirip (`#FEF9C3`/`#854D0E`): `Sudah ada "Nabati Keju 250g". Mau digabung?` + `Gabung ke Produk Eksisting` / `Tetap Buat Baru`. |

### 5.8 State sistem

**Skeleton loading** (bukan spinner polos)
- Bentuk persis kartu aslinya: kartu metrik = kotak label 60×12 + kotak angka 100×24; baris transaksi = lingkaran 40px + 2 garis (160×14, 96×12) + kotak nominal 64×16 di kanan.
- Warna blok `#F2EFE9` di atas kartu `#FFFFFF` (`border 1px solid #E5E2DC`); kartu dan border tetap tampil.
- Animasi: opacity 1 ↔ 0.6, 1.2s ease-in-out (tanpa shimmer bergerak). Mati saat `prefers-reduced-motion`.
- Jumlah skeleton = jumlah item yang biasa tampil (4 metrik, 5 transaksi, 6 produk).

**Empty state**
- Di dalam area yang kosong (bukan layar penuh), rata tengah, padding vertikal 32px: ikon `lucide` 32px `#66645E` di lingkaran 56px `#F2EFE9` · kalimat `body #202022` · **satu** tombol (Secondary atau Signal Orange CTA jika itu aksi utama halaman).
- Copy lugas tanpa basa-basi (§6), contoh:
  - Beranda (transaksi): `Belum ada transaksi hari ini. Tekan tombol mikrofon atau catat manual untuk mulai.` → tombol `Bicara dengan Notara`.
  - Produk: `Belum ada produk. Tambah produk manual atau ucapkan ke Notara.` → `+ Tambah Manual`.
  - Transaksi (filter): `Belum ada transaksi pada filter ini.` → `Hapus Filter`.
  - Peringatan proaktif kosong: kartu `#FFFFFF` (`border 1px solid #E5E2DC`) satu baris dengan badge pill `Aman` (`#EAF6EE`/`#166534`) dan teks `Semua stok & kasbon aman.`

**Offline state**
- Banner penuh lebar di bawah top bar (mobile) / di atas header konten (desktop), tinggi 40px, `bg #FFFFFF`, border bawah `1px solid #E5E2DC`, badge pill `Offline` (`#F2EFE9`/`#4A4843`) + ikon `WifiOff` 16px `#4A4843` + teks `body-sm #4A4843`: `Sedang offline. Data terakhir tetap bisa dilihat.`
- **Tidak memblokir** pembacaan: konten cache tetap tampil normal. Semua aksi tulis (simpan, approve, kirim, mic) **nonaktif** dengan opacity 0.45; mengetuknya memunculkan toast `Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.`
- Saat kembali online: banner hilang, toast singkat `Tersambung lagi.`

**Error memuat data**
- Di dalam kartu yang gagal (`bg #FFFFFF`, `border 1px solid #E5E2DC`): ikon `CircleAlert` `#991B1B`, `Gagal memuat data.` + tombol `Coba Lagi` (Secondary). Kartu lain tetap tampil.

### 5.9 Micro-interaction & motion

| Interaksi | Spesifikasi |
| --- | --- |
| Tekan tombol/kartu/chip | `scale(0.97)` (kartu `0.98`) + warna hover/pressed, 120ms ease-out; lepas 160ms. |
| Buka bottom sheet | `translateY(100%) → 0`, 280ms `--ease-sheet`; overlay fade 200ms. |
| Tutup bottom sheet | 200ms ease-in. Bisa ditarik turun (drag) > 30% tinggi untuk menutup. |
| Ganti tab / chip | Garis bawah tab (`#F55814`) bergeser 200ms; konten ganti tanpa animasi slide. |
| Toast | Masuk dari atas `translateY(-8px)` + fade 200ms. |
| Angka berubah setelah aksi (mis. omzet naik) | Latar baris/kartu kilas `#FFF1EB` → `#FFFFFF` 600ms, satu kali. Tidak ada animasi menghitung angka. |
| Mic FAB | Lihat §5.3. |
| **Dilarang** | 3D tilt, parallax, carousel otomatis, confetti, bounce, shake, elemen mengambang naik-turun, hover-lift kartu, animasi saat scroll. |

---

## 6. Anti-Slop Copywriting & Microcopy Rules

Seluruh desain UI, dummy data (`frontend/src/data/mockData.js`), komponen React, notifikasi, dan contoh respons suara AI wajib mematuhi 5 aturan copywriting berikut tanpa pengecualian:

1. **Dilarang Keras Menggunakan Em-Dash dan En-Dash:**
   - Tidak boleh ada karakter em-dash (U+2014) atau en-dash (U+2013) di seluruh teks UI, judul, subjudul, label, placeholder, empty state, toast notifikasi, maupun contoh respons suara AI.
   - Pengganti wajib:
     - Titik (`.`), koma (`,`), atau titik dua (`:`) untuk pemisah kalimat/penjelasan.
     - Tanda hubung biasa (`-`) untuk rentang angka atau kode (contoh: `4-7 hari`, `PO-001`, `360px-430px`).
     - Titik tengah (`·`) untuk pemisah metadata singkat (contoh: `Risiko Tinggi · Butuh PIN`, `Sisa 15 · laku 12/hari`).
2. **Bahasa Indonesia Operasional yang Lugas:**
   - Gunakan bahasa pemilik warung sehari-hari yang pendek, jelas, dan langsung ke tindakan.
   - Contoh benar: `Catat laku`, `Stok tinggal 3 dus`, `Kirim pesanan ke supplier`, `Konfirmasi pesanan`, `Catat Bayar`, `Terima Barang Datang`.
3. **Dilarang Klise AI & Jargon Marketing:**
   - Dilarang memakai kata atau frasa klise seperti `"pintar"`, `"cerdas"`, `"revolusioner"`, `"otomatisasi AI"`, `"tingkatkan produktivitas warung Anda"`, `"kelola bisnis dengan mudah"`, `"magic/ajaib/canggih/seamless"`.
   - Dilarang pembuka obrolan AI yang bertele-tele seperti `"Halo! Ada yang bisa saya bantu hari ini?"`. Ganti dengan perintah langsung yang ringkas seperti `"Siap. Tekan mic lalu bicara."` atau `"Mau catat apa?"`.
4. **Dilarang Tanda Seru Berlebihan & Emoji pada UI Inti:**
   - Hindari tanda seru (`!`) pada label tombol, header, badge, dan pesan sistem.
   - Dilarang menggunakan emoji sebagai ikon antarmuka (termasuk kilau, roket, robot, centang emoji). Gunakan ikon `lucide-react` monokrom yang konsisten.
5. **Empty State & Error Informatif Tanpa Basa-Basi:**
   - Nyatakan kondisi saat ini dan satu aksi berikutnya secara langsung tanpa permintaan maaf berlebihan atau kata `"Ups"`.
   - Contoh benar:
     - Empty state: `"Belum ada transaksi hari ini. Tekan tombol mikrofon atau catat manual untuk mulai."`
     - Error: `"PIN salah (sisa percobaan: 3)."`, `"Stok Aqua 600ml tinggal 2 botol, dicatat 3 botol. Kurangi jumlah atau cek stok fisik."`

| Konteks | Dilarang (AI Slop) | Wajib (Lugas & Operasional) |
| --- | --- | --- |
| Pembuka Voice Drawer | `"Halo! Asisten cerdas Anda siap membantu hari ini!"` | `"Siap. Tekan mic lalu bicara."` |
| Metadata & rentang | `"Kasbon 4 sampai 7 hari"` dengan dash panjang | `"Kasbon 4-7 hari"`, `"Risiko Tinggi · Butuh PIN"` |
| Peringatan stok | `"Perhatian! Stok hampir habis, segera optimalkan!"` | `"Nabati Keju 500g sisa 15, laku 12/hari. Habis sekitar 1 hari lagi."` |
| Empty state | `"Belum ada data nih! Yuk mulai perjalanan bisnismu!"` | `"Belum ada transaksi hari ini. Tekan tombol mikrofon atau catat manual untuk mulai."` |
| Error PIN | `"Ups! PIN yang kamu masukkan salah!"` | `"PIN salah (sisa percobaan: 3)."` |

---

## 7. Strict Bans / Anti-AI-Slop Checklist

Centang **semua** sebelum satu layar dinyatakan selesai di FigCraft maupun di kode.

**Warna, kartu & permukaan**
- [ ] Tidak ada hex di luar palet terkunci §2.1 (kecuali logo Google).
- [ ] **Dilarang** memakai gradient apa pun (semua permukaan, tombol, dan aksen wajib *flat solid*).
- [ ] **Dilarang** memakai garis tepi berwarna pada card (`border-l-3`, `border-l-4`, atau border kartu merah/kuning/hijau). Seluruh card wajib `#FFFFFF` + `1px solid #E5E2DC`.
- [ ] **Dilarang** memakai blok kartu penuh berwarna pastel untuk status atau kartu HITL (status hanya ditandai via **badge pill kecil** + label tombol aksi).
- [ ] Di atas Signal Orange (`#F55814`), teks wajib `#FFFFFF` bold (`15px-16px`) atau ikon `#FFFFFF`; di atas `#FFF1EB`, teks wajib `#202022` atau `#B83B06`.
- [ ] Tidak ada glow, neon, atau drop shadow berwarna.
- [ ] Tidak ada glassmorphism / `backdrop-blur` (overlay sheet pun tanpa blur).
- [ ] Tidak ada blob/lingkaran blur dekoratif di latar.
- [ ] Shadow hanya pada Bottom Nav, Mic FAB, sheet/dialog, toast (netral turunan `#202022`).
- [ ] Proporsi warna terasa ~85/10/5; maksimal satu tombol Signal Orange (`#F55814`) per layar/sheet.

**Struktur**
- [ ] Tidak ada kartu di dalam kartu (pakai inset panel `#F2EFE9` tanpa border, atau baris berpemisah `1px solid #E5E2DC`).
- [ ] Tepi kiri = tepi kanan (16px mobile; 24/32px desktop) di setiap elemen termasuk banner & chip pertama.
- [ ] Tidak ada area kosong tak disengaja; halaman pendek ditutup empty state/kartu yang bermakna.
- [ ] Semua target sentuh ≥ 48×48 (FAB 56×56), jarak antar target ≥ 8px.
- [ ] Aksi utama ada di sepertiga bawah layar atau sticky footer sheet.

**Tipografi & angka**
- [ ] Hanya **`Arimo`** (`--font-sans`, bobot `400`/`500`/`600`/`700`) untuk seluruh teks UI & nominal Rupiah, serta **`JetBrains Mono`** (`--font-mono`, bobot `500`/`600`) khusus untuk PIN 6 digit, kode PO/SKU, dan timestamp audit trail.
- [ ] Tidak ada teks < 12px (caption/badge minimal `12px`, body/daftar item minimal `14px` di layar `360px`); semua input `16px`.
- [ ] Semua angka memakai `tabular-nums` + `font-feature-settings: "tnum" 1, "lnum" 1`, Rupiah `Rp 1.245.000`, kolom angka rata kanan, satuan selalu tertulis.

**Ikon & ilustrasi**
- [ ] Hanya ikon `lucide-react` monokrom, satu ukuran per konteks (16/20/24), stroke default.
- [ ] Tidak ada ikon dekoratif tanpa fungsi (setiap ikon = tombol, status, atau penanda jenis).
- [ ] Tidak ada ilustrasi 3D, emoji sebagai ikon UI, maskot robot, atau gambar "AI" (otak, sirkuit, kilau).
- [ ] Tidak ada foto stok.

**Copywriting (§6)**
- [ ] Nol karakter em-dash dan en-dash di seluruh teks UI, dummy data, notifikasi, dan contoh respons AI.
- [ ] Bahasa Indonesia operasional yang lugas, kalimat pendek, kata kerja di depan tombol (`Catat laku`, `Kirim pesanan ke supplier`, `Simpan Pembayaran`).
- [ ] Tidak ada jargon marketing/AI (`pintar`, `cerdas`, `revolusioner`, `otomatisasi AI`, `tingkatkan produktivitas warung Anda`, `kelola bisnis dengan mudah`).
- [ ] Tidak ada tanda seru berlebihan atau emoji pada UI inti.
- [ ] Empty state & pesan error menyatakan kondisi + satu aksi berikutnya tanpa basa-basi.
- [ ] Label tombol HITL konsisten dengan PRD (`OK / Simpan`, `Konfirmasi Perubahan`, `Approve & Eksekusi`, `Tolak`).

**Motion**
- [ ] Hanya interaksi di §5.9. Tidak ada carousel otomatis, tilt, parallax, confetti, shake.
- [ ] `prefers-reduced-motion` dihormati.

**Dibuang dari taste-skill (tidak berlaku untuk app ini):** `starter.html`, `gate.mjs`, aturan "satu section per layar 1440×900", kewajiban 12-20 foto, scene WebGL/shader, "award-site moments", hero entrance, dan hover-lift kartu.

---

## 8. Panduan Eksekusi Bertahap untuk FigCraft MCP

> Tahap ini **belum dijalankan**. Mulai hanya setelah DESIGN.md disetujui.

### 8.1 Struktur file & penamaan

**Halaman (page) di file FigCraft:**
```
00 Foundation
01 Components
02 Shell & Notara
10 P1 Auth
20 P2 Beranda
30 P3 Produk
40 P4 Transaksi
50 P5 Restock
60 P6 Laporan
70 P7 Riwayat Agen
80 P8 Pengaturan
90 Desktop
```

**Nama frame:** `P{halaman}-{urut} {Nama Layar} / {State}` (contoh: `P2-01 Beranda / Default`, `P2-02 Beranda / Loading`, `P4-05 Tagih WA / PIN Salah`). Desktop: `D-P2 Beranda / 1280`.

**Nama komponen & varian:** `Kategori/Nama` dengan properti varian: `Button` {variant: brand | primary | secondary | ghost | destructive, size: md | sm, state: default | pressed | disabled | loading}, `MicFab` {state: idle | listening | processing | speaking, pending: true | false}, `HitlCard` {risk: low | medium | high, status: menunggu | berhasil | ditolak | gagal | kedaluwarsa}, `Badge` {tone: safe | warning | critical | neutral | demo}, `NavItem` {active: true | false, indicator: none | dot}.

**Variabel FigCraft:** buat koleksi `color` (semua token §2.1 dengan nama sama seperti CSS: `background`, `card`, `muted`, `border`, `foreground`, `muted-foreground`, `brand`, `brand-hover`, `brand-soft`, `brand-soft-foreground`, `primary`, `primary-hover`, `secondary`, `destructive`, `destructive-hover`, `status-safe-bg`, `status-safe-fg`, `status-warning-bg`, `status-warning-fg`, `status-critical-bg`, `status-critical-fg`, `status-neutral-bg`, `status-neutral-fg`), `space` (4-48), `radius` (xs 6 ... 2xl 24, full), dan text style sesuai §3.2 (`display`, `metric`, `title`, ..., `mono-pin`, `mono-code`). Semua layar wajib memakai variabel/style ini tanpa nilai lepas.

### 8.2 Aturan auto-layout

- Frame layar mobile: `390×844`, auto-layout **vertikal**, padding kiri/kanan **16**, isi `fill container`.
- Urutan lapisan frame mobile: `TopAppBar` (fixed, 56) → `OfflineBanner`/badge (opsional) → `Content` (scroll, gap **24** antar bagian, padding bawah 112) → `BottomNav` (fixed bottom, 64 + 34 safe area di frame iPhone).
- Di dalam bagian: gap **12** antar kartu, gap **8** antar elemen kecil.
- Kartu: auto-layout vertikal, padding 16, gap 12, `fill` lebar, `bg #FFFFFF`, `border 1px solid #E5E2DC`.
- Baris angka: auto-layout horizontal `space-between`; teks angka rata kanan.
- Bottom sheet: frame terpisah di atas layar dasar yang diredupkan (overlay 40% `#202022`), sticky footer sebagai auto-layout terpisah.
- Grid 2×2 metrik: auto-layout wrap, 2 kolom, gap 12.
- Desktop: frame `1280×800`, auto-layout horizontal: `Sidebar` (248, fixed) + `Main` (fill, padding 32, max konten 1040).

### 8.3 Urutan pembuatan (satu per satu, verifikasi tiap langkah)

**Langkah 1: `00 Foundation`**
1. `F-01 Colors`: swatch semua token + label hex + peran; contoh pola card seragam (`#FFFFFF` + `1px solid #E5E2DC`) + badge pill per status.
2. `F-02 Typography`: semua text style `Arimo` (`Rp 1.245.000`, `Nabati Keju 500g`, `Stok tinggal 3 dus`) & `JetBrains Mono` (`PIN 123456`, `PO-2026-0142`, `10 Des, 14:32:08`).
3. `F-03 Spacing & Radius & Elevation`: skala 4px, contoh radius, 3 shadow yang diizinkan.
4. `F-04 Icons`: daftar ikon `lucide` yang dipakai + ukurannya.

**Langkah 2: `01 Components`**
Button · Input (diam/fokus/error/disabled, input Rupiah) · Stepper · Chip · Tabs · Badge Pill · Kartu dasar (seragam `1px solid #E5E2DC`) · Baris daftar · Toast (4 tone) · Banner inline · Dialog konfirmasi · Bottom sheet dasar · Skeleton (metrik, baris transaksi, kartu produk) · Empty state · Offline banner · `MicFab` 4 state (+pending) · `HitlCard` 3 risiko × 5 status · Antrean `1/N` · `PinModal` (kosong, terisi 3, salah, terkunci, memproses).

**Langkah 3: `02 Shell & Notara`**
1. `S-01 Shell Mobile / Default` (top bar + nav, Beranda aktif) dan `/ Demo` (badge DEMO) dan `/ Offline`.
2. `S-02 Lainnya Sheet` (dengan indikator merah & badge pill `5 menipis`).
3. `S-03 Notifikasi Drawer` (kartu stok menipis + kasbon, tombol `Urus Restock`, `Tagih WA`, `Nanti`).
4. `S-04 Notara Drawer / Idle` (chips) · `/ Listening` · `/ Processing` · `/ Speaking` · `/ STT Gagal` (input disorot).
5. `S-05 Notara Drawer / HITL Rendah` · `/ HITL Sedang` · `/ HITL Tinggi` · `/ HITL Tinggi + PIN` · `/ Antrean 1/3` · `/ Gagal`.
6. `S-06 Toast` contoh di atas layar.

**Langkah 4: Halaman 1 sampai 8 (`390×844`)**

| Frame | Isi utama (urut atas → bawah) |
| --- | --- |
| **P1-01 Login / Masuk** | Header branding ringkas (logo 40, `Notara`, `Catat penjualan, stok, kasbon, dan restock warung lewat suara`) · **Kartu Demo** (`bg #FFFFFF`, `border 1px solid #E5E2DC`, badge pill `DEMO` `#202022` teks `#FFFFFF`, judul `Coba langsung dengan data warung contoh tanpa daftar`, tombol Signal Orange `#F55814` `Masuk Mode Demo`, caption `PIN demo: 123456` dengan digit `font-mono`) terlihat tanpa scroll · Tabs `Masuk` / `Daftar Toko` · tombol Google `Lanjutkan dengan Google` (komponen resmi `@react-oauth/google`, tema outline, lebar penuh, 48px) · pemisah `atau` · Email, Kata Sandi (toggle lihat), `Lupa kata sandi?` · tombol Structural `#202022` `Masuk ke Toko`. Tanpa top bar/nav. |
| P1-02 Daftar Toko | Sama, tab `Daftar Toko`: Nama Pemilik, Nama Warung, Email, Kata Sandi, Konfirmasi, PIN 6 digit + keterangan PIN · `Daftar & Buka Toko`. |
| P1-03 Lengkapi Toko (Onboarding Google) | Sheet wajib (tanpa tombol tutup): Nama & Email Google (read-only), Nama Warung, PIN 6 digit · `Simpan & Buka Toko`. |
| P1-04 Menyiapkan Demo | Overlay penuh `#FBFAF6`, spinner 24 + `Menyiapkan data contoh warung...`. |
| P1-05 Lupa Kata Sandi | Sheet: Email · `Kirim Tautan Reset`. |
| P1-06 Error Inline | Login dengan pesan `Email atau kata sandi salah.` |
| **P2-01 Beranda / Default** | Judul sapaan `Selamat pagi, mau catat apa?` sebagai bagian dari Hero card · **Grid 2×2 metrik**: Omzet Hari Ini (+ `12 transaksi · Kas masuk Rp ...`), Untung Bersih, Kasbon Aktif (+ `3 pelanggan`), Peringatan Stok (badge pill kritis jika > 0), tiap kartu ikon `ChevronRight` 16 kecil sebagai tanda bisa diketuk · **Hero Voice Card** (tombol Secondary besar 56px `Bicara dengan Notara` + chips) · **Perlu perhatian** (maks 3 kartu ber-border `1px solid #E5E2DC`: C1 stok menipis `Nabati Keju 500g sisa 15, laku 12/hari. Habis sekitar 1 hari lagi.` + badge pill `Menipis` + `Urus Restock`; C2 kasbon `Bu Siti · Rp 15.000, lewat 7 hari` + badge pill `Lewat 7 hari` + `Tagih WA`) · **Transaksi terakhir** + `Lihat Semua →` (5 baris: ikon jenis, ringkasan, `HH:mm`, nominal, tombol `Koreksi`). |
| P2-02 Beranda / Loading | Skeleton semua bagian. |
| P2-03 Beranda / Toko Baru | Metrik `Rp 0` + `Belum ada transaksi hari ini`, kartu `Semua stok & kasbon aman`, empty state transaksi. |
| P2-04 Beranda + Notara Listening | Layar dasar redup + drawer 50%. |
| **P3-01 Produk / Katalog** | Judul `Produk` · Tabs `Katalog Produk` / `Supplier` / `Stok Opname` · Search `Cari nama, panggilan, atau varian` · chips status (`Semua`, `Menipis`, `Habis`) + chips kategori · baris 2 tombol `+ Tambah Manual` (Secondary) & `Tambah via Suara` (Secondary + `Mic`) · daftar kartu produk (`border 1px solid #E5E2DC`): nama + badge varian, kategori/alias (caption), `Modal Rp 2.000 · Jual Rp 3.000 · Untung Rp 1.000/pcs` (tabular), badge pill stok (`Sisa 40` aman / `Sisa 5` peringatan / `Habis` kritis), supplier, ikon `Pencil` & `Trash2` 48×48. |
| P3-02 Form Produk (Tambah) | Sheet: field PRD + banner produk mirip (`bg #FFFFFF`, `border 1px solid #E5E2DC`, badge pill `#FEF9C3`/`#854D0E`) + dropdown supplier dengan label `Sesuai Sektor` · footer `Batal` / `Simpan Produk`. |
| P3-03 Form Produk (Edit) | Stok read-only + `Koreksi Stok` & `Catat Barang Masuk`. |
| P3-04 Hapus Produk | Dialog risiko tinggi: nama produk, dampak (`Riwayat transaksi lama tetap tersimpan.`) → `Hapus Permanen` (Destructive `#DC2626`) → PIN Modal. |
| P3-05 Supplier | Chips sektor · kartu supplier: nama, nomor WA, badge pill sektor (netral), `Harga terakhir Rp 42.000/dus = Rp 1.750/botol` atau `Belum ada riwayat kulakan` · `+ Tambah Supplier`. |
| P3-06 Form Supplier | Nama, Nomor WA (`628...`), tag sektor multi-pilih, catatan · `Simpan`. |
| P3-07 Stok Opname / Mulai | G1 pilih cakupan + `Mulai Cek Manual` / `Pandu dengan Suara Notara` · kartu `Lanjutkan Opname` · riwayat opname. |
| P3-08 Stok Opname / Hitung | G2 baris: nama, `Sistem 15`, input `Fisik`, badge pill selisih `-3` · sticky `Tinjau Selisih`. |
| P3-09 Stok Opname / Ringkasan | G3 hanya item berselisih + pilihan penyebab + `Catat juga sebagai penjualan tunai` (toggle) + Sebelum→Sesudah · `Konfirmasi Penyesuaian Stok`. |
| **P4-01 Transaksi / Riwayat Penjualan** | Tabs `Riwayat Penjualan` / `Buku Kasbon` · search · chips periode · chips jenis (`Semua`, `Tunai`, `Kasbon`, `Pelunasan`, `Dibatalkan`) · kartu transaksi: `10 Des, 14:32`, badge pill jenis + status, ringkasan item, total & untung (kanan), `Detail / Koreksi`. |
| P4-02 Detail & Koreksi | Sheet Risiko Sedang: rincian item, `Ubah Jumlah Item` (stepper) / `Batalkan Transaksi`, kotak pratinjau dampak, alasan opsional · `Batal` / `Konfirmasi Perubahan`. |
| P4-03 Buku Kasbon | Ringkasan (Total Piutang, Jumlah Pelanggan) + `Tagih Semua Lewat Jatuh Tempo (WA)` + `+ Catat Kasbon` · chips · kartu pelanggan: nama, nomor/badge `Nomor WA belum ada`, sisa utang (kanan, `text-card` 700), badge pill umur (`Lewat 9 hari` kritis / `5 hari` peringatan / `2 hari` netral), `Terakhir ditagih 3 hari lalu`, tombol `Catat Bayar` & `Tagih WA`. |
| P4-04 Catat Bayar | Sisa utang (display), input nominal, `Lunas Penuh`, pratinjau sisa · `Simpan Pembayaran`. |
| P4-05 Draf Tagih WA | Draf per pelanggan (editable), alasan Notara, bagian `Dilewati (tanpa nomor)` · `Tolak` / `Approve & Kirim WA` → PIN · varian hasil `2 terkirim, 1 gagal` + `Kirim Ulang yang Gagal`. |
| P4-06 Catat Kasbon | Segmented `Utang Barang` / `Utang Uang`, nama pelanggan + saran, banner `Maksud Anda Bu Siti?`, nomor WA, item+stepper / nominal, pratinjau dampak · `Simpan Kasbon`. |
| P4-07 Detail Pelanggan | Nama & nomor (edit inline), utang aktif per entri, riwayat bayar, status tagih · `Catat Bayar` / `Tagih WA`. |
| **P5-01 Restock / Perlu Restock** | Tabs `Perlu Restock` / `Menunggu Barang` / `Riwayat PO` · kartu pemicu (`6 produk segera habis` + Primary `Minta Notara Susun Pesanan Semua`) · kartu produk: nama, sektor, `Sisa 15 · laku 12/hari · ±1 hari lagi`, `Saran beli: 2 dus`, supplier rekomendasi + harga referensi atau `Harga mengikuti konfirmasi supplier`, `Buat Draf PO` · bagian ringkas `Sudah Dipesan (2)` · varian `Belum Ada Supplier Cocok` + `Tambah Supplier`. |
| P5-02 Draf PO | Sheet Risiko Tinggi: supplier tujuan, item + stepper, estimasi total (display), alasan Notara, teks pesan WA (editable) · `Tolak` / `Approve & Kirim WA ke Supplier` → PIN · varian `Draf 1/3` + `Approve & Kirim Semua (3 PO)`. |
| P5-03 Menunggu Barang | `+ Barang Masuk Langsung` · kartu PO: kode PO (`font-mono`), supplier, tanggal kirim, item, badge pill `Terkirim`/`Simulasi`/`Gagal Kirim`, `Menunggu Barang`/`Menunggu Sisa`, `Catat Konfirmasi Harga`, `Terima Barang Datang` (Primary), `Batalkan PO` (Ghost); varian gagal: `Kirim Ulang` + `Buka via WhatsApp`. |
| P5-04 Terima Barang | Jumlah diterima per item (satuan kulakan → konversi), total nota, pratinjau Harga Modal Baru, pilihan parsial, `+ Item di Luar Pesanan` · `Konfirmasi Barang Masuk`. |
| P5-05 Barang Masuk Langsung | Supplier / `Beli di pasar/toko`, item, total nota, pratinjau · `Konfirmasi Barang Masuk`. |
| P5-06 Riwayat PO | Daftar PO: kode PO (`font-mono`), badge pill sumber (`Pesanan Agen`/`Langsung`), status akhir, tanggal terima, total aktual. |
| **P6-01 Laporan / Hari Ini** | Chips periode (`Hari Ini`, `Kemarin`, `Minggu Ini`, `Bulan Ini`) + `Tanya Notara soal Laporan` (Secondary + `Mic`) · grid 2×2: Omzet, Modal (HPP), Untung Bersih (+ `Margin 33,3%`), Kasbon Belum Kembali · grafik `recharts` (bar omzet `#202022`, garis untung `#F55814` 2px, grid `#E5E2DC`, label `#66645E` 12px tabular, tooltip kartu putih ber-border `1px solid #E5E2DC`) · sub-tab `Terlaris` / `Jarang Laku` (baris: nama, unit, kontribusi laba rata kanan) · kartu `Catatan Notara` (teks lugas tanpa em-dash dan tanpa ikon kilau). |
| P6-02 Laporan / Minggu Ini | Grafik per hari. |
| **P7-01 Riwayat Agen** | Strip 3 kartu mini (Total Aksi, Disetujui, Ditolak/Gagal) · search · chips risiko · chips status · dropdown periode · timeline kartu (`border 1px solid #E5E2DC`): `10 Des, 14:32` (`font-mono`) + ikon pemicu (`Mic`/`Keyboard`/`BellRing`/`Hand`) + badge pill risiko + badge pill status, ringkasan kalimat, `Disetujui dengan PIN 6 digit`, `Lihat Detail`. |
| P7-02 Detail Log | Sheet 5 blok berpemisah (bukan 5 kartu): Perintah, Alasan Notara, Detail Aksi (Sebelum→Sesudah), Bukti Persetujuan, Hasil + `Lihat Data Terkait`. |
| **P8-01 Pengaturan** | Kartu Profil (nama warung + `Simpan Profil`, `Ubah Kata Sandi`/`Buat Kata Sandi`) · Kartu Keamanan (`PIN aktif`, `PIN Default Demo: 123456`, `Ubah PIN`) · Kartu WhatsApp (2 radio card `Mode Simulasi Inbox (Aman untuk Uji Coba)` / `Mode Real WhatsApp (Gateway Aktif)`, input nomor uji bila Real, `Buka Simulasi Inbox WA`) · Kartu Suara Notara (pilihan mesin, `Mode Senyap`, `Tes Suara Notara`) · Kartu Mode Demo (`Reset Demo Data ke Kondisi Awal`, Destructive) · `Pasang Aplikasi di Layar Utama` · `Keluar dari Akun` (Destructive full width, paling bawah). |
| P8-02 Ubah PIN | Sheet: PIN Lama, PIN Baru, Konfirmasi (6 kotak masing-masing) + `Lupa PIN?`. |
| P8-03 Simulasi Inbox WA | Sheet: gelembung pesan (penerima, nomor, isi, waktu tabular, badge pill status & jenis), gelembung `bg #F2EFE9`, bukan hijau WhatsApp. |

**Langkah 5: `90 Desktop` (`1280×800`)**
- `D-P2 Beranda / 1280`: sidebar 248 · header konten `Beranda` · baris 1: **4 kartu metrik sejajar** (3 kolom grid masing-masing) · baris 2: Hero Voice Card (7 kolom) + Perlu perhatian (5 kolom) · baris 3: Transaksi terakhir lebar penuh sebagai tabel (header `#F2EFE9`: Waktu · Jenis · Ringkasan · Nominal rata kanan · Aksi). FAB kanan bawah.
- `D-P3 Produk / 1280`: tabs + toolbar satu baris (search 360px kiri, chips tengah, 2 tombol kanan) · daftar menjadi **tabel** berbaris 56px (header `#F2EFE9`): Produk & Varian · Kategori · Modal · Jual · Untung/pcs · Stok (badge pill) · Supplier · Aksi; semua kolom angka rata kanan & tabular. Form produk membuka sheet kanan 480px.

### 8.4 Checklist verifikasi visual (sebelum diterjemahkan ke kode)

Per frame:
- [ ] Lulus seluruh aturan copywriting §6 dan checklist §7.
- [ ] Semua warna/teks/spasi memakai variabel & style FigCraft (tidak ada nilai lepas).
- [ ] Seluruh card memakai permukaan `#FFFFFF` dan `border 1px solid #E5E2DC` seragam tanpa garis tepi berwarna.
- [ ] Dicek di lebar **360**, **390**, **430** (ubah lebar frame): tidak ada teks terpotong, angka metrik tidak pindah baris, tepi kiri = kanan.
- [ ] Zoom out 25%: hanya tombol Signal Orange, FAB, dan badge pill status yang "berwarna".
- [ ] Hitung target sentuh pada tombol terkecil (≥ 48).
- [ ] Copy dibaca keras-keras: terdengar seperti pemilik warung bicara, tanpa em-dash/en-dash dan tanpa jargon AI.
- [ ] Setiap komponen data punya state Loading, Kosong, dan Error yang digambar (minimal di Components).
- [ ] Setiap aksi tulis punya state Offline (nonaktif) yang konsisten.
- [ ] Semua HITL Risiko Tinggi berakhir di PIN Modal; Risiko Sedang menampilkan Sebelum→Sesudah; Risiko Rendah punya `OK / Simpan`.

Pemetaan ke kode (untuk tahap berikutnya):

| FigCraft | React + Tailwind + shadcn/ui |
| --- | --- |
| Variabel `color/*` | Token §2.4 (`bg-card`, `border-border`, `text-muted-foreground`, `bg-brand`, `bg-brand-soft`, `bg-primary`, `bg-secondary`, `bg-status-warning-bg`, `text-status-warning-fg`, ...) |
| Text style | Kelas `text-display` ... `text-caption` + `tabular-nums` + `font-mono` |
| `Button` | shadcn `Button` (varian: brand, primary/default, secondary, ghost, destructive; tinggi 48) |
| Bottom sheet / Drawer | shadcn `Sheet` (side `bottom` di mobile, `right` di desktop) |
| Dialog konfirmasi / PIN desktop | shadcn `Dialog` / `AlertDialog` |
| Tabs, Badge, Input, Select, Textarea, Skeleton, Sonner/Toast, RadioGroup, Switch, Sidebar | Komponen shadcn bernama sama |
| PIN 6 kotak | shadcn `InputOTP` (opsional) atau komponen kustom + keypad (`JetBrains Mono`) |
| Grafik | `recharts` (sudah terpasang) dengan warna `--chart-*` |
| Ikon | `lucide-react` (sudah terpasang) |

---

## Lampiran: Keputusan yang Disepakati

1. **Pemetaan tingkat risiko mengikuti PRD.** Brief menyebut kasbon sebagai Risiko Sedang; PRD menetapkan *catat kasbon & pelunasan* = **Risiko Rendah**, *koreksi/batal & opname* = **Sedang**. Dokumen ini mengikuti PRD.
2. **Label tombol HITL mengikuti PRD** (`OK / Simpan`, `Konfirmasi Perubahan`, `Approve & Eksekusi`, `Tolak`). Brief menyebut `Setuju / Ubah / Batal` untuk Risiko Sedang. Bila ingin label yang lebih "warung" (mis. `Setujui & Kirim`), PRD perlu disesuaikan agar konsisten.
3. **Banner Demo PRD (Komponen B) diringkas menjadi badge `DEMO` di Top App Bar** (hemat ±40px tinggi layar); tombol Reset Demo tetap ada di dialog saat badge diketuk dan di Pengaturan. Alternatif: tetap pakai pita tipis di bawah top bar sesuai PRD.
4. **PIN memakai Modal terpisah** (sesuai brief), menggantikan "kolom PIN di dalam kartu/sheet" yang disebut PRD. Alur dan endpoint tidak berubah.
5. **Lonceng notifikasi** dari PRD (Komponen A & F) dipertahankan di Top App Bar walau tidak disebut di brief.
6. **Cara memuat font:** Google Fonts `<link>` di `frontend/index.html` (atau `@import` di `frontend/src/index.css`) sesuai §3.1 untuk `Arimo` & `JetBrains Mono`, dapat di-cache oleh `vite-plugin-pwa` saat produksi.

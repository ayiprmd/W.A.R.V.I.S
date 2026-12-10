# DESIGN.md — Warung Jarvis (W.A.R.V.I.S)

> **Satu-satunya sumber kebenaran visual.** Dipakai dua tahap berurutan:
> (1) menggambar seluruh layar di **FigCraft MCP**, lalu (2) menerjemahkannya ke **React + Vite + Tailwind CSS v4 + shadcn/ui**.
> Jika ada konflik antara file ini dan PRD soal **alur/fitur**, PRD menang. Jika konflik soal **tampilan**, file ini menang.

**Versi:** 1.0 · **Acuan alur:** [`docs/PRD_WarungJarvis_v2.1.md`](docs/PRD_WarungJarvis_v2.1.md) · **Status:** Disetujui

---

## 0. Fakta Repositori yang Diverifikasi (Sebelum Menulis Dokumen Ini)

| Item | Kondisi nyata di repo | Dampak ke desain |
| --- | --- | --- |
| PRD | Ada di `docs/PRD_WarungJarvis_v2.1.md` (bukan `docs/prd.md`) | Semua alur, label tombol, dan copy mengikuti file ini. |
| `frontend/package.json` | `react 19`, `react-router-dom 7`, `axios`, `lucide-react`, `recharts 3`, `@react-oauth/google`; dev: `tailwindcss 4` + `@tailwindcss/vite`, `vite 8`, `vite-plugin-pwa`, `oxlint` | Ikon **hanya** `lucide-react`. Grafik **hanya** `recharts`. Tidak ada library animasi—semua motion pakai CSS/Tailwind. |
| `frontend/vite.config.js` | Plugin `react()`, `tailwindcss()`, `VitePWA` (manifest `theme_color: #0f172a`, `background_color: #ffffff`, `orientation: portrait`), proxy `/api` → `localhost:5001` | `theme_color` lama **tidak cocok** dengan palet ini → lihat §2.5 (rekomendasi, belum diubah). |
| `frontend/src/index.css` | Hanya `@import "tailwindcss";` — belum ada variabel, belum ada font | Tidak ada konflik penamaan. Blok token di §2.4 bisa langsung ditempel. |
| `frontend/components.json` | **Belum ada** (shadcn/ui belum diinisialisasi) | Token di §2.4 sudah memakai nama variabel standar shadcn/ui (format Tailwind v4: `:root` + `@theme inline`) sehingga langsung terbaca saat `shadcn init`. |
| Font | Belum ada font terpasang | Rekomendasi tunggal: **Plus Jakarta Sans** (§3). |
| Struktur folder | Saat ini `frontend/src/` hanya berisi `App.jsx`, `App.css`, `main.jsx`, `index.css`, `assets/` (template Vite) | Folder `components/ pages/ services/ hooks/ context/` dibuat nanti saat tahap kode—**bukan** di tahap ini. |

> [!NOTE]
> PRD juga menyebut TanStack Query dan `@ai-sdk/react`, tetapi keduanya belum ada di `package.json`. Dokumen ini **tidak bergantung** pada keduanya. Semua keputusan desain di sini bisa dibangun hanya dengan dependensi yang sudah terpasang + shadcn/ui.

---

## 1. Visual Thesis & Target Pengguna

### 1.1 Thesis

**"Buku catatan warung yang bisa diajak bicara."**
Warung Jarvis harus terasa seperti alat kerja milik pemilik warung sembako: cepat dibaca sambil melayani pembeli, angka besar dan sejajar, tombol besar di bawah jempol, warna dipakai hanya untuk memberi arti (aman / hati-hati / bahaya). Bukan dashboard SaaS, bukan landing page, bukan "aplikasi AI".

Tiga kata kunci yang dipakai untuk menilai setiap layar:
1. **Terbaca** — angka dan status terbaca dalam 1 detik, di bawah lampu terang atau sinar matahari teras warung.
2. **Terjangkau** — aksi utama selalu di sepertiga bawah layar, bisa ditekan dengan jempol satu tangan.
3. **Tenang** — tidak ada gerakan atau warna yang tidak membawa informasi.

### 1.2 Target pengguna

| Persona | Konteks | Kebutuhan desain |
| --- | --- | --- |
| **Pemilik warung (Owner)** | HP Android kelas menengah, layar 360–412px, satu tangan memegang HP, tangan lain melayani pembeli; ruangan terang/teras; sering terganggu. | Teks ≥ 14px untuk informasi penting, angka tabular, target sentuh besar, bahasa sehari-hari, umpan balik suara + visual. |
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
│ Bottom Nav (64) + FAB 56 │  ← Navigasi + Mic Jarvis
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
| `#111816` / `#FFFFFF` | 18.01 : 1 | AAA |
| `#111816` / `#F6F7F5` | 16.76 : 1 | AAA |
| `#5B6662` / `#FFFFFF` | 5.96 : 1 | AA |
| `#5B6662` / `#F6F7F5` | 5.55 : 1 | AA |
| `#FFFFFF` / `#0F6E65` (tombol primer) | 6.11 : 1 | AA |
| `#FFFFFF` / `#0B534C` (primer ditekan) | 8.91 : 1 | AAA |
| `#0B534C` / `#E6F4F1` (tab/menu aktif) | 7.88 : 1 | AAA |
| `#15803D` / `#ECFDF3` (Aman) | 4.76 : 1 | AA |
| `#B45309` / `#FFFBEB` (Peringatan) | 4.84 : 1 | AA |
| `#B91C1C` / `#FEF2F2` (Bahaya) | 5.91 : 1 | AA |
| `#4B5563` / `#F3F4F6` (Netral) | 6.87 : 1 | AA |
| `#FFFFFF` / `#DC2626` (tombol destruktif) | 4.83 : 1 | AA |

> [!IMPORTANT]
> Border `#E2E6E3` di atas putih hanya **1.26 : 1** — cukup sebagai garis pemisah, **tidak cukup** sebagai satu-satunya penanda sebuah input. Karena itu: setiap input **wajib** punya label teks di atasnya, dan saat fokus mendapat ring `2px #0F6E65` (6.11 : 1). Status tidak boleh hanya disampaikan lewat warna: selalu ada **teks atau ikon** pendamping.

---

## 2. Color Tokens & Pemetaan CSS Variables

### 2.1 Palet terkunci

Tidak boleh ada hex lain di UI selain daftar ini (pengecualian tunggal: logo resmi Google di tombol OAuth—aset merek pihak ketiga).

**Permukaan & teks (Netral — 85%)**

| Token | Hex | Peran |
| --- | --- | --- |
| `canvas` | `#F6F7F5` | Latar halaman (di belakang semua kartu). |
| `surface` | `#FFFFFF` | Kartu, bottom sheet, bottom nav, sidebar, top bar, input. |
| `border` | `#E2E6E3` | Semua garis `1px`: tepi kartu, pemisah baris, tepi input saat diam. |
| `text-primary` | `#111816` | Judul, angka, isi utama. |
| `text-muted` | `#5B6662` | Label sekunder, waktu, keterangan, placeholder. |

**Brand (10%)**

| Token | Hex | Peran |
| --- | --- | --- |
| `primary` | `#0F6E65` | Tombol primer, Mic FAB (Idle), tab/menu aktif (ikon + teks), link, ring fokus, bar grafik omzet. |
| `primary-hover` | `#0B534C` | Hover/pressed tombol primer, teks di atas tint, Mic FAB (Processing). |
| `primary-soft` | `#E6F4F1` | Latar item nav aktif, gelembung ucapan pengguna di drawer, chip terpilih. |

**Semantik (5%) — pola wajib: latar tint + border `1px` + teks gelap**

| Status | BG | Border | Teks | Dipakai untuk |
| --- | --- | --- | --- | --- |
| **Aman / Sukses / Risiko Rendah** | `#ECFDF3` | `#BBF7D0` | `#15803D` | Stok aman, "Berhasil Dieksekusi", "Lunas", badge Risiko Rendah, toast sukses. |
| **Peringatan / Menipis / Risiko Sedang** | `#FFFBEB` | `#FDE68A` | `#B45309` | Stok menipis, kasbon 4–7 hari, banner produk mirip, badge Risiko Sedang, "1 menunggu persetujuan". |
| **Bahaya / Habis / Risiko Tinggi** | `#FEF2F2` | `#FECACA` | `#B91C1C` | Stok habis, kasbon > 7 hari, "Gagal", PIN salah, badge Risiko Tinggi. |
| **Bahaya solid** | `#DC2626` | — | `#FFFFFF` di atasnya | **Hanya** ring Mic saat Listening, tombol destruktif ("Hapus Permanen", "Keluar dari Akun"), titik merah notifikasi. |
| **Netral / Offline / Dibatalkan** | `#F3F4F6` | `#E5E7EB` | `#4B5563` | Banner offline, "Dibatalkan", "Ditolak", "Kedaluwarsa", kasbon ≤ 3 hari, skeleton. |

### 2.2 Aturan proporsi `85 / 10 / 5`

Diukur sebagai **luas piksel per layar** (bukan jumlah elemen):

- **85% Netral:** canvas, surface, teks, border. Kartu metrik **putih**, bukan berwarna.
- **10% Brand:** maksimal **satu** tombol primer solid per layar/sheet + Mic FAB + indikator aktif. Jangan mengisi latar kartu besar dengan teal.
- **5% Semantik:** hanya pada badge, banner tipis, atau ikon status. Kartu dengan status tetap berlatar putih; warna semantik muncul di **badge + border kartu**, bukan sebagai latar penuh (kecuali banner satu baris).

Cek cepat di FigCraft: jika sebuah layar terlihat "berwarna" saat di-zoom out, berarti melanggar.

### 2.3 Pemakaian per komponen

| Komponen | Latar | Teks | Border |
| --- | --- | --- | --- |
| Tombol primer | `#0F6E65` → pressed `#0B534C` | `#FFFFFF` | — |
| Tombol sekunder (outline) | `#FFFFFF` → pressed `#F6F7F5` | `#111816` | `#E2E6E3` |
| Tombol ghost | transparan → pressed `#F6F7F5` | `#0F6E65` | — |
| Tombol destruktif | `#DC2626` → pressed `#B91C1C` | `#FFFFFF` | — |
| Input | `#FFFFFF` | `#111816`, placeholder `#5B6662` | `#E2E6E3`, fokus ring `#0F6E65` 2px, error border `#FECACA` + teks `#B91C1C` |
| Chip filter (diam / terpilih) | `#FFFFFF` / `#E6F4F1` | `#111816` / `#0B534C` | `#E2E6E3` / `#0F6E65` |
| Tab aktif | — | `#0F6E65` + garis bawah 2px `#0F6E65` | — |
| Nav item aktif (mobile) | — | ikon + label `#0F6E65` | — |
| Nav item aktif (sidebar) | `#E6F4F1` | `#0B534C` | — |
| Overlay di belakang sheet | `rgba(17, 24, 22, 0.40)` (turunan `#111816`), **tanpa blur** | — | — |

### 2.4 Blok siap pakai — `frontend/src/index.css` (Tailwind v4 + shadcn/ui)

> Ditempel **saat tahap kode** (bukan sekarang). Nama variabel mengikuti konvensi shadcn/ui untuk Tailwind v4 sehingga komponen hasil `npx shadcn add ...` langsung memakai palet ini.

```css
@import "tailwindcss";

/* ── 1. Nilai mentah (shadcn/ui membaca nama-nama ini) ───────────────── */
:root {
  --radius: 0.75rem; /* 12px — input & tombol */

  /* Netral */
  --background: #F6F7F5;           /* canvas */
  --foreground: #111816;           /* text-primary */
  --card: #FFFFFF;
  --card-foreground: #111816;
  --popover: #FFFFFF;
  --popover-foreground: #111816;
  --muted: #F3F4F6;                /* skeleton, latar tab-list */
  --muted-foreground: #5B6662;     /* text-muted */
  --border: #E2E6E3;
  --input: #E2E6E3;

  /* Brand */
  --primary: #0F6E65;
  --primary-foreground: #FFFFFF;
  --primary-hover: #0B534C;
  --primary-soft: #E6F4F1;
  --secondary: #E6F4F1;
  --secondary-foreground: #0B534C;
  --accent: #E6F4F1;
  --accent-foreground: #0B534C;
  --ring: #0F6E65;

  /* Destruktif (solid) */
  --destructive: #DC2626;
  --destructive-foreground: #FFFFFF;

  /* Semantik kustom (pola tint + border + teks) */
  --success-bg: #ECFDF3;  --success-border: #BBF7D0;  --success-fg: #15803D;
  --warning-bg: #FFFBEB;  --warning-border: #FDE68A;  --warning-fg: #B45309;
  --danger-bg:  #FEF2F2;  --danger-border:  #FECACA;  --danger-fg:  #B91C1C;
  --danger-solid: #DC2626;
  --inactive-bg: #F3F4F6; --inactive-border: #E5E7EB; --inactive-fg: #4B5563;

  /* Grafik (recharts) — hanya dari palet */
  --chart-1: #0F6E65;  /* Omzet (bar) */
  --chart-2: #111816;  /* Untung bersih (garis) */
  --chart-3: #5B6662;  /* Label sumbu */
  --chart-4: #E2E6E3;  /* Grid */
  --chart-5: #E6F4F1;  /* Area/hover */

  /* Sidebar shadcn/ui */
  --sidebar: #FFFFFF;
  --sidebar-foreground: #111816;
  --sidebar-primary: #0F6E65;
  --sidebar-primary-foreground: #FFFFFF;
  --sidebar-accent: #E6F4F1;
  --sidebar-accent-foreground: #0B534C;
  --sidebar-border: #E2E6E3;
  --sidebar-ring: #0F6E65;
}

/* ── 2. Jembatan ke utility Tailwind (bg-*, text-*, border-*, rounded-*) ─ */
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
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-hover: var(--primary-hover);
  --color-primary-soft: var(--primary-soft);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);

  --color-success-bg: var(--success-bg);
  --color-success-border: var(--success-border);
  --color-success-fg: var(--success-fg);
  --color-warning-bg: var(--warning-bg);
  --color-warning-border: var(--warning-border);
  --color-warning-fg: var(--warning-fg);
  --color-danger-bg: var(--danger-bg);
  --color-danger-border: var(--danger-border);
  --color-danger-fg: var(--danger-fg);
  --color-danger-solid: var(--danger-solid);
  --color-inactive-bg: var(--inactive-bg);
  --color-inactive-border: var(--inactive-border);
  --color-inactive-fg: var(--inactive-fg);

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

  /* Font (§3) */
  --font-sans: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system,
    "Segoe UI", Roboto, sans-serif;

  /* Skala tipografi (§3.2) */
  --text-display: 2rem;      --text-display--line-height: 2.5rem;  --text-display--font-weight: 700;
  --text-metric: 1.375rem;   --text-metric--line-height: 1.75rem;  --text-metric--font-weight: 700;
  --text-title: 1.375rem;    --text-title--line-height: 1.75rem;   --text-title--font-weight: 700;
  --text-section: 1.125rem;  --text-section--line-height: 1.5rem;  --text-section--font-weight: 600;
  --text-card: 1rem;         --text-card--line-height: 1.375rem;   --text-card--font-weight: 600;
  --text-body: 1rem;         --text-body--line-height: 1.5rem;
  --text-body-sm: 0.875rem;  --text-body-sm--line-height: 1.25rem;
  --text-label: 0.875rem;    --text-label--line-height: 1.25rem;   --text-label--font-weight: 600;
  --text-caption: 0.75rem;   --text-caption--line-height: 1rem;    --text-caption--font-weight: 500;

  /* Radius (§4.3) */
  --radius-xs: 6px;    /* badge status */
  --radius-sm: 8px;    /* stepper, tombol kecil, inset panel */
  --radius-md: 12px;   /* input, tombol, toast */
  --radius-lg: 12px;   /* dialog shadcn */
  --radius-xl: 16px;   /* kartu */
  --radius-2xl: 24px;  /* sudut atas bottom sheet */

  /* Elevasi (§4.4) — hanya untuk elemen melayang */
  --shadow-nav: 0 -1px 0 0 #E2E6E3, 0 -4px 16px 0 rgba(17, 24, 22, 0.06);
  --shadow-fab: 0 4px 12px 0 rgba(17, 24, 22, 0.18);
  --shadow-sheet: 0 -8px 24px 0 rgba(17, 24, 22, 0.10);

  /* Motion (§5.9) */
  --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1);
}

/* ── 3. Dasar ─────────────────────────────────────────────────────────── */
@layer base {
  * { @apply border-border outline-ring/50; }
  html { -webkit-tap-highlight-color: transparent; }
  body {
    @apply bg-background text-foreground font-sans text-body antialiased;
  }
}
```

**Contoh pemakaian:** `bg-card border border-border rounded-xl` (kartu) · `bg-warning-bg border border-warning-border text-warning-fg rounded-xs` (badge Menipis) · `text-metric tabular-nums` (angka metrik).

> [!TIP]
> Opsional tapi disarankan saat tahap kode: tambahkan `@theme { --color-*: initial; }` **sebelum** blok di atas untuk mematikan palet bawaan Tailwind (indigo, purple, dll.) sehingga warna terlarang tidak bisa dipakai sama sekali. Jika diaktifkan, definisikan juga `--color-white: #FFFFFF;` dan `--color-black: #111816;` karena beberapa komponen shadcn/ui memakai `bg-black/…` dan `text-white`.

### 2.5 Sinkronisasi di luar CSS (rekomendasi, **belum diubah**)

| File | Nilai sekarang | Rekomendasi |
| --- | --- | --- |
| `frontend/vite.config.js` → manifest `theme_color` | `#0f172a` | `#FFFFFF` (sama dengan Top App Bar, status bar menyatu) |
| `frontend/vite.config.js` → manifest `background_color` | `#ffffff` | `#F6F7F5` (splash screen = canvas) |
| `frontend/index.html` → `<html lang>` | `en` | `id` (pembaca layar & TTS membaca Bahasa Indonesia) |
| `frontend/index.html` → `<title>` | `frontend` | `Warung Jarvis` |

---

## 3. Typography & Numeric Rules

### 3.1 Font

**Satu keluarga: Plus Jakarta Sans** (variable, 400–700). Alasan: dibuat oleh desainer Indonesia (Tokotype) untuk konteks Jakarta, huruf terbuka dan lebar sehingga terbaca di layar kecil, angka `1`/`7` dan `0`/`O` mudah dibedakan, serta **mendukung fitur OpenType `tnum`** (angka tabular).

- Tidak ada font kedua. Tidak ada font monospace. Hierarki dibangun dari **ukuran + ketebalan + warna**, bukan ganti font.
- Bobot yang dipakai hanya: **400** (isi), **500** (caption), **600** (label/judul kartu), **700** (judul halaman & angka besar).
- Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- **Cara memuat (keputusan tahap kode):** self-host file `woff2` agar tetap tampil saat offline (PWA). Pilihan: (a) file `woff2` di `frontend/public/fonts/` + `@font-face` (tanpa dependensi baru), atau (b) paket `@fontsource-variable/plus-jakarta-sans` (dependensi baru — **butuh persetujuan**). Jangan memuat dari Google Fonts CDN.

### 3.2 Skala tipografi

| Token | Ukuran / line-height | Bobot | Dipakai untuk | Kelas Tailwind |
| --- | --- | --- | --- | --- |
| `display` | 32 / 40 | 700 | Satu angka utama di sheet (total nota, total PO), digit PIN | `text-display` |
| `metric` | 22 / 28 | 700 | Nilai di kartu metrik 2×2 (Beranda, Laporan) | `text-metric` |
| `title` | 22 / 28 | 700 | Judul halaman (`Produk`, `Transaksi`) | `text-title` |
| `section` | 18 / 24 | 600 | Judul bagian (`Perlu perhatian`, `Transaksi terakhir`), judul sheet | `text-section` |
| `card` | 16 / 22 | 600 | Nama produk, nama pelanggan, judul kartu HITL | `text-card` |
| `body` | 16 / 24 | 400 | Isi utama, **semua input** (16px mencegah zoom otomatis iOS) | `text-body` |
| `body-sm` | 14 / 20 | 400 | Keterangan baris, alasan agen, isi pesan WA | `text-body-sm` |
| `label` | 14 / 20 | 600 | Label input, label tombol sekunder, tab | `text-label` |
| `caption` | 12 / 16 | 500 | Waktu, label bottom nav, badge status (600) | `text-caption` |

Aturan:
- **Tidak ada teks di bawah 12px.** Label bottom nav = 12px/600.
- Tombol primer: 16px / 600. Tombol sekunder & chip: 14px / 600.
- Huruf kapital semua (`uppercase`) **dilarang** kecuali badge `DEMO`. Tidak ada letter-spacing lebar.
- Panjang baris isi maksimal ±60 karakter di desktop (`max-w-prose` untuk teks panjang seperti alasan agen).
- Angka metrik yang panjang (> 11 karakter, mis. `Rp 12.450.000`) turun ke 20px di layar `360px`; tidak boleh terpotong atau pindah baris.

### 3.3 Aturan numerik (wajib)

1. **Semua angka** — Rupiah, jumlah stok, persentase, harga satuan, waktu `HH:mm`, tanggal, PIN, "1/N", selisih stok — memakai `font-variant-numeric: tabular-nums` (kelas `tabular-nums`).
2. **Format Rupiah:** `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })` → tampil `Rp 126.000` (spasi tak terputus setelah `Rp`, titik pemisah ribuan, tanpa desimal). Satu formatter untuk seluruh app.
3. **Perataan:** di daftar/tabel, kolom angka **rata kanan**; nama/label rata kiri. Nominal di baris transaksi selalu di sisi kanan baris.
4. **Satuan selalu ditulis:** `Stok tinggal 3 dus`, `sisa 15 pcs`, `laku 12/hari`, `±1 hari lagi`, `Rp 42.000/dus = Rp 1.750/botol`.
5. **Tanda selisih eksplisit:** `+1`, `-3` (pakai karakter minus `−` U+2212 untuk tampilan), `Sesuai` jika nol. Warna: negatif `danger-fg`, positif `success-fg`, sesuai `inactive-fg`.
6. **Waktu & tanggal:** `HH:mm` (24 jam, WIB) untuk hari ini; `DD MMM, HH:mm` (mis. `10 Des, 14:32`) untuk riwayat.
7. **Persentase:** satu desimal maksimal, `Margin 33,3%` (koma desimal Indonesia).
8. Angka nol ditulis `Rp 0`, bukan `-` atau kosong.

---

## 4. Layout, Spacing Grid, Border Radius & Elevation

### 4.1 Skala spacing (kelipatan 4px)

| Token | px | Tailwind | Pemakaian utama |
| --- | --- | --- | --- |
| `space-1` | 4 | `1` | Jarak ikon–teks kecil, jarak badge bertumpuk |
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
| Badge status | 6px | `rounded-xs` |
| Stepper `−/+`, tombol kecil 40px, inset panel, kotak PIN | 8px | `rounded-sm` |
| Input, tombol 48px, toast, item nav sidebar | 12px | `rounded-md` |
| Kartu (metrik, produk, HITL, peringatan), kartu menu Lainnya | 16px | `rounded-xl` |
| Sudut atas bottom sheet / drawer | 24px | `rounded-t-2xl` |
| Chip filter & quick prompt chip, Mic FAB, avatar inisial | penuh | `rounded-full` |

Aturan: radius anak **lebih kecil** dari induk (kartu 16 → tombol di dalamnya 12 → badge 6). Satu jenis elemen = satu radius, tanpa pengecualian.

### 4.4 Disiplin elevasi

- **Default = flat.** Kartu, input, daftar, tab: `border 1px #E2E6E3`, **tanpa shadow**.
- **Shadow hanya untuk 3 elemen melayang:**
  1. **Bottom Nav** — `--shadow-nav` (garis atas + bayangan sangat tipis ke atas).
  2. **Mic FAB** — `--shadow-fab`, plus cincin putih 4px yang memisahkannya dari nav.
  3. **Bottom Sheet / Drawer / Dialog** — `--shadow-sheet` + overlay `rgba(17,24,22,0.40)` tanpa blur.
- Toast memakai border semantik `1px` + `--shadow-fab` versi sama (melayang di atas konten).
- Shadow selalu netral (turunan `#111816`), **tidak pernah berwarna**.
- Urutan lapisan (`z-index`): konten 0 · top bar/sidebar 10 · bottom nav 20 · FAB 30 · banner offline 40 · overlay+sheet 50 · dialog PIN 60 · toast 70.

### 4.5 Safe area

- Top App Bar: `padding-top: env(safe-area-inset-top)`.
- Bottom Nav: tinggi `64px + env(safe-area-inset-bottom)`; ikon/label tetap di 64px bagian atas.
- Sticky footer bottom sheet: `padding-bottom: 16px + env(safe-area-inset-bottom)`.
- Desktop FAB: `right: 24px; bottom: 24px`.

---

## 5. Component & State Specifications

> Konvensi status tombol untuk **semua** komponen interaktif:
> **Default → Pressed** (`scale(0.97)` + warna pressed, 120ms) **→ Focus-visible** (ring 2px `#0F6E65`, offset 2px) **→ Disabled** (opacity 0.45, tanpa pressed) **→ Loading** (label diganti spinner 16px + teks tetap, mis. "Menyimpan…", tombol nonaktif untuk mencegah tap ganda).

### 5.1 App Shell — Mobile (`< 768px`)

**A. Top App Bar** — tinggi `56px`, `bg #FFFFFF`, border bawah `1px #E2E6E3`, padding x 16px.

```
[ Warung Berkah Jaya  (DEMO) ]           [🔔³] [⚙]
  text-card 600, truncate      badge       48×48 48×48
```
- Kiri: **Nama Warung** (`text-card`, 1 baris, truncate). Bila Demo User: badge `DEMO` (warning: `bg #FFFBEB / border #FDE68A / text #B45309`, `rounded-xs`, 12px/600) di sebelah nama. Mengetuk badge membuka dialog **"Reset data demo?"** (lihat keputusan terbuka #3).
- Kanan: ikon **Lonceng** (`Bell`, 24px) dengan badge angka (`bg #DC2626`, teks putih 12px/600, min 18×18, `rounded-full`) jika ada peringatan aktif → membuka **Drawer Notifikasi Proaktif**. Lalu ikon **Pengaturan** (`Settings`, 24px) → `/pengaturan`.
- Judul halaman **tidak** di top bar; judul halaman ada di konten (`text-title`) agar top bar tetap konsisten.
- Status koneksi: saat online tidak ditampilkan apa-apa (tidak ada titik hijau dekoratif); saat offline muncul **Offline Banner** (§5.8) di bawah top bar.

**B. Bottom Navbar 5 slot** — tinggi `64px` + safe area, `bg #FFFFFF`, `--shadow-nav`, 5 slot lebar sama (390px → 78px/slot).

```
 ┌──────┬──────┬────────┬──────┬──────┐
 │  🏠  │  🧾• │ ( 🎙 ) │  📦  │  ▦ • │
 │Beranda│Transaksi│ Jarvis │Produk│Lainnya│
 └──────┴──────┴────────┴──────┴──────┘
```
| Slot | Label | Ikon `lucide-react` | Tujuan | Indikator |
| --- | --- | --- | --- | --- |
| 1 | Beranda | `House` | `/` | — |
| 2 | Transaksi | `ReceiptText` | `/transaksi` | titik 8px `#DC2626` jika ada kasbon > 7 hari |
| 3 | Jarvis | `Mic` (dalam FAB) | buka Jarvis Drawer (tidak pindah halaman) | badge `1` warning jika ada persetujuan tertunda |
| 4 | Produk | `Package` | `/produk` | — |
| 5 | Lainnya | `LayoutGrid` | buka **Bottom Sheet Lainnya** | titik 8px `#DC2626` jika ada peringatan restock |

- Item biasa: ikon 24px di atas label 12px/600; area tap penuh slot (≥ 48px). Diam: `#5B6662`. Aktif: ikon + label `#0F6E65` (tanpa latar, tanpa garis).
- Titik indikator: 8px `#DC2626` dengan cincin 2px `#FFFFFF`, di kanan-atas ikon.
- **Mic FAB di slot 3:** lingkaran `56×56`, menonjol ke atas sehingga **pusatnya sejajar dengan tepi atas nav** (20px di atas garis nav), cincin putih 4px, `--shadow-fab`. Label "Jarvis" 12px/600 `#5B6662` tetap di baris label yang sama dengan slot lain.

**C. Bottom Sheet "Lainnya"**
- Handle 32×4 `#E2E6E3` `rounded-full`, judul `Menu lainnya` (`text-section`), tombol tutup `X` 48×48.
- Grid **2×2** kartu menu, gap 12px, padding 16px. Tiap kartu: `bg #FFFFFF`, `border #E2E6E3`, `rounded-xl`, tinggi **104px**, padding 16px, isi rata kiri:
  - Ikon 24px `#0F6E65` di atas, label `text-card`, keterangan `text-caption #5B6662`.

| Kartu | Ikon | Label | Keterangan / indikator |
| --- | --- | --- | --- |
| 1 | `Truck` | Restock & PO | badge warning `5 menipis` (jumlah stok menipis) |
| 2 | `ChartColumn` | Laporan & Analitik | `Omzet, untung, terlaris` |
| 3 | `History` | Riwayat Aktivitas Agen | `Apa saja yang dikerjakan Jarvis` |
| 4 | `Store` | Pengaturan Toko | `Profil, PIN, WhatsApp` |

- Pressed: `bg #F6F7F5` + `scale(0.98)`. Menutup sheet otomatis setelah navigasi.

### 5.2 App Shell — Desktop/Tablet (`≥ 768px`)

- **Sidebar kiri 248px**, `bg #FFFFFF`, border kanan `1px #E2E6E3`, tinggi penuh, tidak scroll bersama konten.
  - Header sidebar (padding 16px): logo kecil 32×32 + `Warung Jarvis` (`text-card`) + baris kedua nama warung (`text-body-sm #5B6662`) + badge `DEMO` bila demo.
  - **7 item sejajar** (tinggi 44px, padding x 12px, gap ikon–teks 12px, `rounded-md`): Beranda · Transaksi · Produk · Restock & PO · Laporan & Analitik · Riwayat Aktivitas Agen · Pengaturan Toko. Aktif: `bg #E6F4F1`, teks + ikon `#0B534C`, 600. Hover: `bg #F6F7F5`. Badge angka di kanan item (Transaksi: kasbon jatuh tempo; Restock: stok menipis).
  - Tidak ada menu "Lainnya" di desktop.
- **Header konten** (tinggi 64px, di atas area konten, `bg #F6F7F5`, tanpa border): judul halaman `text-title` di kiri; lonceng + status offline di kanan. Tidak ada top bar terpisah.
- **Mic FAB mengambang** `56×56` di kanan bawah (`right/bottom 24px`), state sama dengan mobile.
- **Jarvis Drawer di desktop** menjadi **sheet kanan** lebar 420px, tinggi penuh, overlay tetap (konten di belakang tetap terlihat redup). Bottom sheet lain (form produk, PO, dll.) menjadi **sheet kanan 480px**; dialog PIN menjadi dialog tengah 400px.

### 5.3 Tombol Mic Jarvis — 4 state eksplisit

Ukuran visual & tap: **56×56**, `rounded-full`, ikon 24px. `aria-label` berubah per state. Satu komponen dipakai di 3 tempat: slot tengah nav (mobile), FAB kanan bawah (desktop), dan footer Jarvis Drawer.

| State | Visual | Ikon | Teks status di drawer | Tap berarti | `aria-label` |
| --- | --- | --- | --- | --- | --- |
| **Idle** | `bg #0F6E65`, cincin putih 4px, `--shadow-fab` | `Mic` putih | `Siap. Tekan mic lalu bicara.` | Mulai merekam | `Bicara ke Jarvis` |
| **Listening** | `bg #FFFFFF`, **ring solid 3px `#DC2626`**, di luar ring: halo 6px `#FEF2F2` | 4 batang gelombang `#DC2626` (lebar 3px, gap 3px) yang tingginya mengikuti level suara mikrofon asli (8–20px) | `Mendengarkan…` + timer `0:04` (tabular) | Berhenti & kirim | `Berhenti merekam` |
| **Processing** | `bg #0B534C` | Lingkaran progres 20px (garis 2px putih, busur 25%, berputar 900ms linear) | `Memproses…` | Tidak ada (tombol `aria-busy`, nonaktif) | `Jarvis sedang memproses` |
| **Speaking** | `bg #0F6E65` | 3 batang equalizer putih, naik-turun pelan (1.2s ease-in-out, fase berbeda) | `Jarvis bicara` + tombol **Jeda** / **Stop** di header drawer | Hentikan suara Jarvis | `Hentikan suara Jarvis` |

Aturan perilaku:
- Pergantian state memakai transisi warna 150ms; **tidak ada** kedip, blink, atau scale berulang di Processing.
- Halo Listening boleh "bernapas" pelan (opacity 0.6 ↔ 1, 1.6s) — satu-satunya animasi berulang di FAB.
- `prefers-reduced-motion: reduce` → semua animasi berulang dimatikan; state tetap terbaca dari warna, ikon statis (gelombang diam, `Loader` statis, `Volume2`), dan teks status.
- Badge persetujuan tertunda: lingkaran 20px `bg #B45309` teks putih 12px/600 di kanan-atas FAB (`1`), `aria-label="1 menunggu persetujuan"`.
- Bila mikrofon ditolak/gagal 2×: kembali ke Idle, drawer menyorot input teks (lihat §5.4).

### 5.4 Jarvis Voice Drawer (Bottom Sheet global)

**Snap point (mobile):** `50%` tinggi layar saat mulai mendengarkan → otomatis naik ke `90%` saat kartu persetujuan muncul. Bisa ditarik turun untuk menutup. Overlay `rgba(17,24,22,0.40)`; menutup drawer **tidak** membatalkan kartu (kartu tersimpan sebagai tertunda).

```
┌────────────────────────────────────┐ rounded-t-2xl, bg #FFFFFF
│            ─────  (handle)          │
│ ● Mendengarkan…  0:04     [🔇] [✕] │ Header 56px: status + E4 mute/stop + tutup
├────────────────────────────────────┤
│                 ┌────────────────┐ │ E1 Transkrip
│                 │ Nabati keju     │ │  gelembung pengguna: kanan,
│                 │ satu, teh pucuk │ │  bg #E6F4F1, teks #111816, rounded-xl
│                 └────────────────┘ │
│ Jarvis                              │  balasan Jarvis: kiri, tanpa gelembung,
│ Oke, 2 barang. Totalnya Rp 6.500.   │  label "Jarvis" caption #5B6662
│                                     │
│ ┌ Kartu Persetujuan (E2) ─────────┐ │ Slot kartu HITL (§5.5)
│ └─────────────────────────────────┘ │
│ [Catat Penjualan] [Catat Kasbon] → │ Quick prompt chips (hanya saat kosong)
├────────────────────────────────────┤
│ [ Ketik perintah…            ] (🎙)│ E3 Footer sticky: input 48px + Mic 56
└────────────────────────────────────┘
```

- **Header (56px):** titik status 8px (Idle `#5B6662`, Listening `#DC2626`, Processing `#0F6E65`, Speaking `#0F6E65`) + teks status (`text-label`). Kanan: tombol **Mute/Stop** (`VolumeX`/`Square`, 48×48) dan **Tutup** (`X`, 48×48).
- **E1 Transkrip:** gelembung pengguna maks 80% lebar, `body` 16px. Balasan Jarvis `body` 16px `#111816`. Gelembung terbaru auto-scroll ke bawah. Saat Listening, teks sementara tampil abu (`#5B6662`, italic tidak dipakai) dengan placeholder `Mendengarkan…`.
- **Quick Prompt Chips:** tinggi 40px (area tap 48px), `rounded-full`, `bg #FFFFFF`, `border #E2E6E3`, `text-label`. Isi persis dari PRD: `Catat Penjualan`, `Catat Kasbon`, `Hari ini untung berapa?`, `Stok minuman hampir habis, urus`. Scroll horizontal, tanpa scrollbar terlihat.
- **E3 Input teks cadangan:** input 48px `rounded-md`, placeholder `Ketik perintah…`. Saat ada teks, Mic di sebelahnya berganti menjadi tombol **Kirim** (`SendHorizontal`, `bg #0F6E65`, 56×56) — pola yang sudah akrab dari WhatsApp.
  - Saat STT gagal 2×: input mendapat fokus otomatis, border `#FDE68A` + teks bantu di atasnya `Suara kurang jelas. Silakan ketik perintah di sini.` (`warning-fg`, `body-sm`).
- **Offline:** input & mic nonaktif, teks bantu netral `Sedang offline. Jarvis bisa dipakai lagi setelah tersambung.`

### 5.5 Kartu Persetujuan HITL (3 tingkat risiko)

**Anatomi umum (semua tingkat):** `bg #FFFFFF`, border `1px` warna-border semantik sesuai risiko, `rounded-xl`, padding 16px, gap vertikal 12px.

```
┌───────────────────────────────────────┐
│ [Risiko Rendah]            Menunggu    │ ← baris 1: badge risiko (kiri) + status (kanan)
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

> Kartu HITL berada langsung di permukaan drawer (bukan kartu di dalam kartu). Blok tambahan di dalam kartu (alasan agen, draf pesan) memakai **inset panel**: `bg #F6F7F5`, `rounded-sm`, padding 12px, **tanpa border dan tanpa shadow**.

| | **Risiko Rendah** | **Risiko Sedang** | **Risiko Tinggi** |
| --- | --- | --- | --- |
| Contoh aksi (PRD) | Catat penjualan, catat kasbon, tambah/ubah produk, catat pelunasan, tambah supplier | Koreksi/batal transaksi, penyesuaian stok opname | Kirim WA PO ke supplier, tagih kasbon via WA, hapus produk/supplier, ubah pengaturan sensitif |
| Border kartu | `#BBF7D0` | `#FDE68A` | `#FECACA` |
| Badge | `Risiko Rendah` (success) | `Risiko Sedang` (warning) | `Risiko Tinggi` (danger) |
| Isi | Ringkasan item + jumlah + total | Tabel **Sebelum → Sesudah** per item + baris **Dampak** (stok, omzet/kas, sisa utang) | Draf pesan WA (textarea bisa diedit, inset panel) + **Alasan Jarvis** (inset panel, `body-sm`) + tujuan (nama supplier/pelanggan + nomor) |
| Aksi primer | **`OK / Simpan`** (primer, full width 48px) | **`Konfirmasi Perubahan`** (primer, full width 48px) | **`Approve & Eksekusi`** (primer, full width 48px) → membuka **Modal PIN** (§5.6). Untuk hapus: **`Hapus Permanen`** (destruktif `#DC2626`) → Modal PIN. |
| Aksi lain | `Edit` (outline) + `Batal` (ghost), sejajar 50/50 | `Batal` (outline) | `Tolak` (outline) |
| Persetujuan lisan | Ya — teks bantu `atau ucapkan "OK"` (`caption #5B6662`) | Tidak | Tidak |
| Tombol primer aktif jika | selalu | pratinjau dampak sudah tampil | draf terisi (tidak kosong) |

**Tabel Sebelum → Sesudah (Risiko Sedang):** 3 kolom `Barang | Sebelum | Sesudah`, angka rata kanan, nilai berubah ditebalkan (600); baris Dampak memakai teks bertanda: `Stok Aqua 1L +1`, `Omzet −Rp 4.000`.

**Siklus status kartu (pojok kanan atas, badge kecil):**

| Status | Badge | Perubahan kartu |
| --- | --- | --- |
| `Menunggu` | inactive | Tombol aktif. |
| `Berhasil Dieksekusi` | success + ikon `Check` | Tombol diganti satu baris `Tersimpan 14:32`; kartu tetap terlihat (riwayat percakapan). |
| `Ditolak` | inactive | Tombol hilang; Jarvis membalas `Oke, dibatalkan. Mau diubah dulu?` |
| `Gagal` | danger + ikon `CircleAlert` | Alasan singkat `body-sm danger-fg` + tombol `Coba Lagi` (primer) & `Tutup` (outline). |
| `Kedaluwarsa` | inactive | Teks `Sudah lewat 15 menit.` + tombol `Susun Ulang` (outline). |

**Antrean persetujuan (lebih dari 1 kartu):** penanda `1/3` (tabular) di kanan atas + panah `ChevronLeft/Right` 48×48; geser manual (tidak pernah otomatis). Di bawah antrean: tombol `Approve Semua (3)` (primer) — meminta PIN **satu kali** untuk semua kartu Risiko Tinggi.

### 5.6 Modal PIN 6 Digit

- **Mobile:** bottom sheet setinggi konten (±520px), di atas drawer/sheet lain (z 60). **Desktop:** dialog 400px di tengah.
- Isi dari atas ke bawah:
  1. Judul `Masukkan PIN` (`text-section`) + tombol tutup.
  2. Konteks satu baris (`body-sm #5B6662`): `Untuk kirim pesanan WA ke Agen Tirta Jaya` / `Untuk hapus Kopi Sachet X`.
  3. **6 kotak digit**: masing-masing `44×52`, gap 8px (total 304px, muat di 328px), `rounded-sm`, border `#E2E6E3`, kotak aktif border 2px `#0F6E65`. Digit terisi ditampilkan sebagai titik 12px `#111816` (tersamar).
  4. Baris pesan (tinggi tetap 20px agar layout tidak melompat): kosong / error.
  5. **Keypad angka 3×4**: tombol `1–9`, `0`, `⌫` (`Delete`), sel kiri bawah kosong. Tiap tombol **minimal 96×56**, `bg #FFFFFF`, border `#E2E6E3`, `rounded-md`, angka `text-display` 24px/600 tabular. Pressed `bg #F6F7F5` + `scale(0.97)`.
  6. Tautan `Lupa PIN?` (ghost, 48px) — tidak tampil untuk Demo User; Demo User melihat `PIN demo: 123456` (`caption #5B6662`).
- **Perilaku:** kirim otomatis saat digit ke-6 diisi (tidak perlu tombol OK). Keyboard fisik/desktop didukung (input tersembunyi `inputMode="numeric"`, `autocomplete="one-time-code"`, `maxLength={6}`).
- **PIN salah:** kotak berganti `bg #FEF2F2 / border #FECACA`, pesan `PIN salah (sisa percobaan: 3)` (`danger-fg`), digit dikosongkan. Tidak ada animasi goyang.
- **Terkunci (5× salah):** keypad nonaktif, pesan `PIN dikunci 5 menit. Coba lagi pukul 14:37.` + tautan `Lupa PIN?`.
- **Memproses:** keypad nonaktif, baris pesan `Memeriksa PIN…` dengan spinner 16px.

### 5.7 Komponen dasar (dipakai lintas halaman)

| Komponen | Spesifikasi |
| --- | --- |
| **Tombol** | Tinggi 48px (primer/sekunder/destruktif), 40px untuk tombol di dalam baris daftar (area tap tetap 48px lewat padding). Padding x 16px. Ikon 20px, gap 8px. Full width di sheet & kartu HITL. |
| **Input / Select / Textarea** | Tinggi 48px, padding x 12px, `text-body` 16px, label `text-label` di atas (gap 6→ dibulatkan 8px), teks bantu/error `body-sm` di bawah. Input uang: awalan `Rp` di dalam input, `inputMode="numeric"`, tampil berpemisah ribuan. |
| **Stepper `−/+`** | Tombol 40×40 (`rounded-sm`, border) + angka tabular di tengah lebar 48px. Total 128px. |
| **Chip filter** | Tinggi 36px (area tap 48px), `rounded-full`, padding x 12px, `text-label`. Satu baris scroll horizontal. Terpilih: `bg #E6F4F1`, border `#0F6E65`, teks `#0B534C`, ikon `Check` 16px di depan. |
| **Tabs** | Tinggi 48px, latar `#FFFFFF` dengan garis bawah `1px #E2E6E3`; tab aktif teks `#0F6E65` 600 + garis 2px `#0F6E65`; tab diam `#5B6662`. Lebar tab sama (`flex-1`) untuk 2–3 tab. Menempel (sticky) di bawah top bar saat scroll. |
| **Badge status** | Tinggi 22px, padding x 8px, `rounded-xs`, `caption` 12px/600, pola tint+border+teks. Ikon 12px opsional di depan. |
| **Kartu** | `bg #FFFFFF`, `border #E2E6E3`, `rounded-xl`, padding 16px. Kartu yang bisa diketuk: pressed `bg #F6F7F5` (tanpa angkat/shadow). |
| **Baris daftar** | Tinggi min 64px, padding 12px 16px, pemisah `1px #E2E6E3` antar baris di dalam satu kartu daftar (bukan kartu per baris jika > 5 item sejenis). |
| **Toast** | Muncul di atas (di bawah top bar), lebar konten (358px), `rounded-md`, `bg #FFFFFF` + border semantik 1px + ikon semantik 20px + teks `body-sm #111816`. Satu toast sekaligus, 4 detik, bisa digeser. Contoh: `Produk berhasil disimpan`, `2 terkirim, 1 gagal`. |
| **Bottom sheet umum** | Handle, judul `text-section` + `X`, konten scroll, **sticky footer** berisi tombol (primer di kanan/atas, batal di kiri/bawah). Padding 16px. Transisi §5.9. |
| **Dialog konfirmasi** | Untuk aksi tanpa PIN (mis. `Reset data demo?`, `Batalkan PO?`): judul, 1–2 kalimat dampak, 2 tombol sejajar. |
| **Banner inline** | Tinggi min 48px, `rounded-md`, pola semantik, ikon 20px + teks + aksi teks. Contoh banner produk mirip: `Sudah ada "Nabati Keju 250g". Mau digabung?` + `Gabung ke Produk Eksisting` / `Tetap Buat Baru`. |

### 5.8 State sistem

**Skeleton loading** (bukan spinner polos)
- Bentuk persis kartu aslinya: kartu metrik = kotak label 60×12 + kotak angka 100×24; baris transaksi = lingkaran 40px + 2 garis (160×14, 96×12) + kotak nominal 64×16 di kanan.
- Warna blok `#F3F4F6` di atas kartu putih; kartu dan border tetap tampil.
- Animasi: opacity 1 ↔ 0.6, 1.2s ease-in-out (tanpa shimmer bergerak). Mati saat `prefers-reduced-motion`.
- Jumlah skeleton = jumlah item yang biasa tampil (4 metrik, 5 transaksi, 6 produk).

**Empty state**
- Di dalam area yang kosong (bukan layar penuh), rata tengah, padding vertikal 32px: ikon `lucide` 32px `#5B6662` di lingkaran 56px `#F3F4F6` · kalimat `body` `#111816` · **satu** tombol (sekunder atau primer jika itu aksi utama halaman).
- Copy dari PRD, contoh:
  - Beranda (transaksi): `Belum ada transaksi hari ini. Tekan tombol mikrofon untuk mulai mencatat.` → tombol `Bicara ke Jarvis`.
  - Produk: `Belum ada produk. Tambahkan produk pertama secara manual atau cukup ucapkan ke Jarvis.` → `+ Tambah Manual`.
  - Transaksi (filter): `Belum ada transaksi pada filter ini.` → `Hapus Filter`.
  - Peringatan proaktif kosong: kartu success tipis satu baris `Semua stok & kasbon aman`.

**Offline state**
- Banner penuh lebar di bawah top bar (mobile) / di atas header konten (desktop), tinggi 40px, `bg #F3F4F6`, border bawah `#E5E7EB`, ikon `WifiOff` 16px + teks `body-sm #4B5563`: `Sedang offline. Data terakhir tetap bisa dilihat.`
- **Tidak memblokir** pembacaan: konten cache tetap tampil normal. Semua aksi tulis (simpan, approve, kirim, mic) **nonaktif** dengan opacity 0.45; mengetuknya memunculkan toast `Anda sedang offline. Aksi baru bisa dijalankan setelah tersambung.`
- Saat kembali online: banner hilang, toast success singkat `Tersambung lagi`.

**Error memuat data**
- Di dalam kartu yang gagal: ikon `CircleAlert` `danger-fg`, `Gagal memuat data.` + tombol `Coba Lagi` (outline). Kartu lain tetap tampil.

### 5.9 Micro-interaction & motion

| Interaksi | Spesifikasi |
| --- | --- |
| Tekan tombol/kartu/chip | `scale(0.97)` (kartu `0.98`) + warna pressed, 120ms ease-out; lepas 160ms. |
| Buka bottom sheet | `translateY(100%) → 0`, 280ms `--ease-sheet`; overlay fade 200ms. |
| Tutup bottom sheet | 200ms ease-in. Bisa ditarik turun (drag) > 30% tinggi untuk menutup. |
| Ganti tab / chip | Garis bawah tab bergeser 200ms; konten ganti tanpa animasi slide. |
| Toast | Masuk dari atas `translateY(-8px)` + fade 200ms. |
| Angka berubah setelah aksi (mis. omzet naik) | Latar baris/kartu kilas `#E6F4F1` → putih 600ms, satu kali. Tidak ada animasi menghitung angka. |
| Mic FAB | Lihat §5.3. |
| **Dilarang** | 3D tilt, parallax, carousel otomatis, confetti, bounce, shake, elemen mengambang naik-turun, hover-lift kartu, animasi saat scroll. |

---

## 6. Strict Bans / Anti-AI-Slop Checklist

Centang **semua** sebelum satu layar dinyatakan selesai di FigCraft maupun di kode.

**Warna & permukaan**
- [ ] Tidak ada hex di luar palet §2.1 (kecuali logo Google).
- [ ] Tidak ada gradient apa pun—terutama ungu/indigo/biru neon/pink.
- [ ] Tidak ada glow, neon, atau drop shadow berwarna.
- [ ] Tidak ada glassmorphism / `backdrop-blur` (overlay sheet pun tanpa blur).
- [ ] Tidak ada blob/lingkaran blur dekoratif di latar.
- [ ] Shadow hanya pada Bottom Nav, Mic FAB, sheet/dialog, toast.
- [ ] Proporsi warna terasa 85/10/5; maksimal satu tombol primer solid per layar/sheet.

**Struktur**
- [ ] Tidak ada kartu di dalam kartu (pakai inset panel `#F6F7F5` tanpa border, atau baris berpemisah).
- [ ] Tepi kiri = tepi kanan (16px mobile; 24/32px desktop) di setiap elemen termasuk banner & chip pertama.
- [ ] Tidak ada area kosong tak disengaja; halaman pendek ditutup empty state/kartu yang bermakna.
- [ ] Semua target sentuh ≥ 48×48 (FAB 56×56), jarak antar target ≥ 8px.
- [ ] Aksi utama ada di sepertiga bawah layar atau sticky footer sheet.

**Tipografi & angka**
- [ ] Hanya Plus Jakarta Sans, bobot 400/500/600/700.
- [ ] Tidak ada teks < 12px; input 16px.
- [ ] Semua angka `tabular-nums`, Rupiah `Rp 126.000`, kolom angka rata kanan, satuan selalu tertulis.

**Ikon & ilustrasi**
- [ ] Hanya ikon `lucide-react`, satu ukuran per konteks (16/20/24), stroke default.
- [ ] Tidak ada ikon dekoratif tanpa fungsi (setiap ikon = tombol, status, atau penanda jenis).
- [ ] Tidak ada ilustrasi 3D, emoji sebagai ikon UI, maskot robot, atau gambar "AI" (otak, sirkuit, kilau ✨).
- [ ] Tidak ada foto stok.

**Copy**
- [ ] Bahasa Indonesia sehari-hari, kalimat pendek, kata kerja di depan tombol (`Catat laku`, `Kirim pesanan WA`, `Simpan Pembayaran`).
- [ ] Tidak ada jargon marketing/AI: ✗ `Tingkatkan produktivitas dengan kekuatan AI`, ✗ `Asisten cerdas Anda`, ✗ `Revolusi warung digital`, ✗ `Selamat datang kembali! 🚀`, ✗ `Ups! Terjadi kesalahan`, ✗ `Ayo mulai perjalananmu`.
- [ ] Tidak ada tanda seru berlebihan, emoji di UI, atau kata "magic/ajaib/canggih/seamless".
- [ ] Pesan error menyebut **apa yang terjadi + apa yang bisa dilakukan** (`PIN salah (sisa percobaan: 3)`, `Stok Aqua tinggal 2, dicatat 3.`).
- [ ] Label tombol HITL konsisten dengan PRD (`OK / Simpan`, `Konfirmasi Perubahan`, `Approve & Eksekusi`, `Tolak`).

**Motion**
- [ ] Hanya interaksi di §5.9. Tidak ada carousel otomatis, tilt, parallax, confetti, shake.
- [ ] `prefers-reduced-motion` dihormati.

**Dibuang dari taste-skill (tidak berlaku untuk app ini):** `starter.html`, `gate.mjs`, aturan "satu section per layar 1440×900", kewajiban 12–20 foto, scene WebGL/shader, "award-site moments", hero entrance, dan hover-lift kartu.

---

## 7. Panduan Eksekusi Bertahap untuk FigCraft MCP

> Tahap ini **belum dijalankan**. Mulai hanya setelah DESIGN.md disetujui.

### 7.1 Struktur file & penamaan

**Halaman (page) di file FigCraft:**
```
00 Foundation
01 Components
02 Shell & Jarvis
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

**Nama frame:** `P{halaman}-{urut} {Nama Layar} / {State}` — contoh `P2-01 Beranda / Default`, `P2-02 Beranda / Loading`, `P4-05 Tagih WA / PIN Salah`. Desktop: `D-P2 Beranda / 1280`.

**Nama komponen & varian:** `Kategori/Nama` dengan properti varian — `Button` {variant: primary | outline | ghost | destructive, size: md | sm, state: default | pressed | disabled | loading}, `MicFab` {state: idle | listening | processing | speaking, pending: true | false}, `HitlCard` {risk: low | medium | high, status: menunggu | berhasil | ditolak | gagal | kedaluwarsa}, `Badge` {tone: success | warning | danger | inactive | demo}, `NavItem` {active: true | false, indicator: none | dot}.

**Variabel FigCraft:** buat koleksi `color` (semua token §2.1 dengan nama sama seperti CSS: `background`, `card`, `primary`, `success-bg`, …), `space` (4–48), `radius` (xs 6 … 2xl 24), dan text style sesuai §3.2 (`display`, `metric`, `title`, …). Semua layar wajib memakai variabel/style ini—tidak ada nilai lepas.

### 7.2 Aturan auto-layout

- Frame layar mobile: `390×844`, auto-layout **vertikal**, padding kiri/kanan **16**, isi `fill container`.
- Urutan lapisan frame mobile: `TopAppBar` (fixed, 56) → `OfflineBanner`/badge (opsional) → `Content` (scroll, gap **24** antar bagian, padding bawah 112) → `BottomNav` (fixed bottom, 64 + 34 safe area di frame iPhone).
- Di dalam bagian: gap **12** antar kartu, gap **8** antar elemen kecil.
- Kartu: auto-layout vertikal, padding 16, gap 12, `fill` lebar.
- Baris angka: auto-layout horizontal `space-between`; teks angka rata kanan.
- Bottom sheet: frame terpisah di atas layar dasar yang diredupkan (overlay 40% `#111816`), sticky footer sebagai auto-layout terpisah.
- Grid 2×2 metrik: auto-layout wrap, 2 kolom, gap 12.
- Desktop: frame `1280×800`, auto-layout horizontal: `Sidebar` (248, fixed) + `Main` (fill, padding 32, max konten 1040).

### 7.3 Urutan pembuatan (satu per satu, verifikasi tiap langkah)

**Langkah 1 — `00 Foundation`**
1. `F-01 Colors` — swatch semua token + label hex + peran; contoh pola semantik (badge + banner) per status.
2. `F-02 Typography` — semua text style dengan contoh copy nyata (`Rp 1.250.000`, `Nabati Keju 500g`, `Stok tinggal 3 dus`).
3. `F-03 Spacing & Radius & Elevation` — skala 4px, contoh radius, 3 shadow yang diizinkan.
4. `F-04 Icons` — daftar ikon `lucide` yang dipakai + ukurannya.

**Langkah 2 — `01 Components`**
Button · Input (diam/fokus/error/disabled, input Rupiah) · Stepper · Chip · Tabs · Badge · Kartu dasar · Baris daftar · Toast (4 tone) · Banner inline · Dialog konfirmasi · Bottom sheet dasar · Skeleton (metrik, baris transaksi, kartu produk) · Empty state · Offline banner · `MicFab` 4 state (+pending) · `HitlCard` 3 risiko × 5 status · Antrean `1/N` · `PinModal` (kosong, terisi 3, salah, terkunci, memproses).

**Langkah 3 — `02 Shell & Jarvis`**
1. `S-01 Shell Mobile / Default` (top bar + nav, Beranda aktif) dan `/ Demo` (badge DEMO) dan `/ Offline`.
2. `S-02 Lainnya Sheet` (dengan indikator merah & badge `5 menipis`).
3. `S-03 Notifikasi Drawer` (kartu stok menipis + kasbon, tombol `Urus Restock`, `Tagih WA`, `Nanti`).
4. `S-04 Jarvis Drawer / Idle` (chips) · `/ Listening` · `/ Processing` · `/ Speaking` · `/ STT Gagal` (input disorot).
5. `S-05 Jarvis Drawer / HITL Rendah` · `/ HITL Sedang` · `/ HITL Tinggi` · `/ HITL Tinggi + PIN` · `/ Antrean 1/3` · `/ Gagal`.
6. `S-06 Toast` contoh di atas layar.

**Langkah 4 — Halaman 1 sampai 8 (`390×844`)**

| Frame | Isi utama (urut atas → bawah) |
| --- | --- |
| **P1-01 Login / Masuk** | Header branding ringkas (logo 40, `Warung Jarvis`, `Kelola stok, penjualan, kasbon, dan restock warung cukup dengan suara`) · **Kartu Demo** (border `#0F6E65`, latar `#E6F4F1`, judul `Coba langsung dengan data warung contoh tanpa perlu daftar`, tombol primer `Masuk Mode Demo`, caption `PIN demo: 123456`) — terlihat tanpa scroll · Tabs `Masuk` / `Daftar Toko` · tombol Google `Masuk dengan Google` (komponen resmi `@react-oauth/google`, tema outline, lebar penuh, 48px) · pemisah `atau` · Email, Kata Sandi (toggle lihat), `Lupa kata sandi?` · tombol `Masuk ke Toko`. Tanpa top bar/nav. |
| P1-02 Daftar Toko | Sama, tab `Daftar Toko`: Nama Pemilik, Nama Warung, Email, Kata Sandi, Konfirmasi, PIN 6 digit + keterangan PIN · `Daftar & Buka Toko`. |
| P1-03 Lengkapi Toko (Onboarding Google) | Sheet wajib (tanpa tombol tutup): Nama & Email Google (read-only), Nama Warung, PIN 6 digit · `Simpan & Buka Toko`. |
| P1-04 Menyiapkan Demo | Overlay penuh `#F6F7F5`, spinner 24 + `Menyiapkan data contoh warung…`. |
| P1-05 Lupa Kata Sandi | Sheet: Email · `Kirim Tautan Reset`. |
| P1-06 Error Inline | Login dengan pesan `Email atau kata sandi salah.` |
| **P2-01 Beranda / Default** | Judul sapaan `Selamat pagi, mau catat apa?` sebagai bagian dari Hero card · **Grid 2×2 metrik**: Omzet Hari Ini (+ `12 transaksi · Kas masuk Rp …`), Untung Bersih, Kasbon Aktif (+ `3 pelanggan`), Peringatan Stok (badge danger jika > 0) — tiap kartu ikon `ChevronRight` 16 kecil sebagai tanda bisa diketuk · **Hero Voice Card** (tombol sekunder besar 56px `Tekan & Bicara ke Jarvis` + chips) · **Perlu perhatian** (maks 3 kartu: C1 stok menipis `Nabati Keju 500g sisa 15, laku 12/hari — habis ±1 hari lagi` + `Urus Restock`; C2 kasbon `Bu Siti — Rp 15.000, lewat 7 hari` + `Tagih WA`) · **Transaksi terakhir** + `Lihat Semua →` (5 baris: ikon jenis, ringkasan, `HH:mm`, nominal, tombol `Koreksi`). |
| P2-02 Beranda / Loading | Skeleton semua bagian. |
| P2-03 Beranda / Toko Baru | Metrik `Rp 0` + `Belum ada transaksi hari ini`, kartu `Semua stok & kasbon aman`, empty state transaksi. |
| P2-04 Beranda + Jarvis Listening | Layar dasar redup + drawer 50%. |
| **P3-01 Produk / Katalog** | Judul `Produk` · Tabs `Katalog Produk` / `Supplier` / `Stok Opname` · Search `Cari nama, panggilan, atau varian` · chips status (`Semua`, `Menipis`, `Habis`) + chips kategori · baris 2 tombol `+ Tambah Manual` (outline) & `Tambah via Suara` (outline + `Mic`) · daftar kartu produk: nama + badge varian, kategori/alias (caption), `Modal Rp 2.000 · Jual Rp 3.000 · Untung Rp 1.000/pcs` (tabular), badge stok (`Sisa 40` success / `Sisa 5` warning / `Habis` danger), supplier, ikon `Pencil` & `Trash2` 48×48. |
| P3-02 Form Produk (Tambah) | Sheet: field PRD + banner kuning produk mirip + dropdown supplier dengan label `Sesuai Sektor` · footer `Batal` / `Simpan Produk`. |
| P3-03 Form Produk (Edit) | Stok read-only + `Koreksi Stok` & `Catat Barang Masuk`. |
| P3-04 Hapus Produk | Dialog risiko tinggi: nama produk, dampak (`Riwayat transaksi lama tetap tersimpan.`) → `Hapus Permanen` (destruktif) → PIN Modal. |
| P3-05 Supplier | Chips sektor · kartu supplier: nama, nomor WA, badge sektor (inactive tone), `Harga terakhir Rp 42.000/dus = Rp 1.750/botol` atau `Belum ada riwayat kulakan` · `+ Tambah Supplier`. |
| P3-06 Form Supplier | Nama, Nomor WA (`628…`), tag sektor multi-pilih, catatan · `Simpan`. |
| P3-07 Stok Opname / Mulai | G1 pilih cakupan + `Mulai Cek Manual` / `Pandu dengan Suara Jarvis` · kartu `Lanjutkan Opname` · riwayat opname. |
| P3-08 Stok Opname / Hitung | G2 baris: nama, `Sistem 15`, input `Fisik`, badge selisih `−3` · sticky `Tinjau Selisih`. |
| P3-09 Stok Opname / Ringkasan | G3 hanya item berselisih + pilihan penyebab + `Catat juga sebagai penjualan tunai` (toggle) + Sebelum→Sesudah · `Konfirmasi Penyesuaian Stok`. |
| **P4-01 Transaksi / Riwayat Penjualan** | Tabs `Riwayat Penjualan` / `Buku Kasbon` · search · chips periode · chips jenis (`Semua`, `Tunai`, `Kasbon`, `Pelunasan`, `Dibatalkan`) · kartu transaksi: `10 Des, 14:32`, badge jenis + status, ringkasan item, total & untung (kanan), `Detail / Koreksi`. |
| P4-02 Detail & Koreksi | Sheet Risiko Sedang: rincian item, `Ubah Jumlah Item` (stepper) / `Batalkan Transaksi`, kotak pratinjau dampak, alasan opsional · `Batal` / `Konfirmasi Perubahan`. |
| P4-03 Buku Kasbon | Ringkasan (Total Piutang, Jumlah Pelanggan) + `Tagih Semua Lewat Jatuh Tempo (WA)` + `+ Catat Kasbon` · chips · kartu pelanggan: nama, nomor/badge `Nomor WA belum ada`, sisa utang (kanan, `text-card` 700), badge umur (`Lewat 9 hari` danger / `5 hari` warning / `2 hari` inactive), `Terakhir ditagih 3 hari lalu`, tombol `Catat Bayar` & `Tagih WA`. |
| P4-04 Catat Bayar | Sisa utang (display), input nominal, `Lunas Penuh`, pratinjau sisa · `Simpan Pembayaran`. |
| P4-05 Draf Tagih WA | Draf per pelanggan (editable), alasan Jarvis, bagian `Dilewati (tanpa nomor)` · `Tolak` / `Approve & Kirim WA` → PIN · varian hasil `2 terkirim, 1 gagal` + `Kirim Ulang yang Gagal`. |
| P4-06 Catat Kasbon | Segmented `Utang Barang` / `Utang Uang`, nama pelanggan + saran, banner `Maksud Anda Bu Siti?`, nomor WA, item+stepper / nominal, pratinjau dampak · `Simpan Kasbon`. |
| P4-07 Detail Pelanggan | Nama & nomor (edit inline), utang aktif per entri, riwayat bayar, status tagih · `Catat Bayar` / `Tagih WA`. |
| **P5-01 Restock / Perlu Restock** | Tabs `Perlu Restock` / `Menunggu Barang` / `Riwayat PO` · kartu pemicu (`6 produk segera habis` + primer `Minta Jarvis Susun Pesanan Semua`) · kartu produk: nama, sektor, `Sisa 15 · laku 12/hari · ±1 hari lagi`, `Saran beli: 2 dus`, supplier rekomendasi + harga referensi atau `Harga mengikuti konfirmasi supplier`, `Buat Draf PO` · bagian ringkas `Sudah Dipesan (2)` · varian `Belum Ada Supplier Cocok` + `Tambah Supplier`. |
| P5-02 Draf PO | Sheet Risiko Tinggi: supplier tujuan, item + stepper, estimasi total (display), alasan Jarvis, teks pesan WA (editable) · `Tolak` / `Approve & Kirim WA ke Supplier` → PIN · varian `Draf 1/3` + `Approve & Kirim Semua (3 PO)`. |
| P5-03 Menunggu Barang | `+ Barang Masuk Langsung` · kartu PO: supplier, tanggal kirim, item, badge `Terkirim`/`Simulasi`/`Gagal Kirim`, `Menunggu Barang`/`Menunggu Sisa`, `Catat Konfirmasi Harga`, `Terima Barang Datang` (primer), `Batalkan PO` (ghost); varian gagal: `Kirim Ulang` + `Buka via WhatsApp`. |
| P5-04 Terima Barang | Jumlah diterima per item (satuan kulakan → konversi), total nota, pratinjau Harga Modal Baru, pilihan parsial, `+ Item di Luar Pesanan` · `Konfirmasi Barang Masuk`. |
| P5-05 Barang Masuk Langsung | Supplier / `Beli di pasar/toko`, item, total nota, pratinjau · `Konfirmasi Barang Masuk`. |
| P5-06 Riwayat PO | Daftar PO: badge sumber (`Pesanan Agen`/`Langsung`), status akhir, tanggal terima, total aktual. |
| **P6-01 Laporan / Hari Ini** | Chips periode (`Hari Ini`, `Kemarin`, `Minggu Ini`, `Bulan Ini`) + `Tanya Jarvis soal Laporan` (outline + `Mic`) · grid 2×2: Omzet, Modal (HPP), Untung Bersih (+ `Margin 33,3%`), Kasbon Belum Kembali · grafik `recharts` (bar omzet `#0F6E65`, garis untung `#111816` 2px, grid `#E2E6E3`, label `#5B6662` 12px tabular, tooltip kartu putih ber-border) · sub-tab `Terlaris` / `Jarang Laku` (baris: nama, unit, kontribusi laba rata kanan) · kartu `Catatan Jarvis` (teks biasa, tanpa ikon kilau). |
| P6-02 Laporan / Minggu Ini | Grafik per hari. |
| **P7-01 Riwayat Agen** | Strip 3 kartu mini (Total Aksi, Disetujui, Ditolak/Gagal) · search · chips risiko · chips status · dropdown periode · timeline kartu: `10 Des, 14:32` + ikon pemicu (`Mic`/`Keyboard`/`BellRing`/`Hand`) + badge risiko + badge status, ringkasan kalimat, `Disetujui dengan PIN 6 digit`, `Lihat Detail`. |
| P7-02 Detail Log | Sheet 5 blok berpemisah (bukan 5 kartu): Perintah, Alasan Jarvis, Detail Aksi (Sebelum→Sesudah), Bukti Persetujuan, Hasil + `Lihat Data Terkait`. |
| **P8-01 Pengaturan** | Kartu Profil (nama warung + `Simpan Profil`, `Ubah Kata Sandi`/`Buat Kata Sandi`) · Kartu Keamanan (`PIN aktif`, `PIN Default Demo: 123456`, `Ubah PIN`) · Kartu WhatsApp (2 radio card `Mode Simulasi Inbox (Aman untuk Uji Coba)` / `Mode Real WhatsApp (Gateway Aktif)`, input nomor uji bila Real, `Buka Simulasi Inbox WA`) · Kartu Suara Jarvis (pilihan mesin, `Mode Senyap`, `Tes Suara Jarvis`) · Kartu Mode Demo (`Reset Demo Data ke Kondisi Awal`, outline danger) · `Pasang Aplikasi di Layar Utama` · `Keluar dari Akun` (destruktif full width, paling bawah). |
| P8-02 Ubah PIN | Sheet: PIN Lama, PIN Baru, Konfirmasi (6 kotak masing-masing) + `Lupa PIN?`. |
| P8-03 Simulasi Inbox WA | Sheet: gelembung pesan (penerima, nomor, isi, waktu tabular, badge status & jenis) — gelembung `bg #F6F7F5`, bukan hijau WhatsApp. |

**Langkah 5 — `90 Desktop` (`1280×800`)**
- `D-P2 Beranda / 1280`: sidebar 248 · header konten `Beranda` · baris 1: **4 kartu metrik sejajar** (3 kolom grid masing-masing) · baris 2: Hero Voice Card (7 kolom) + Perlu perhatian (5 kolom) · baris 3: Transaksi terakhir lebar penuh sebagai tabel (Waktu · Jenis · Ringkasan · Nominal rata kanan · Aksi). FAB kanan bawah.
- `D-P3 Produk / 1280`: tabs + toolbar satu baris (search 360px kiri, chips tengah, 2 tombol kanan) · daftar menjadi **tabel** berbaris 56px: Produk & Varian · Kategori · Modal · Jual · Untung/pcs · Stok (badge) · Supplier · Aksi — semua kolom angka rata kanan & tabular. Form produk membuka sheet kanan 480px.

### 7.4 Checklist verifikasi visual (sebelum diterjemahkan ke kode)

Per frame:
- [ ] Lulus seluruh checklist §6.
- [ ] Semua warna/teks/spasi memakai variabel & style FigCraft (tidak ada nilai lepas).
- [ ] Dicek di lebar **360**, **390**, **430** (ubah lebar frame): tidak ada teks terpotong, angka metrik tidak pindah baris, tepi kiri = kanan.
- [ ] Zoom out 25%: hanya tombol primer, FAB, dan badge status yang "berwarna".
- [ ] Hitung target sentuh pada tombol terkecil (≥ 48).
- [ ] Copy dibaca keras-keras: terdengar seperti pemilik warung bicara, bukan brosur.
- [ ] Setiap komponen data punya state Loading, Kosong, dan Error yang digambar (minimal di Components).
- [ ] Setiap aksi tulis punya state Offline (nonaktif) yang konsisten.
- [ ] Semua HITL Risiko Tinggi berakhir di PIN Modal; Risiko Sedang menampilkan Sebelum→Sesudah; Risiko Rendah punya `OK / Simpan`.

Pemetaan ke kode (untuk tahap berikutnya):

| FigCraft | React + Tailwind + shadcn/ui |
| --- | --- |
| Variabel `color/*` | Token §2.4 (`bg-card`, `text-muted-foreground`, `bg-warning-bg`, …) |
| Text style | Kelas `text-display` … `text-caption` + `tabular-nums` |
| `Button` | shadcn `Button` (varian disesuaikan: default, outline, ghost, destructive; tinggi 48) |
| Bottom sheet / Drawer | shadcn `Sheet` (side `bottom` di mobile, `right` di desktop) atau `Drawer` (keputusan dependensi saat setup) |
| Dialog konfirmasi / PIN desktop | shadcn `Dialog` / `AlertDialog` |
| Tabs, Badge, Input, Select, Textarea, Skeleton, Sonner/Toast, RadioGroup, Switch, Sidebar | Komponen shadcn bernama sama |
| PIN 6 kotak | shadcn `InputOTP` (opsional) atau komponen kustom + keypad |
| Grafik | `recharts` (sudah terpasang) dengan warna `--chart-*` |
| Ikon | `lucide-react` (sudah terpasang) |

---

## Lampiran — Keputusan yang Disepakati

1. **Pemetaan tingkat risiko mengikuti PRD.** Brief menyebut kasbon sebagai Risiko Sedang; PRD menetapkan *catat kasbon & pelunasan* = **Risiko Rendah**, *koreksi/batal & opname* = **Sedang**. Dokumen ini mengikuti PRD.
2. **Label tombol HITL mengikuti PRD** (`OK / Simpan`, `Konfirmasi Perubahan`, `Approve & Eksekusi`, `Tolak`). Brief menyebut `Setuju / Ubah / Batal` untuk Risiko Sedang. Bila ingin label yang lebih "warung" (mis. `Setujui & Kirim`), PRD perlu disesuaikan agar konsisten.
3. **Banner Demo PRD (Komponen B) diringkas menjadi badge `DEMO` di Top App Bar** (hemat ±40px tinggi layar); tombol Reset Demo tetap ada di dialog saat badge diketuk dan di Pengaturan. Alternatif: tetap pakai pita tipis di bawah top bar sesuai PRD.
4. **PIN memakai Modal terpisah** (sesuai brief), menggantikan "kolom PIN di dalam kartu/sheet" yang disebut PRD. Alur dan endpoint tidak berubah.
5. **Lonceng notifikasi** dari PRD (Komponen A & F) dipertahankan di Top App Bar walau tidak disebut di brief.
6. **Cara memuat font** (file `woff2` lokal vs paket `@fontsource-variable/plus-jakarta-sans`) dan **dependensi shadcn/ui** (Radix, `class-variance-authority`, dll.) diputuskan saat tahap kode.

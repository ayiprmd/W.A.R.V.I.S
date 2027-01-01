import { Link } from 'react-router-dom';
import { ArrowLeft, Database, Lock, Mic, ShieldCheck, UserCheck } from 'lucide-react';
import NotaraLogo from '@/components/common/NotaraLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const PRIVACY_SECTIONS = [
  {
    icon: UserCheck,
    title: '1. Data Akun & Autentikasi Google',
    body: [
      'Saat Anda masuk atau mendaftar menggunakan tombol Google, Notara hanya meminta dan menyimpan nama serta alamat email akun Google Anda untuk autentikasi dan pembuatan profil pemilik warung.',
      'Notara tidak mengakses, membaca, atau meminta izin terhadap data Google lainnya seperti Gmail, Google Drive, Kontak, maupun Kalender Anda.',
    ],
  },
  {
    icon: Database,
    title: '2. Data Operasional Warung & Isolasi Per Toko',
    body: [
      'Data yang Anda catat di dalam aplikasi—seperti daftar produk, stok, transaksi penjualan, catatan kasbon, data supplier, dan riwayat aktivitas agen—disimpan secara terisolasi per toko (berdasarkan identitas toko masing-masing).',
      'Satu akun toko tidak dapat melihat, mengubah, atau mengakses data milik toko lain.',
    ],
  },
  {
    icon: ShieldCheck,
    title: '3. Tidak Membagikan Data Transaksi ke Pihak Ketiga',
    body: [
      'Notara tidak menjual, menyewakan, atau membagikan data transaksi, keuangan warung, maupun daftar pelanggan Anda kepada pihak ketiga untuk kepentingan iklan atau pemasaran.',
      'Data hanya diproses oleh infrastruktur server dan database aplikasi guna menjalankan fitur pencatatan dan laporan warung Anda sendiri.',
    ],
  },
  {
    icon: Mic,
    title: '4. Pemrosesan Perintah Suara & Asisten AI',
    body: [
      'Rekaman suara hanya dikirim ke server saat Anda menekan tombol mikrofon untuk diubah menjadi teks perintah dan membantu pencatatan transaksi. File audio tidak disimpan secara permanen di server.',
      'Setiap aksi perubahan data selalu menampilkan pratinjau konfirmasi, dan tindakan berisiko tinggi (seperti kirim pesan WhatsApp atau pembatalan transaksi) dilindungi verifikasi PIN 6 digit pemilik warung.',
    ],
  },
  {
    icon: Lock,
    title: '5. Keamanan & Kendali Pemilik Warung',
    body: [
      'Kata sandi dan PIN 6 digit disimpan dalam bentuk terenkripsi (hash), dan seluruh komunikasi antara browser dengan server dilindungi koneksi HTTPS.',
      'Anda dapat memperbarui informasi warung, mengganti kata sandi/PIN melalui menu Pengaturan, atau menghubungi pengelola aplikasi jika ingin meminta penghapusan akun beserta data toko Anda.',
    ],
  },
];

export function PrivacyPolicyPage() {
  return (
    <div className="min-h-dvh bg-[#FBFAF6] text-[#202022] dark:bg-[#141415] dark:text-[#F5F4F0]">
      <header className="sticky top-0 z-20 border-b border-[#E5E2DC] bg-[#FBFAF6]/90 backdrop-blur-md dark:border-[#2E2E32] dark:bg-[#141415]/90">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <Link
            to="/"
            aria-label="Kembali ke beranda Notara"
            className="inline-flex items-center rounded-md transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202022] focus-visible:ring-offset-2 dark:focus-visible:ring-[#F5F4F0]"
          >
            <NotaraLogo className="h-6 w-auto" />
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle size="sm" />
            <Link
              to="/login"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'compact' }),
                'rounded-full px-4',
              )}
            >
              Masuk
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <div className="mb-8">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#66645E] transition-colors hover:text-[#202022] dark:text-[#A09E97] dark:hover:text-[#F5F4F0]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Beranda
          </Link>

          <h1 className="mt-4 font-heading text-3xl leading-[1.1] font-medium tracking-[-0.03em] sm:text-4xl">
            Kebijakan Privasi Notara
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97] sm:text-base">
            Ringkasan transparan mengenai cara Notara mengumpulkan, melindungi, dan menggunakan
            data akun serta catatan operasional warung Anda.
          </p>
          <p className="mt-2 text-xs text-[#66645E] dark:text-[#A09E97]">
            Berlaku efektif untuk layanan web dan PWA Notara · Terakhir diperbarui: 2026
          </p>
        </div>

        <div className="space-y-4">
          {PRIVACY_SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <Card
                key={section.title}
                className="border-[#E5E2DC] bg-[#FFFFFF] dark:border-[#2E2E32] dark:bg-[#1C1C1E]"
              >
                <CardHeader className="flex flex-row items-center gap-3 pb-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3EFE6] text-[#202022] dark:bg-[#2A2A2E] dark:text-[#F5F4F0]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base font-semibold leading-snug sm:text-lg">
                    {section.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm leading-relaxed text-[#66645E] dark:text-[#A09E97]">
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <footer className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-[#E5E2DC] pt-6 text-xs text-[#66645E] dark:border-[#2E2E32] dark:text-[#A09E97] sm:flex-row sm:items-center">
          <p>
            Pertanyaan terkait privasi atau penghapusan data akun dapat disampaikan melalui
            pengelola aplikasi Notara.
          </p>
          <div className="flex items-center gap-4 font-medium">
            <Link to="/" className="hover:text-[#202022] dark:hover:text-[#F5F4F0]">
              Beranda
            </Link>
            <Link to="/login" className="hover:text-[#202022] dark:hover:text-[#F5F4F0]">
              Masuk
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}

export default PrivacyPolicyPage;

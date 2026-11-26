# Vibe Coding Starter Kit OTOMEDIA

Pakai panduan ini untuk mengubah brief singkat menjadi perubahan dashboard yang bisa diuji. Overview sudah menampilkan data simulasi pemasaran OOH. Modul lain di sidebar masih memakai halaman placeholder.

## Mulai dalam satu sesi

1. Gunakan Node.js 22 atau lebih baru. Jalankan `npm ci` lalu `npm run dev` dari folder proyek.
2. Buka `http://localhost:3000` dan lihat perilaku yang akan diubah. Demo bisa langsung dijalankan tanpa `.env.local`.
3. Salin template prompt di bawah ke Codex. Isi satu tujuan dan dua sampai empat kriteria penerimaan yang bisa diperiksa.
4. Jalankan `npm run typecheck`, lalu `npm run build`. Pakai `npm start` untuk mengecek hasil build produksi jika diperlukan.

## Peta proyek

| Kebutuhan | Lokasi |
| --- | --- |
| Filter, kartu KPI, dan widget Overview | `src/components/overview.tsx` |
| Fixture, tipe filter, agregasi, dan kontrak `OverviewRepository` | `src/lib/dashboard.ts` |
| Grafik Recharts | `src/components/charts.tsx` |
| Panel, dropdown, tampilan kosong, dan token visual | `src/components/ui.tsx`, `src/app/globals.css` |
| Sidebar dan definisi URL modul | `src/components/shell.tsx`, `src/lib/navigation.ts` |
| Placeholder modul | `src/app/[...module]/page.tsx` |
| Fondasi klien Supabase | `src/lib/supabase/`, `.env.example` |

## Template prompt

```text
Baca AGENTS.md dan file yang berkaitan dengan tugas ini.

Tujuan pengguna: [siapa yang membutuhkan apa dan untuk keputusan apa]
Halaman atau widget: [URL dan nama komponen bila diketahui]
Perubahan: [tindakan pengguna dan hasil yang terlihat]
Data: [fixture yang dipakai, satuan, rentang tanggal, aturan kampanye]
Kriteria penerimaan:
- [hasil dengan data normal]
- [hasil saat filter mengembalikan nol data atau input tidak valid]
- [hasil pada layar sempit atau saat memakai keyboard, jika relevan]
Batas tugas: [misalnya Overview saja, gunakan fixture demo]

Implementasikan, jalankan typecheck dan build, lalu laporkan file yang
berubah, hasil verifikasi, dan asumsi yang memengaruhi perilaku.
```

## Prompt pertama yang bisa langsung dicoba

```text
Baca AGENTS.md. Tambahkan tombol “Reset filters” di Overview agar tim
marketing bisa kembali ke tampilan awal setelah mencoba kombinasi filter.
Gunakan gaya kontrol dashboard yang ada dan pertahankan label UI berbahasa
Inggris. Batasi perubahan pada Overview dan gaya terkait jika diperlukan.

- Saat dibuka, Overview memakai “This month” dan “All campaigns”.
- Setelah memilih kampanye dan memasukkan rentang kustom terbalik, tombol
  mengembalikan kedua filter ke default dan menghapus pesan validasi.
- Saat “Custom dates” dipilih kembali, tanggal awalnya 1–30 November 2026.
- Tombol dapat dijangkau dan diaktifkan dengan keyboard pada layar sempit.

Jalankan npm run typecheck dan npm run build. Laporkan hasil tiap skenario
yang berhasil diperiksa.
```

## Skenario cek sebelum menyerahkan perubahan

- **Filter Overview.** Coba `This month`, `Last 30 days`, `Last 90 days`, dan `Custom dates`. Pilih satu kampanye dan cek pengaruhnya pada KPI, grafik, dan daftar kerja. Kosongkan salah satu tanggal atau balik urutannya untuk mengecek pesan validasi.
- **Semantik angka.** Snapshot demo memakai 24 November 2026. Realisasi historis berhenti pada tanggal tersebut. Target memakai bulan penuh untuk kampanye terpilih. Keyword memakai snapshot terakhir per kampanye dalam rentang. Agenda dan pekerjaan terjadwal dapat muncul setelah tanggal snapshot jika masuk rentang filter.
- **Data kosong.** Pilih rentang yang jauh di luar fixture, misalnya Januari 2025. Cek KPI, grafik, dan daftar yang terdampak. Untuk KPI baru, tetapkan kapan nol berarti nilai yang valid dan kapan data belum tersedia.
- **Navigasi dan aksesibilitas.** Buka URL yang diubah langsung, lalu lewat sidebar. Cek layar sempit, urutan fokus, label kontrol, dan tampilan saat filter dibuka menggunakan keyboard.
- **Integrasi Supabase jika masuk ruang lingkup.** Ikuti `.env.example` untuk URL proyek dan publishable key. Simpan kredensial privat di server. Uji autentikasi dan kebijakan row-level security sebelum memakai data internal.

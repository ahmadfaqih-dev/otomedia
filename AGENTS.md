# OTOMEDIA dashboard

- Read the relevant project documentation before making changes, including the approved PRD and the design system. Follow the PRD and preserve the existing design system.
- Use reusable components and strict TypeScript types. Keep shared business rules and calculations in one place.
- Use Supabase as the primary database and keep SQL migrations in version control. Keep production records out of localStorage.
- Validate all user inputs. Enforce server-side authorization and database-level security. Never disable security policies to resolve errors.
- Never expose API secrets. Get approval before using paid services.
- Keep changes scoped to the requested modules.
- Update `docs/ROADMAP.md` after each completed phase and `CHANGELOG.md` for significant changes.
- Run relevant tests, type checks, lint checks and production builds. Report incomplete implementations, checks that could not run, and the evidence for each verified status.

- Baca `docs/vibe-coding-starter-kit.md` untuk peta proyek, template prompt, dan skenario verifikasi.
- Pertahankan demo Overview yang berjalan dengan fixture deterministik dan tanpa kredensial. Gunakan `Asia/Jakarta` (WIB) dan `DEMO_DATE` untuk perilaku demo.
- Gunakan `src/lib/navigation.ts` untuk navigasi dan metadata modul. Saat mengaktifkan modul, buat rute App Router khusus untuk URL yang sudah terdaftar.
- Gunakan `Panel`, `FilterSelect`, `Empty`, dan token di `src/app/globals.css` jika sesuai. Ikuti bahasa Inggris antarmuka yang ada kecuali tiket meminta perubahan bahasa.
- Pertahankan perhitungan dan akses data di lapisan data. Jika sumber Overview menjadi asinkron, sesuaikan alur pemuatan karena Overview saat ini membaca fixture secara sinkron di komponen klien.
- Jalankan `npm run typecheck` dan `npm run build` secara berurutan untuk perubahan aplikasi. Laporkan skenario yang diuji dan kendala verifikasi yang masih ada.

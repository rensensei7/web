# Website Novel Ren Sensei

Website novel statis untuk Ren Sensei, terdiri dari katalog cerita, halaman detail cerita, dan halaman pembaca.

0. `admin.html` — dashboard admin (tambah, edit, hapus cerita dan chapter). Hanya bisa dibuka setelah login lewat card di `index.html`.
1. `index.html` — halaman utama: katalog cerita (dilindungi gerbang PIN) dan satu-satunya halaman yang memiliki navbar dan footer.
2. `novel.html?id=jendela-senja` — detail cerita, sinopsis, dan daftar chapter (tanpa navbar dan footer).
3. `chapter.html?novel=jendela-senja&chapter=pagi-berbeda` — halaman membaca dengan ilustrasi di dalam cerita (tanpa navbar dan footer). Judul cerita di bagian atas adalah tautan ke halaman detail cerita yang sedang dibaca.

## Cara membuka website

1. Unduh dan ekstrak ZIP ini ke satu folder di komputer.
2. Klik dua kali `index.html` untuk membukanya di browser.
3. Masukkan PIN, pilih cover novel untuk melihat halaman detail, lalu pilih chapter untuk membaca.

Tidak perlu memasang aplikasi atau menjalankan perintah terminal untuk mencoba versi ini.

## Isi proyek

- `assets/css/style.css` — seluruh tampilan website.
- `assets/js/common.js` — navbar dan footer (keduanya hanya dipasang di `index.html`), dialog login, dan tema.
- `assets/js/data.js` — data novel dan chapter yang dipakai situs (sumber resmi).
- `assets/js/store.js` — lapisan data: membaca `data.js` dan draft perubahan dari dashboard.
- `assets/js/admin.js` dan `assets/css/admin.css` — dashboard admin.
- `assets/js/catalog.js` — tampilan katalog dan jumlah novel dinamis.
- `assets/js/novel.js` — halaman detail novel.
- `assets/js/reader.js` — halaman membaca, kontrol ukuran teks, dan dropdown pindah chapter.
- `assets/js/pin-gate.js` — gerbang PIN 4 digit di `index.html` (PIN, batas salah, dan alamat redirect ada di bagian pengaturan paling atas file).
- `assets/img/` — cover (PNG/JPG) dan ilustrasi SVG contoh.

## Dashboard admin

1. Buka `index.html`, masukkan PIN, klik **Login**, lalu isi password di card yang muncul. Password dan alamat tujuan ada di bagian atas `assets/js/common.js` (`ADMIN_PASSWORD`).
2. Di dashboard kamu bisa **menambah, mengedit, dan menghapus cerita**, serta **menambah, mengedit, menghapus, dan mengurutkan chapter**.
3. Perubahan tersimpan otomatis sebagai **draft di browser** (localStorage). Di browser yang sama, halaman situs langsung menampilkan draft itu sebagai pratinjau (tombol **Lihat ↗**). Pengunjung lain tetap melihat `data.js`.
4. Untuk memublikasikan, klik **Publikasi**. Ada dua cara:
   - **Otomatis lewat GitHub (disarankan)**: lihat bagian di bawah. Satu klik (atau otomatis) mengirim `data.js` dan cover baru ke repo sebagai satu commit, lalu GitHub Pages memperbarui situs sendiri.
   - **Manual**: *Simpan ke data.js* (Chrome/Edge desktop) atau *Unduh data.js* lalu timpa file lama. Cover yang diunggah lewat dashboard ikut tercantum sebagai file baru: unduh dan letakkan di `assets/img/covers/`. Terakhir unggah ulang project.
5. Setelah `data.js` baru dipakai situs, draft otomatis dianggap sudah terbit dan dibersihkan.
6. **Cadangan**: Publikasi → *Unduh cadangan (.json)* / *Impor cadangan*. Draft hanya ada di satu browser, jadi simpan cadangan secara berkala.

### Publikasi otomatis lewat GitHub

Dashboard memakai GitHub REST API langsung dari browser (tanpa server). Setup sekali saja:

1. Di GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. *Repository access*: **Only select repositories** → pilih repo situs ini. *Permissions → Repository permissions → Contents*: **Read and write**. Atur masa berlaku token.
3. Di dashboard: **Publikasi → Hubungkan GitHub**, isi pemilik (username), nama repo, cabang, path `data.js` di repo (bawaan `assets/js/data.js`), lalu tempel token dan klik **Uji & simpan**.
4. Setelah itu **Publikasikan ke GitHub** mengirim semua perubahan sebagai satu commit. Centang *Kirim otomatis setiap kali menyimpan perubahan* bila ingin tanpa klik (dikirim sekitar 4 detik setelah perubahan terakhir).
5. **Muat dari GitHub** mengambil data terbaru dari repo, berguna bila kamu mengedit dari perangkat lain. Dashboard juga memperingatkan sebelum menimpa perubahan dari perangkat lain.

Catatan keamanan:
- Token **tidak ditulis ke file project**; hanya disimpan di browser tempat kamu mengisinya (sementara selama tab terbuka, atau permanen bila *Ingat token* dicentang). Jangan pernah menaruh token di `data.js` atau commit ke repo.
- Pengunjung yang tahu password login tetap tidak bisa mengubah situs, karena untuk menulis ke repo dibutuhkan token yang hanya ada di browsermu.
- Muat dari GitHub hanya bisa membaca `data.js` hasil dashboard. Publikasikan sekali dari dashboard, setelah itu fitur ini aktif. Cerita atau chapter yang dihapus tidak menghapus file gambarnya di repo.
- Pemulihan: setiap publikasi adalah commit biasa, jadi versi lama bisa dikembalikan dari riwayat commit GitHub.

### Editor chapter dan urutan chapter

- Editor chapter bersifat WYSIWYG: yang tampil di editor sama dengan yang tampil di halaman baca. Toolbar: **tebal**, *miring*, rata kiri/tengah/kanan, tautan (pilih teks lalu klik ikon tautan, atau Ctrl/⌘+K), dan sisipkan gambar.
- Gambar diunggah langsung dari komputer lewat ikon gambar, ditempel (Ctrl+V), atau diseret ke area tulis. Gambar diperkecil otomatis (maks. 1000 px) dan tampil langsung di editor. Keterangan gambar bisa diketik di bawahnya; tombol ↑ ↓ ✕ di pojok gambar memindah atau menghapusnya.
- Saat publikasi, gambar yang diunggah menjadi file di `assets/img/chapters/` dan cover di `assets/img/covers/`. Lewat koneksi GitHub, file-file itu ikut terkirim dalam commit yang sama.
- Teks yang ditempel: setiap baris menjadi satu paragraf, format dari sumber lain dibuang.
- Urutan chapter diubah dengan **seret dan lepas** ikon ⋮⋮ di daftar chapter (mouse atau sentuhan). Dengan keyboard: fokus ke ikon itu lalu tekan panah atas/bawah. Nomor chapter mengikuti posisi barunya.

Catatan teknis:
- Tanpa server dan database. Login admin hanya penghalang tampilan (password terlihat di kode sumber), jadi jangan simpan data rahasia di `data.js`.
- Draft hanya menyimpan cerita yang berubah (bukan seluruh data), dan dibatasi kuota browser (sekitar 5 juta karakter). Pemakaiannya terlihat di jendela Publikasi.
- Gunakan Chrome/Edge atau jalankan lewat server/hosting. Beberapa browser memperlakukan tiap file `file://` sebagai situs berbeda, sehingga draft dan sesi login tidak terbagi antarhalaman.

## Branding situs

- Nama pena dan branding yang ditampilkan di navigasi, footer, metadata halaman, serta nama penulis contoh adalah **Ren Sensei**.

## Navigasi dan tampilan

- Navbar hanya muncul di `index.html` dan hanya berisi tombol **Login** (beserta tombol tema). Halaman detail novel dan halaman chapter tidak menampilkan navbar.
- Dark mode menjadi tema bawaan saat pertama kali website dibuka.
- Tombol tema di navbar dapat berganti antara dark mode dan light mode. Pilihan tema disimpan di browser dan tetap berlaku di semua halaman, meski tombolnya hanya tersedia di `index.html`.
- Rasio cover novel pada katalog dan halaman detail adalah 16:25.
- Tipografi memakai skala tetap (token `--fs-*` di bagian atas `style.css`): ukuran terkecil 13px, teks dasar 16px, sinopsis 17px. Teks cerita 19px di desktop dan 18px di mobile, bisa diubah pembaca (16–26px).
- Warna teks sekunder di mode terang sudah disesuaikan agar kontrasnya memenuhi standar keterbacaan.
- Di mobile, halaman detail cerita tampil satu kolom: label dan sampul besar di tengah, judul di tengah, statistik tiga kolom dengan garis pemisah vertikal, lalu tombol selebar layar. Kontrol baca disusun dua baris.

## Catatan penting

- Gerbang PIN di `index.html` berjalan di sisi browser, jadi PIN terlihat di kode sumber. Fungsinya sebagai penghalang tampilan, bukan pengaman data.
- Judul, sinopsis, penulis, dan isi chapter di dalam proyek ini hanyalah konten contoh. Ganti dengan materi milikmu saat menyiapkan konten sebenarnya.
- Website tidak memerlukan font, gambar, atau pustaka eksternal. Seluruh aset contoh disertakan di dalam folder proyek.
- Data konten dikelola dari dashboard admin dan disimpan statis di `assets/js/data.js`.

## Teknologi

HTML, CSS, dan JavaScript murni. Tidak menggunakan database, backend, framework, ataupun proses instalasi dependensi.

## Batasan yang perlu diketahui

- **Ukuran data.js.** Semua cerita dan chapter berada dalam satu file yang dimuat di setiap halaman. Hingga sekitar 2–3 MB semuanya masih terasa cepat. Jika kelak melewati itu (misalnya ratusan chapter panjang), halaman katalog mulai terasa lambat di ponsel dan perlu dipecah per cerita.
- **Cover.** Cover bawaan sudah dioptimalkan ke WebP (±250 KB untuk 6 cover, sebelumnya ±2 MB). Cover yang diunggah lewat dashboard disimpan sebagai JPEG yang sudah diperkecil.
- **Browser.** Pengujian dilakukan di Chromium (Chrome/Edge). Editor chapter memakai fitur bawaan browser, jadi bila ada perilaku janggal di Firefox atau Safari, laporkan.
- **Gerbang PIN/password** hanya penghalang tampilan; keamanan perubahan situs bergantung pada token GitHub.


/*
  DASHBOARD ADMIN REN SENSEI
  - Tambah / ubah / hapus cerita dan chapter.
  - Perubahan otomatis tersimpan sebagai draft di browser (lihat store.js).
  - "Publikasi" menghasilkan assets/js/data.js baru (dan file cover baru) untuk menimpa file lama.
*/
(function () {
  "use strict";

  const app = window.StoryApp;
  const store = window.StoryStore;
  if (!app || !store) return;

  const esc = app.escapeHTML;
  const view = document.getElementById("admin-view");
  const draftBar = document.getElementById("draft-bar");
  const publishDot = document.getElementById("publish-dot");
  const menuDot = document.getElementById("menu-dot");
  const adminHeader = document.querySelector(".admin-header");
  const menuButton = document.getElementById("admin-menu-btn");
  const modalOverlay = document.getElementById("modal-overlay");
  const confirmOverlay = document.getElementById("confirm-overlay");
  const toastRegion = document.getElementById("toast-region");

  const STATUSES = ["On going", "Tamat", "Hiatus"];
  const DEFAULT_AUTHOR = "Ren Sensei";
  const ADMIN_SESSION_KEY = "ruang-cerita-admin";
  const QUOTA_CHARS = 5000000; // perkiraan kuota localStorage per situs

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const nf = new Intl.NumberFormat("id-ID");

  /* ---------------------------------------------------------------
     State
  --------------------------------------------------------------- */
  let library = [];
  let editorDirty = false;
  let currentHash = window.location.hash;
  let suppressHashChange = false;

  // Tanda tangan isi draft di-cache supaya tidak dihitung ulang (mahal untuk data besar) di setiap render.
  let signatureCache = null;
  function setLibrary(next) { library = next; signatureCache = null; }

  (function initLibrary() {
    const draft = store.getDraft();
    if (store.state === "active") setLibrary(clone(draft.library));
    else setLibrary(store.published());
    if (store.state === "synced") store.reset(); // draft sudah sama dengan data.js
  })();

  const findNovel = (id) => library.find((novel) => novel.id === id);
  const LAST_PUB_KEY = "ren-sensei-last-published";
  function lastPublishedSig() {
    try { return localStorage.getItem(LAST_PUB_KEY) || ""; } catch (error) { return ""; }
  }
  // "Dirty" = isi draft belum sama dengan data.js yang dipakai situs, maupun dengan commit terakhir ke GitHub.
  const isDirty = () => {
    if (signatureCache === null) signatureCache = store.signature(store.exportable(library).library);
    return signatureCache !== store.publishedSignature && signatureCache !== lastPublishedSig();
  };

  /* ---------------------------------------------------------------
     Utilitas
  --------------------------------------------------------------- */
  function slugify(text) { return store.slugify(text); }

  function uniqueSlug(base, taken) {
    const root = base || "item";
    let candidate = root;
    let n = 2;
    while (taken.includes(candidate)) { candidate = `${root}-${n}`; n += 1; }
    return candidate;
  }

  function statusClass(status) {
    return status === "Tamat" ? "badge" : status === "Hiatus" ? "badge badge-hiatus" : "badge badge-ongoing";
  }

  function wordCount(text) {
    const m = String(text || "").trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function chapterWords(chapter) {
    return (chapter.blocks || []).reduce((sum, block) => sum + (block.type === "image" ? 0 : wordCount(block.text)), 0);
  }

  function toast(message, type) {
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " is-error" : "");
    el.textContent = message;
    toastRegion.appendChild(el);
    window.setTimeout(() => el.remove(), type === "error" ? 6500 : 3200);
  }

  function download(filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(",");
    const mime = (/data:([^;]+)/.exec(head) || [])[1] || "application/octet-stream";
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  /* ---------------------------------------------------------------
     Simpan draft
  --------------------------------------------------------------- */
  function updateDraftBar() {
    const dirty = isDirty();
    draftBar.hidden = !dirty;
    publishDot.hidden = !dirty;
    menuDot.hidden = !dirty;
  }

  // Menu header (layar sempit): buka/tutup dropdown berisi Publikasi, Lihat situs, tema, dan Keluar.
  function setMenu(open) {
    adminHeader.classList.toggle("menu-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
  }
  menuButton.addEventListener("click", (event) => { event.stopPropagation(); setMenu(!adminHeader.classList.contains("menu-open")); });
  document.addEventListener("click", (event) => {
    if (!adminHeader.classList.contains("menu-open")) return;
    if (event.target.closest("#admin-actions a, #admin-actions button") || !event.target.closest(".admin-header")) setMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && adminHeader.classList.contains("menu-open")) { setMenu(false); menuButton.focus(); }
  });
  window.matchMedia("(min-width: 721px)").addEventListener("change", (query) => { if (query.matches) setMenu(false); });

  function commit(message) {
    signatureCache = null;
    const result = store.save(library);
    if (!result.ok) {
      toast("Draft gagal disimpan di browser (penyimpanan penuh atau dinonaktifkan). Unduh cadangan lewat menu Publikasi agar datamu aman.", "error");
    } else if (message) {
      toast(message);
    }
    updateDraftBar();
    scheduleAutoPublish();
  }

  /* ---------------------------------------------------------------
     Modal & dialog konfirmasi
  --------------------------------------------------------------- */
  let lastFocus = null;

  function trapTab(event, container) {
    if (event.key !== "Tab") return;
    const items = Array.from(container.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea"))
      .filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault(); }
    else if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault(); }
  }

  function openModal(html, size) {
    if (modalOverlay.hidden) lastFocus = document.activeElement;
    modalOverlay.innerHTML = `<section class="modal-card ${size ? "modal-" + size : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title">${html}</section>`;
    modalOverlay.hidden = false;
    document.body.style.overflow = "hidden";
    modalOverlay.scrollTop = 0;
    const target = modalOverlay.querySelector("[data-autofocus]") || modalOverlay.querySelector("input:not([readonly]):not([type=hidden]):not([type=file]), textarea, button");
    window.setTimeout(() => target && target.focus(), 0);
    return modalOverlay.firstElementChild;
  }

  function closeModal() {
    if (modalOverlay.hidden) return;
    modalOverlay.hidden = true;
    modalOverlay.innerHTML = "";
    document.body.style.overflow = "";
    if (lastFocus && typeof lastFocus.focus === "function" && document.contains(lastFocus)) lastFocus.focus();
  }

  function confirmDialog({ title, message, confirmLabel, danger }) {
    return new Promise((resolve) => {
      const previous = document.activeElement;
      confirmOverlay.innerHTML = `
        <section class="modal-card modal-small" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
          <h2 id="confirm-title">${esc(title)}</h2>
          <p class="modal-lead" id="confirm-message">${message}</p>
          <div class="modal-actions">
            <button type="button" class="btn" data-confirm="no">Batal</button>
            <button type="button" class="btn ${danger ? "btn-danger-solid" : "btn-primary"}" data-confirm="yes">${esc(confirmLabel || "Lanjutkan")}</button>
          </div>
        </section>`;
      confirmOverlay.hidden = false;
      document.body.style.overflow = "hidden";
      const finish = (answer) => {
        confirmOverlay.removeEventListener("click", onClick);
        document.removeEventListener("keydown", onKey, true);
        confirmOverlay.hidden = true;
        confirmOverlay.innerHTML = "";
        if (modalOverlay.hidden) document.body.style.overflow = "";
        if (previous && typeof previous.focus === "function" && document.contains(previous)) previous.focus();
        resolve(answer);
      };
      const onClick = (event) => {
        const btn = event.target.closest("[data-confirm]");
        if (btn) finish(btn.dataset.confirm === "yes");
        else if (event.target === confirmOverlay) finish(false);
      };
      const onKey = (event) => {
        if (event.key === "Escape") { event.stopPropagation(); finish(false); }
        else trapTab(event, confirmOverlay);
      };
      confirmOverlay.addEventListener("click", onClick);
      document.addEventListener("keydown", onKey, true);
      window.setTimeout(() => confirmOverlay.querySelector('[data-confirm="no"]').focus(), 0);
    });
  }

  // Tutup modal utama dengan klik latar (hanya jika mousedown juga di latar) atau Escape.
  let downOnBackdrop = false;
  modalOverlay.addEventListener("mousedown", (event) => { downOnBackdrop = event.target === modalOverlay; });
  modalOverlay.addEventListener("click", (event) => { if (event.target === modalOverlay && downOnBackdrop) closeModal(); });
  document.addEventListener("keydown", (event) => {
    if (!confirmOverlay.hidden) return;
    if (!modalOverlay.hidden) {
      if (event.key === "Escape") closeModal();
      else trapTab(event, modalOverlay);
    }
  });

  /* ---------------------------------------------------------------
     Gambar unggahan (cover dan gambar di dalam chapter)
     Diperkecil jadi JPEG supaya muat di penyimpanan browser. SVG dan GIF dipakai apa adanya.
  --------------------------------------------------------------- */
  function fileToImageDataURL(file, opts) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) { reject(new Error("File harus berupa gambar.")); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error("Ukuran gambar maksimal 15 MB.")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Gagal membaca file."));
      reader.onload = () => {
        if (/^image\/(svg\+xml|gif)$/.test(file.type)) {
          if (file.size > 1.5 * 1024 * 1024) reject(new Error("SVG/GIF maksimal 1,5 MB."));
          else resolve(reader.result);
          return;
        }
        const img = new Image();
        img.onerror = () => reject(new Error("Gambar tidak bisa dibuka."));
        img.onload = () => {
          const scale = Math.min(1, opts.maxW / img.naturalWidth, opts.maxH / img.naturalHeight);
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", opts.quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  const fileToCoverDataURL = (file) => fileToImageDataURL(file, { maxW: 800, maxH: 1250, quality: 0.86 });
  const fileToChapterImage = (file) => fileToImageDataURL(file, { maxW: 1000, maxH: 1600, quality: 0.82 });

  /* ---------------------------------------------------------------
     Routing (hash)
  --------------------------------------------------------------- */
  function parseRoute() {
    const parts = window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    if (parts[0] === "cerita" && parts[1]) {
      if (parts[2] === "chapter" && parts[3]) return { view: "chapter", novelId: parts[1], chapterId: parts[3] };
      return { view: "story", novelId: parts[1] };
    }
    return { view: "stories" };
  }

  const NEW_CHAPTER = "_baru"; // tidak bisa dihasilkan slugify, jadi tidak pernah bentrok dengan id chapter
  const storyHash = (id) => `#/cerita/${encodeURIComponent(id)}`;
  const chapterHash = (novelId, chapterId) => `#/cerita/${encodeURIComponent(novelId)}/chapter/${encodeURIComponent(chapterId)}`;

  function go(hash) {
    if (window.location.hash === hash) { render(); return; }
    window.location.hash = hash;
  }

  window.addEventListener("hashchange", () => {
    if (suppressHashChange) { suppressHashChange = false; return; }
    if (editorDirty) {
      const target = window.location.hash;
      suppressHashChange = true;
      window.location.hash = currentHash;
      confirmDialog({
        title: "Buang perubahan?",
        message: "Ada perubahan chapter yang belum disimpan. Jika kamu pergi sekarang, perubahan itu akan hilang.",
        confirmLabel: "Buang & pergi",
        danger: true
      }).then((ok) => {
        if (ok) { editorDirty = false; window.location.hash = target; }
      });
      return;
    }
    currentHash = window.location.hash;
    render();
  });

  window.addEventListener("beforeunload", (event) => {
    if (editorDirty) { event.preventDefault(); event.returnValue = ""; }
  });

  /* ---------------------------------------------------------------
     Tampilan: daftar cerita
  --------------------------------------------------------------- */
  function renderStories() {
    const totalChapters = library.reduce((sum, novel) => sum + novel.chapters.length, 0);
    const totalWords = library.reduce((sum, novel) => sum + novel.chapters.reduce((s, c) => s + chapterWords(c), 0), 0);
    view.innerHTML = `
      <section class="admin-intro">
        <p class="eyebrow">DASHBOARD ADMIN</p>
        <h1>Kelola cerita</h1>
        <p class="intro-copy">Tambah, ubah, dan hapus cerita beserta chapter-nya. Perubahan tersimpan otomatis sebagai draft di browser ini. Klik <strong>Publikasi</strong> untuk menghasilkan <code>data.js</code> baru.</p>
      </section>
      <section class="stat-cards" aria-label="Ringkasan">
        <div class="stat-card"><span class="stat-label">CERITA</span><strong>${nf.format(library.length)}</strong></div>
        <div class="stat-card"><span class="stat-label">CHAPTER</span><strong>${nf.format(totalChapters)}</strong></div>
        <div class="stat-card"><span class="stat-label">TOTAL KATA</span><strong>${nf.format(totalWords)}</strong><small>hanya dari chapter yang ditulis di sini</small></div>
      </section>
      <div class="toolbar">
        <div class="search-field"><input type="search" id="story-search" placeholder="Cari judul, penulis, atau status…" aria-label="Cari cerita" autocomplete="off"></div>
        <button class="btn btn-primary" type="button" data-action="story-new">+ Tambah cerita</button>
      </div>
      <div class="story-list" id="story-list"></div>`;
    const search = document.getElementById("story-search");
    search.addEventListener("input", () => renderStoryList(search.value));
    renderStoryList("");
  }

  function renderStoryList(query) {
    const list = document.getElementById("story-list");
    if (!list) return;
    const q = String(query || "").trim().toLowerCase();
    const items = library.filter((novel) => !q || [novel.title, novel.author, novel.status, novel.id].join(" ").toLowerCase().includes(q));
    if (!items.length) {
      list.innerHTML = `<div class="empty-state"><span class="empty-icon">⌕</span><h2>${library.length ? "Tidak ada hasil" : "Belum ada cerita"}</h2><p>${library.length ? "Coba kata kunci lain." : "Klik “Tambah cerita” untuk memulai."}</p></div>`;
      return;
    }
    list.innerHTML = items.map((novel) => `
      <article class="story-row">
        <a class="row-cover" href="${storyHash(novel.id)}" aria-label="Kelola chapter ${esc(novel.title)}"><img src="${esc(app.coverSrc(novel))}" alt="" loading="lazy"></a>
        <div class="row-main">
          <h2><a href="${storyHash(novel.id)}">${esc(novel.title)}</a></h2>
          <p class="row-meta">
            <span class="${statusClass(novel.status)}">${esc(novel.status)}</span>
            <span>${novel.chapters.length} chapter</span>
            <span>${esc(novel.author)}</span>
            <span class="slug">${esc(novel.id)}</span>
          </p>
        </div>
        <div class="row-actions">
          <a class="btn btn-sm" href="${storyHash(novel.id)}">Chapter</a>
          <button class="btn btn-sm" type="button" data-action="story-edit" data-id="${esc(novel.id)}">Edit</button>
          <a class="btn btn-sm btn-ghost" href="${app.novelURL(novel.id)}" target="_blank" rel="noopener">Lihat ↗</a>
          <button class="btn btn-sm btn-danger" type="button" data-action="story-delete" data-id="${esc(novel.id)}">Hapus</button>
        </div>
      </article>`).join("");
  }

  /* ---------------------------------------------------------------
     Formulir cerita (modal)
  --------------------------------------------------------------- */
  function openStoryForm(id) {
    const editing = id ? findNovel(id) : null;
    const data = editing
      ? { title: editing.title, id: editing.id, author: editing.author, status: editing.status, cover: editing.cover, synopsis: editing.synopsis }
      : { title: "", id: "", author: DEFAULT_AUTHOR, status: "On going", cover: "", synopsis: "" };
    let cover = data.cover || "";
    let slugTouched = Boolean(editing);

    const knownCovers = Array.from(new Set(library.map((n) => n.cover).filter((c) => c && !c.startsWith("data:"))));
    const statusOptions = STATUSES.concat(STATUSES.includes(data.status) ? [] : [data.status]).map((s) => `<option value="${esc(s)}"${s === data.status ? " selected" : ""}>${esc(s)}</option>`).join("");

    const card = openModal(`
      <form id="story-form" novalidate>
        <h2 id="modal-title">${editing ? "Edit cerita" : "Tambah cerita"}</h2>
        <p class="modal-lead">${editing ? "Ubah informasi cerita. Chapter dikelola dari halaman cerita." : "Isi informasi dasar. Chapter bisa ditambahkan setelah cerita dibuat."}</p>
        <div class="field">
          <label for="f-title">Judul cerita</label>
          <input id="f-title" type="text" maxlength="120" value="${esc(data.title)}" autocomplete="off" data-autofocus>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="f-id">Slug (alamat halaman)</label>
            <input id="f-id" type="text" maxlength="60" value="${esc(data.id)}" autocomplete="off" spellcheck="false" ${editing ? "readonly" : ""}>
            <p class="field-hint">${editing ? "Tidak bisa diubah agar tautan lama tetap berfungsi." : "Huruf kecil, angka, dan tanda hubung."}</p>
          </div>
          <div class="field">
            <label for="f-status">Status</label>
            <select id="f-status">${statusOptions}</select>
          </div>
        </div>
        <div class="field">
          <label for="f-author">Penulis</label>
          <input id="f-author" type="text" maxlength="80" value="${esc(data.author)}" autocomplete="off">
        </div>
        <div class="field">
          <span class="field-label">Cover</span>
          <div class="cover-field">
            <div class="cover-preview"><img id="cover-preview-img" alt="Pratinjau cover" src="${esc(app.coverSrc({ cover }))}"></div>
            <div class="cover-controls">
              <input id="f-cover" type="text" list="cover-options" placeholder="assets/img/covers/nama-file.jpg" autocomplete="off" spellcheck="false" aria-label="Path gambar cover">
              <datalist id="cover-options">${knownCovers.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>
              <button class="btn btn-sm" type="button" id="cover-upload-btn">Unggah gambar…</button>
              <input id="f-cover-file" type="file" accept="image/*" hidden>
              <p class="field-hint" id="cover-hint"></p>
            </div>
          </div>
        </div>
        <div class="field">
          <label for="f-synopsis">Sinopsis</label>
          <textarea id="f-synopsis" rows="6">${esc(data.synopsis)}</textarea>
          <p class="field-hint">Pisahkan paragraf dengan satu baris kosong.</p>
        </div>
        <p class="form-error" id="form-error" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-action="modal-close">Batal</button>
          <button type="submit" class="btn btn-primary">${editing ? "Simpan perubahan" : "Tambah cerita"}</button>
        </div>
      </form>`);

    const $ = (sel) => card.querySelector(sel);
    const titleInput = $("#f-title");
    const slugInput = $("#f-id");
    const coverInput = $("#f-cover");
    const coverHint = $("#cover-hint");
    const preview = $("#cover-preview-img");
    const errorBox = $("#form-error");

    function syncCover() {
      const isData = cover.startsWith("data:");
      coverInput.value = isData ? "" : cover;
      coverInput.placeholder = isData ? "Gambar baru terunggah" : "assets/img/covers/nama-file.jpg";
      coverHint.textContent = isData
        ? "Gambar baru dipakai untuk pratinjau. Saat Publikasi, file cover ikut diunduh untuk disalin ke assets/img/covers/."
        : "Isi path gambar yang sudah ada di project, atau unggah gambar baru.";
      preview.src = app.coverSrc({ cover });
    }
    syncCover();

    titleInput.addEventListener("input", () => {
      if (!slugTouched) slugInput.value = slugify(titleInput.value);
      titleInput.removeAttribute("aria-invalid");
    });
    slugInput.addEventListener("input", () => { slugTouched = true; slugInput.removeAttribute("aria-invalid"); });
    coverInput.addEventListener("input", () => { cover = coverInput.value.trim(); preview.src = app.coverSrc({ cover }); });
    $("#cover-upload-btn").addEventListener("click", () => $("#f-cover-file").click());
    $("#f-cover-file").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        cover = await fileToCoverDataURL(file);
        syncCover();
      } catch (error) {
        errorBox.textContent = error.message;
      }
      event.target.value = "";
    });

    $("#story-form").addEventListener("submit", (event) => {
      event.preventDefault();
      errorBox.textContent = "";
      const title = titleInput.value.trim();
      const slug = slugInput.value.trim();
      const author = $("#f-author").value.trim() || DEFAULT_AUTHOR;
      const status = $("#f-status").value;
      const synopsis = $("#f-synopsis").value.replace(/\r\n?/g, "\n").trim();

      if (!title) { titleInput.setAttribute("aria-invalid", "true"); titleInput.focus(); errorBox.textContent = "Judul cerita wajib diisi."; return; }
      if (!editing) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) { slugInput.setAttribute("aria-invalid", "true"); slugInput.focus(); errorBox.textContent = "Slug hanya boleh huruf kecil, angka, dan tanda hubung (contoh: judul-cerita)."; return; }
        if (library.some((n) => n.id === slug)) { slugInput.setAttribute("aria-invalid", "true"); slugInput.focus(); errorBox.textContent = "Slug sudah dipakai cerita lain."; return; }
      }

      if (editing) {
        editing.title = title;
        editing.author = author;
        editing.cover = cover;
        editing.status = status;
        editing.synopsis = synopsis;
      } else {
        library.push({ id: slug, title, author, cover, status, synopsis, chapters: [] });
      }
      commit(editing ? "Cerita diperbarui." : "Cerita ditambahkan.");
      closeModal();
      if (!editing) go(storyHash(slug)); else render(true);
    });
  }

  async function deleteStory(id) {
    const novel = findNovel(id);
    if (!novel) return;
    const ok = await confirmDialog({
      title: "Hapus cerita?",
      message: `“${esc(novel.title)}” beserta ${novel.chapters.length} chapter-nya akan dihapus dari draft. Perubahan ini baru tampil di situs setelah kamu Publikasi.`,
      confirmLabel: "Hapus cerita",
      danger: true
    });
    if (!ok) return;
    setLibrary(library.filter((n) => n.id !== id));
    commit("Cerita dihapus.");
    if (parseRoute().view === "stories") render(); else go("#/");
  }

  /* ---------------------------------------------------------------
     Tampilan: satu cerita & daftar chapter
  --------------------------------------------------------------- */
  function renderStory(novel) {
    const chapters = novel.chapters;
    view.innerHTML = `
      <a class="back-link" href="#/">← Semua cerita</a>
      <section class="story-head">
        <div class="row-cover"><img src="${esc(app.coverSrc(novel))}" alt="Sampul ${esc(novel.title)}"></div>
        <div>
          <h1>${esc(novel.title)}</h1>
          <p class="row-meta">
            <span class="${statusClass(novel.status)}">${esc(novel.status)}</span>
            <span>${esc(novel.author)}</span>
            <span>${chapters.length} chapter</span>
            <span class="slug">${esc(novel.id)}</span>
          </p>
          <div class="row-actions">
            <button class="btn btn-sm" type="button" data-action="story-edit" data-id="${esc(novel.id)}">Edit cerita</button>
            <a class="btn btn-sm btn-ghost" href="${app.novelURL(novel.id)}" target="_blank" rel="noopener">Lihat di situs ↗</a>
            <button class="btn btn-sm btn-danger" type="button" data-action="story-delete" data-id="${esc(novel.id)}">Hapus cerita</button>
          </div>
        </div>
      </section>
      <div class="section-bar">
        <h2>Daftar chapter</h2>
        <div class="bar-actions">
          ${chapters.length > 1 ? `<button class="btn btn-sm" type="button" data-action="renumber" data-id="${esc(novel.id)}">Rapikan nomor</button>` : ""}
          <a class="btn btn-sm btn-primary" href="${chapterHash(novel.id, NEW_CHAPTER)}">+ Tambah chapter</a>
        </div>
      </div>
      ${chapters.length > 1 ? `<p class="field-hint drag-hint">Tahan dan seret ikon <span aria-hidden="true">⋮⋮</span> untuk mengubah urutan chapter. Dengan keyboard: fokus ke ikon itu lalu tekan panah atas/bawah.</p>` : ""}
      <div class="chapter-admin-list">
        ${chapters.length ? chapters.map((chapter) => `
          <div class="chapter-admin-row" data-id="${esc(chapter.id)}">
            <button class="drag-handle" type="button" data-id="${esc(chapter.id)}" aria-label="Geser chapter ${esc(chapter.title)}. Seret, atau tekan panah atas dan bawah." title="Seret untuk mengubah urutan"${chapters.length < 2 ? " disabled" : ""}>
              <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="7" cy="5" r="1.6"/><circle cx="13" cy="5" r="1.6"/><circle cx="7" cy="10" r="1.6"/><circle cx="13" cy="10" r="1.6"/><circle cx="7" cy="15" r="1.6"/><circle cx="13" cy="15" r="1.6"/></svg>
            </button>
            <span class="num">${esc(String(chapter.number).padStart(2, "0"))}</span>
            <div class="ttl">
              <a href="${chapterHash(novel.id, chapter.id)}">${esc(chapter.title)}</a>
              <small>${nf.format(chapterWords(chapter))} kata</small>
            </div>
            <div class="row-actions">
              <a class="btn btn-sm" href="${chapterHash(novel.id, chapter.id)}">Edit</a>
              <a class="btn btn-sm btn-ghost" href="${app.chapterURL(novel.id, chapter.id)}" target="_blank" rel="noopener">Lihat ↗</a>
              <button class="btn btn-sm btn-danger" type="button" data-action="chapter-delete" data-novel="${esc(novel.id)}" data-id="${esc(chapter.id)}">Hapus</button>
            </div>
          </div>`).join("") : `<div class="empty-state" style="margin-top:18px"><span class="empty-icon">✎</span><h2>Belum ada chapter</h2><p>Klik “Tambah chapter” untuk menulis chapter pertama.</p></div>`}
      </div>`;
    initChapterDrag(novel);
    if (pendingFocusId) {
      const handle = view.querySelector(`.drag-handle[data-id="${CSS.escape(pendingFocusId)}"]`);
      pendingFocusId = null;
      if (handle) handle.focus({ preventScroll: true });
    }
  }

  // Nomor mengikuti posisi: chapter yang dipindah mengambil nomor posisi barunya (celah/prolog 0 tetap terjaga).
  function reorderChapters(novel, from, to) {
    if (from === to || from < 0 || to < 0 || from >= novel.chapters.length || to >= novel.chapters.length) return false;
    const numbers = novel.chapters.map((c) => c.number).sort((a, b) => a - b);
    const [moved] = novel.chapters.splice(from, 1);
    novel.chapters.splice(to, 0, moved);
    novel.chapters.forEach((chapter, index) => { chapter.number = numbers[index]; });
    return true;
  }

  let pendingFocusId = null;

  function initChapterDrag(novel) {
    const list = document.querySelector(".chapter-admin-list");
    if (!list || novel.chapters.length < 2) return;

    // Keyboard: panah atas/bawah pada ikon seret.
    list.addEventListener("keydown", (event) => {
      const handle = event.target.closest(".drag-handle");
      if (!handle || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      const from = novel.chapters.findIndex((c) => c.id === handle.dataset.id);
      if (reorderChapters(novel, from, from + (event.key === "ArrowUp" ? -1 : 1))) {
        pendingFocusId = handle.dataset.id;
        commit();
        render(true);
      }
    });

    // Mouse, sentuhan, dan pena lewat Pointer Events.
    list.addEventListener("pointerdown", (event) => {
      const handle = event.target.closest(".drag-handle");
      if (!handle || handle.disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
      event.preventDefault();
      const rows = Array.from(list.querySelectorAll(".chapter-admin-row"));
      const row = handle.closest(".chapter-admin-row");
      const from = rows.indexOf(row);
      const startY = event.clientY;
      const startScroll = window.scrollY;
      const heights = rows.map((r) => r.offsetHeight);
      const mids = rows.map((r, i) => r.getBoundingClientRect().top + window.scrollY + heights[i] / 2);
      let to = from;
      let lastY = startY;
      let raf = 0;

      try { handle.setPointerCapture(event.pointerId); } catch (error) { /* abaikan */ }
      row.classList.add("is-dragging");
      document.body.classList.add("is-dragging-chapter");
      rows.forEach((r) => { if (r !== row) r.classList.add("is-shifting"); });

      function update() {
        const dy = lastY - startY + (window.scrollY - startScroll);
        row.style.transform = `translateY(${dy}px)`;
        const center = mids[from] + dy;
        let best = 0;
        let bestDistance = Infinity;
        mids.forEach((mid, i) => {
          const distance = Math.abs(center - mid);
          if (distance < bestDistance) { bestDistance = distance; best = i; }
        });
        to = best;
        rows.forEach((r, i) => {
          if (r === row) return;
          let shift = 0;
          if (from < to && i > from && i <= to) shift = -heights[from];
          else if (from > to && i < from && i >= to) shift = heights[from];
          r.style.transform = shift ? `translateY(${shift}px)` : "";
        });
      }

      // Gulir otomatis saat menyeret dekat tepi layar.
      function autoscroll() {
        const top = 90;
        const bottom = window.innerHeight - 70;
        let speed = 0;
        if (lastY < top) speed = -Math.ceil((top - lastY) / 5);
        else if (lastY > bottom) speed = Math.ceil((lastY - bottom) / 5);
        if (speed) { window.scrollBy(0, speed); update(); }
        raf = window.requestAnimationFrame(autoscroll);
      }
      raf = window.requestAnimationFrame(autoscroll);

      const onMove = (e) => { lastY = e.clientY; update(); };
      const onKey = (e) => { if (e.key === "Escape") finish(false); };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);

      function finish(apply) {
        window.cancelAnimationFrame(raf);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        document.removeEventListener("keydown", onKey, true);
        try { handle.releasePointerCapture(event.pointerId); } catch (error) { /* abaikan */ }
        rows.forEach((r) => { r.classList.remove("is-dragging", "is-shifting"); r.style.transform = ""; });
        document.body.classList.remove("is-dragging-chapter");
        if (apply && reorderChapters(novel, from, to)) {
          pendingFocusId = handle.dataset.id;
          commit("Urutan chapter diperbarui.");
          render(true);
        }
      }

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onCancel);
      document.addEventListener("keydown", onKey, true);
    });
  }

  async function deleteChapter(novelId, chapterId) {
    const novel = findNovel(novelId);
    const chapter = novel && novel.chapters.find((c) => c.id === chapterId);
    if (!chapter) return;
    const ok = await confirmDialog({
      title: "Hapus chapter?",
      message: `Chapter ${chapter.number}: “${esc(chapter.title)}” akan dihapus dari draft. Perubahan ini baru tampil di situs setelah kamu Publikasi.`,
      confirmLabel: "Hapus chapter",
      danger: true
    });
    if (!ok) return;
    novel.chapters = novel.chapters.filter((c) => c.id !== chapterId);
    editorDirty = false;
    commit("Chapter dihapus.");
    if (parseRoute().view === "chapter") go(storyHash(novelId)); else render();
  }

  function renumber(novelId) {
    const novel = findNovel(novelId);
    if (!novel) return;
    novel.chapters.forEach((chapter, index) => { chapter.number = index + 1; });
    commit("Nomor chapter dirapikan (1 sampai " + novel.chapters.length + ").");
    render(true);
  }

  /* ---------------------------------------------------------------
     Tampilan: editor chapter
  --------------------------------------------------------------- */
  /* --- Konversi blok <-> DOM editor --- */
  const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI", "UL", "OL", "SECTION", "ARTICLE", "PRE"]);

  function figureHTML(block) {
    return `<figure class="ed-figure" contenteditable="false" data-alt="${esc(block.alt || "")}">` +
      `<img src="${esc(block.src || "")}" alt="${esc(block.alt || "")}" draggable="false">` +
      `<figcaption contenteditable="true" data-placeholder="Tambahkan keterangan gambar (opsional)">${esc(block.caption || "")}</figcaption>` +
      `<div class="ed-figure-tools" contenteditable="false">` +
      `<button type="button" data-fig="up" aria-label="Pindah gambar ke atas" title="Pindah ke atas">↑</button>` +
      `<button type="button" data-fig="down" aria-label="Pindah gambar ke bawah" title="Pindah ke bawah">↓</button>` +
      `<button type="button" data-fig="remove" aria-label="Hapus gambar" title="Hapus gambar">✕</button></div></figure>`;
  }

  function figureNode(block) {
    const template = document.createElement("template");
    template.innerHTML = figureHTML(block);
    return template.content.firstElementChild;
  }

  function blocksToEditorHTML(blocks) {
    const html = (blocks || [])
      .filter((block) => block.type === "image" || block.html || String(block.text || "").trim())
      .map((block) => {
        if (block.type === "image") return figureHTML(block);
        const style = block.align === "center" || block.align === "right" ? ` style="text-align:${block.align}"` : "";
        const inner = block.html ? app.sanitizeInline(block.html) : esc(block.text).replace(/\n/g, "<br>");
        return `<p${style}>${inner}</p>`;
      }).join("");
    return html || "<p><br></p>";
  }

  function editorToBlocks(root) {
    const blocks = [];
    const alignOf = (el, inherited) => {
      const raw = String((el.style && el.style.textAlign) || el.getAttribute("align") || "").toLowerCase();
      return raw === "center" || raw === "right" || raw === "left" ? raw : inherited;
    };

    function flush(nodes, align) {
      const copy = nodes.slice();
      nodes.length = 0;
      if (!copy.length) return;
      const box = document.createElement("div");
      copy.forEach((node) => box.appendChild(node.cloneNode(true)));
      let html = app.sanitizeInline(box.innerHTML).replace(/&nbsp;/g, " ").replace(/^(\s*<br>)+|(<br>\s*)+$/g, "");
      const text = app.plainFromHTML(html).replace(/\u00a0/g, " ").trim();
      if (!text) return;
      const block = { type: "paragraph", text };
      if (/<(strong|em|a)[\s>]/.test(html)) block.html = html;
      if (align === "center" || align === "right") block.align = align;
      blocks.push(block);
    }

    function walk(container, inherited) {
      const align = container === root ? inherited : alignOf(container, inherited);
      const pending = [];
      Array.from(container.childNodes).forEach((node) => {
        if (node.nodeType === 1 && node.matches("figure.ed-figure")) {
          flush(pending, align);
          const img = node.querySelector("img");
          const caption = node.querySelector("figcaption");
          const src = img ? img.getAttribute("src") : "";
          if (src) {
            const captionText = caption ? caption.textContent.replace(/\s+/g, " ").trim() : "";
            blocks.push({ type: "image", src, alt: node.getAttribute("data-alt") || captionText || "Ilustrasi cerita", caption: captionText });
          }
        } else if (node.nodeType === 1 && (BLOCK_TAGS.has(node.tagName) || node.querySelector("figure.ed-figure"))) {
          flush(pending, align);
          walk(node, align);
        } else {
          pending.push(node);
        }
      });
      flush(pending, align);
    }

    walk(root, "left");
    return blocks;
  }

  /* --- Editor chapter (WYSIWYG) --- */
  let activeEditor = null;
  document.addEventListener("selectionchange", () => { if (activeEditor) activeEditor.onSelection(); });

  const ICONS = {
    left: '<path d="M3 5h14M3 9h9M3 13h14M3 17h9"/>',
    center: '<path d="M3 5h14M5.5 9h9M3 13h14M5.5 17h9"/>',
    right: '<path d="M3 5h14M8 9h9M3 13h14M8 17h9"/>',
    link: '<path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5l-1 1"/><path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1"/>',
    image: '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><circle cx="7" cy="8" r="1.3"/><path d="M3 15l4.5-4.5 3 3 2-2L17 16"/>'
  };
  const svgIcon = (name) => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  function normalizeUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return /^(https?:|mailto:)/i.test(raw) ? raw : "";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return "mailto:" + raw;
    return /\s/.test(raw) ? "" : "https://" + raw;
  }

  function renderChapterEditor(novel, chapterId) {
    const isNew = chapterId === NEW_CHAPTER;
    const existing = isNew ? null : novel.chapters.find((c) => c.id === chapterId);
    if (!isNew && !existing) { renderNotFound("Chapter tidak ditemukan.", storyHash(novel.id), "Kembali ke cerita"); return; }

    const nextNumber = novel.chapters.reduce((max, c) => Math.max(max, Number(c.number) || 0), 0) + 1;
    const initial = { title: existing ? existing.title : "", number: existing ? existing.number : nextNumber };

    view.innerHTML = `
      <a class="back-link" href="${storyHash(novel.id)}" id="editor-back">← ${esc(novel.title)}</a>
      <section class="editor-head">
        <p class="eyebrow">${isNew ? "CHAPTER BARU" : "EDIT CHAPTER"}</p>
        <h1>${isNew ? "Tambah chapter" : esc(existing.title)}</h1>
      </section>
      <form id="chapter-form" novalidate>
        <div class="editor-meta">
          <div class="field">
            <label for="c-number">Nomor</label>
            <input id="c-number" type="number" min="0" step="1" value="${esc(initial.number)}" inputmode="numeric">
          </div>
          <div class="field">
            <label for="c-title">Judul chapter</label>
            <input id="c-title" type="text" maxlength="160" value="${esc(initial.title)}" autocomplete="off" placeholder="Contoh: Pagi yang Berbeda">
          </div>
        </div>
        <div class="rte-toolbar" id="rte-toolbar" role="toolbar" aria-label="Format teks">
          <button type="button" class="rte-btn" data-cmd="bold" aria-pressed="false" aria-label="Tebal" title="Tebal (Ctrl+B)"><b>B</b></button>
          <button type="button" class="rte-btn" data-cmd="italic" aria-pressed="false" aria-label="Miring" title="Miring (Ctrl+I)"><i>I</i></button>
          <span class="rte-sep" aria-hidden="true"></span>
          <button type="button" class="rte-btn" data-cmd="justifyLeft" aria-pressed="false" aria-label="Rata kiri" title="Rata kiri">${svgIcon("left")}</button>
          <button type="button" class="rte-btn" data-cmd="justifyCenter" aria-pressed="false" aria-label="Rata tengah" title="Rata tengah">${svgIcon("center")}</button>
          <button type="button" class="rte-btn" data-cmd="justifyRight" aria-pressed="false" aria-label="Rata kanan" title="Rata kanan">${svgIcon("right")}</button>
          <span class="rte-sep" aria-hidden="true"></span>
          <button type="button" class="rte-btn" data-cmd="link" aria-pressed="false" aria-label="Sisipkan tautan" title="Tautan (Ctrl+K)">${svgIcon("link")}</button>
          <button type="button" class="rte-btn" data-cmd="image" aria-label="Sisipkan gambar" title="Sisipkan gambar dari komputer">${svgIcon("image")}</button>
          <input type="file" id="rte-file" accept="image/*" multiple hidden>
        </div>
        <div class="rte-editor is-empty" id="rte" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Isi chapter" spellcheck="true" lang="id"></div>
        <div class="editor-foot">
          <p class="editor-hint">Tempel teks langsung (tiap baris menjadi satu paragraf). Gambar bisa diunggah lewat tombol gambar, ditempel (Ctrl+V), atau diseret ke area tulis. Tekan <strong>Ctrl/⌘ + S</strong> untuk menyimpan.</p>
          <span class="counter" id="c-counter" aria-live="off"></span>
        </div>
        <p class="form-error" id="c-error" role="alert" style="margin-top:12px"></p>
        <div class="editor-actions">
          ${isNew ? "" : `<button class="btn btn-danger push-left" type="button" data-action="chapter-delete" data-novel="${esc(novel.id)}" data-id="${esc(existing.id)}">Hapus chapter</button>`}
          <a class="btn" href="${storyHash(novel.id)}">Batal</a>
          <button class="btn btn-primary" type="submit" id="c-save">Simpan chapter</button>
        </div>
      </form>`;

    const form = document.getElementById("chapter-form");
    const numberInput = document.getElementById("c-number");
    const titleInput = document.getElementById("c-title");
    const editor = document.getElementById("rte");
    const toolbar = document.getElementById("rte-toolbar");
    const fileInput = document.getElementById("rte-file");
    const counter = document.getElementById("c-counter");
    const errorBox = document.getElementById("c-error");
    let savedRange = null;
    let counterTimer = 0;

    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (error) { /* abaikan */ }

    editor.innerHTML = blocksToEditorHTML(existing ? existing.blocks : []);
    ensureTrailingParagraph();
    const initialHTML = editor.innerHTML;

    /* -- util -- */
    function ensureTrailingParagraph() {
      const last = editor.lastElementChild;
      if (!last || last.matches("figure.ed-figure")) {
        const paragraph = document.createElement("p");
        paragraph.innerHTML = "<br>";
        editor.appendChild(paragraph);
      }
    }
    function updateEmpty() {
      editor.classList.toggle("is-empty", !editor.querySelector("figure.ed-figure") && !editor.textContent.trim());
    }
    function placeCaretAtStart(node) {
      const range = document.createRange();
      range.selectNodeContents(node);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      savedRange = range.cloneRange();
    }
    function saveSelection() {
      const selection = window.getSelection();
      if (!selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) savedRange = range.cloneRange();
    }
    function restoreSelection() {
      editor.focus({ preventScroll: true });
      if (!savedRange) return;
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }
    function currentAnchor() {
      const range = savedRange;
      if (!range) return null;
      const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const anchor = node && node.closest("a");
      return anchor && editor.contains(anchor) ? anchor : null;
    }

    function updateCounter() {
      const blocks = editorToBlocks(editor);
      const words = blocks.reduce((sum, b) => sum + (b.type === "image" ? 0 : wordCount(b.text)), 0);
      const paragraphs = blocks.filter((b) => b.type !== "image").length;
      const images = blocks.length - paragraphs;
      counter.textContent = `${nf.format(words)} kata · ${nf.format(paragraphs)} paragraf${images ? ` · ${images} gambar` : ""}`;
    }
    function scheduleCounter() {
      window.clearTimeout(counterTimer);
      counterTimer = window.setTimeout(updateCounter, 180);
    }
    function markDirty() {
      editorDirty = numberInput.value !== String(initial.number) || titleInput.value !== initial.title || editor.innerHTML !== initialHTML;
    }
    function afterChange() {
      saveSelection();
      updateEmpty();
      updateToolbar();
      markDirty();
      scheduleCounter();
    }

    function updateToolbar() {
      toolbar.querySelectorAll("[data-cmd]").forEach((button) => {
        const cmd = button.dataset.cmd;
        if (!["bold", "italic", "justifyLeft", "justifyCenter", "justifyRight", "link"].includes(cmd)) return;
        let on = false;
        if (cmd === "link") on = Boolean(currentAnchor());
        else { try { on = document.queryCommandState(cmd); } catch (error) { on = false; } }
        button.setAttribute("aria-pressed", String(on));
      });
    }

    /* -- perintah toolbar -- */
    function runCommand(cmd) {
      restoreSelection();
      try { document.execCommand("styleWithCSS", false, cmd.indexOf("justify") === 0); } catch (error) { /* abaikan */ }
      document.execCommand(cmd);
      afterChange();
    }

    function openLinkDialog() {
      saveSelection();
      const anchor = currentAnchor();
      const selected = savedRange ? savedRange.toString() : "";
      const card = openModal(`
        <form id="link-form" novalidate>
          <h2 id="modal-title">${anchor ? "Ubah tautan" : "Sisipkan tautan"}</h2>
          <p class="modal-lead">${selected && !anchor ? "Teks yang kamu pilih akan dijadikan tautan." : "Isi teks dan alamat tujuan."}</p>
          <div class="field"><label for="l-text">Teks tautan</label><input id="l-text" type="text" value="${esc(anchor ? anchor.textContent : selected)}" autocomplete="off"></div>
          <div class="field"><label for="l-url">Alamat (URL)</label><input id="l-url" type="text" value="${esc(anchor ? anchor.getAttribute("href") : "")}" placeholder="https://contoh.com atau email@contoh.com" autocomplete="off" spellcheck="false" data-autofocus></div>
          <p class="form-error" id="l-error" role="alert"></p>
          <div class="modal-actions">
            ${anchor ? `<button type="button" class="btn btn-danger push-left" id="l-remove">Hapus tautan</button>` : ""}
            <button type="button" class="btn" data-action="modal-close">Batal</button>
            <button type="submit" class="btn btn-primary">Terapkan</button>
          </div>
        </form>`, "small");
      const textInput = card.querySelector("#l-text");
      const urlInput = card.querySelector("#l-url");
      card.querySelector("#link-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const url = normalizeUrl(urlInput.value);
        const text = textInput.value.trim();
        if (!url) { urlInput.setAttribute("aria-invalid", "true"); urlInput.focus(); card.querySelector("#l-error").textContent = "Masukkan alamat http(s) atau email yang valid."; return; }
        if (!anchor && !selected && !text) { textInput.setAttribute("aria-invalid", "true"); textInput.focus(); card.querySelector("#l-error").textContent = "Isi teks tautan."; return; }
        closeModal();
        restoreSelection();
        if (anchor) {
          anchor.setAttribute("href", url);
          if (text && text !== anchor.textContent) anchor.textContent = text;
        } else if (selected && (!text || text === selected)) {
          document.execCommand("createLink", false, url);
        } else {
          document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(text || url)}</a>`);
        }
        afterChange();
      });
      const remove = card.querySelector("#l-remove");
      if (remove) remove.addEventListener("click", () => {
        closeModal();
        restoreSelection();
        anchor.replaceWith(...Array.from(anchor.childNodes));
        afterChange();
      });
    }

    /* -- gambar -- */
    async function insertImages(files) {
      const figures = [];
      for (const file of files) {
        try { figures.push(figureNode({ src: await fileToChapterImage(file), alt: "", caption: "" })); }
        catch (error) { toast(error.message, "error"); }
      }
      if (!figures.length) return;
      let anchor = null;
      if (savedRange && editor.contains(savedRange.startContainer)) {
        anchor = savedRange.startContainer;
        while (anchor && anchor.parentNode !== editor) anchor = anchor.parentNode;
      }
      figures.forEach((figure) => {
        if (anchor && anchor.parentNode === editor) {
          const empty = anchor.nodeType === 1 && anchor.tagName === "P" && !anchor.textContent.trim() && !anchor.querySelector("img, figure");
          if (empty) { anchor.replaceWith(figure); } else { anchor.after(figure); }
          anchor = figure;
        } else {
          editor.appendChild(figure);
          anchor = figure;
        }
      });
      const lastFigure = figures[figures.length - 1];
      if (!lastFigure.nextElementSibling || lastFigure.nextElementSibling.matches("figure.ed-figure")) {
        const paragraph = document.createElement("p");
        paragraph.innerHTML = "<br>";
        lastFigure.after(paragraph);
      }
      ensureTrailingParagraph();
      editor.focus({ preventScroll: true });
      placeCaretAtStart(lastFigure.nextElementSibling);
      lastFigure.scrollIntoView({ block: "nearest", behavior: "smooth" });
      afterChange();
      const usage = store.usage();
      if (usage / QUOTA_CHARS > 0.7) toast("Penyimpanan draft browser hampir penuh. Publikasikan ke GitHub atau unduh cadangan.", "error");
    }

    /* -- event -- */
    activeEditor = { onSelection() { if (document.activeElement === editor || editor.contains(window.getSelection().anchorNode)) { saveSelection(); updateToolbar(); } } };

    toolbar.addEventListener("mousedown", (event) => { if (event.target.closest("button")) event.preventDefault(); });
    toolbar.addEventListener("click", (event) => {
      const button = event.target.closest("[data-cmd]");
      if (!button) return;
      const cmd = button.dataset.cmd;
      if (cmd === "link") openLinkDialog();
      else if (cmd === "image") { saveSelection(); fileInput.click(); }
      else runCommand(cmd);
    });
    fileInput.addEventListener("change", async () => {
      const files = Array.from(fileInput.files);
      fileInput.value = "";
      await insertImages(files);
    });

    editor.addEventListener("input", () => {
      if (!editor.firstChild || (editor.childNodes.length === 1 && editor.firstChild.nodeName === "BR")) {
        editor.innerHTML = "<p><br></p>";
        placeCaretAtStart(editor.firstChild);
      }
      afterChange();
    });
    editor.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openLinkDialog(); return; }
      if (event.key === "Enter" && event.target.closest && event.target.closest("figcaption")) event.preventDefault();
    });
    editor.addEventListener("mousedown", (event) => { if (event.target.closest(".ed-figure-tools")) event.preventDefault(); });
    editor.addEventListener("click", (event) => {
      const tool = event.target.closest("[data-fig]");
      if (!tool) return;
      const figure = tool.closest("figure.ed-figure");
      if (tool.dataset.fig === "up" && figure.previousElementSibling) figure.previousElementSibling.before(figure);
      else if (tool.dataset.fig === "down" && figure.nextElementSibling) figure.nextElementSibling.after(figure);
      else if (tool.dataset.fig === "remove") figure.remove();
      ensureTrailingParagraph();
      afterChange();
    });
    editor.addEventListener("paste", (event) => {
      const data = event.clipboardData;
      if (!data) return;
      const images = Array.from(data.files || []).filter((file) => /^image\//.test(file.type));
      event.preventDefault();
      if (images.length) { saveSelection(); insertImages(images); return; }
      const text = (data.getData("text/plain") || "").replace(/\r\n?/g, "\n");
      if (event.target.closest && event.target.closest("figcaption")) { document.execCommand("insertText", false, text.replace(/\s*\n\s*/g, " ").trim()); return; }
      const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
      if (lines.length <= 1) document.execCommand("insertText", false, lines[0] || "");
      else document.execCommand("insertHTML", false, lines.map((line) => `<p>${esc(line)}</p>`).join(""));
    });
    editor.addEventListener("dragover", (event) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files")) event.preventDefault();
    });
    editor.addEventListener("drop", (event) => {
      const images = Array.from((event.dataTransfer && event.dataTransfer.files) || []).filter((file) => /^image\//.test(file.type));
      if (!images.length) return;
      event.preventDefault();
      let range = null;
      if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(event.clientX, event.clientY);
      else if (document.caretPositionFromPoint) {
        const position = document.caretPositionFromPoint(event.clientX, event.clientY);
        if (position) { range = document.createRange(); range.setStart(position.offsetNode, position.offset); range.collapse(true); }
      }
      if (range && editor.contains(range.startContainer)) savedRange = range;
      insertImages(images);
    });

    [numberInput, titleInput].forEach((el) => el.addEventListener("input", () => { el.removeAttribute("aria-invalid"); errorBox.textContent = ""; markDirty(); }));

    function save() {
      errorBox.textContent = "";
      const title = titleInput.value.trim();
      const number = Number(numberInput.value);
      if (!title) { titleInput.setAttribute("aria-invalid", "true"); titleInput.focus(); errorBox.textContent = "Judul chapter wajib diisi."; return; }
      if (numberInput.value === "" || !Number.isInteger(number) || number < 0) { numberInput.setAttribute("aria-invalid", "true"); numberInput.focus(); errorBox.textContent = "Nomor chapter harus bilangan bulat 0 atau lebih."; return; }
      if (novel.chapters.some((c) => c !== existing && Number(c.number) === number)) { numberInput.setAttribute("aria-invalid", "true"); numberInput.focus(); errorBox.textContent = `Nomor ${number} sudah dipakai chapter lain.`; return; }

      const blocks = editorToBlocks(editor);
      if (existing) {
        existing.title = title;
        existing.number = number;
        existing.blocks = blocks;
      } else {
        const id = uniqueSlug(slugify(title) || `chapter-${number}`, novel.chapters.map((c) => c.id));
        novel.chapters.push({ id, number, title, published: "", blocks });
      }
      novel.chapters.sort((x, y) => x.number - y.number);
      editorDirty = false;
      commit(existing ? "Chapter disimpan." : "Chapter ditambahkan.");
      go(storyHash(novel.id));
    }

    form.addEventListener("submit", (event) => { event.preventDefault(); save(); });
    form.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
    });

    updateEmpty();
    updateCounter();
    updateToolbar();
    if (isNew) window.setTimeout(() => titleInput.focus(), 0);
  }

  function renderNotFound(message, href, label) {
    view.innerHTML = `<div class="not-found"><p class="eyebrow">TIDAK DITEMUKAN</p><h1>${esc(message)}</h1><a class="button button-primary" href="${esc(href)}">${esc(label)}</a></div>`;
  }

  /* ---------------------------------------------------------------
     Koneksi GitHub: kirim data.js (dan cover baru) sebagai satu commit
     Memakai GitHub REST API langsung dari browser, tanpa server. Token disimpan hanya di browser admin.
  --------------------------------------------------------------- */
  const GH_KEY = "ren-sensei-github";
  const GH_TOKEN_KEY = "ren-sensei-github-token";
  const GH_DEFAULTS = { owner: "rensensei7", repo: "rensensei", branch: "main", path: "assets/js/data.js" };

  function ghConfig() {
    let cfg = {};
    try { cfg = JSON.parse(localStorage.getItem(GH_KEY) || "{}") || {}; } catch (error) { cfg = {}; }
    let token = "";
    try { token = localStorage.getItem(GH_TOKEN_KEY) || sessionStorage.getItem(GH_TOKEN_KEY) || ""; } catch (error) { token = ""; }
    return {
      owner: cfg.owner || "", repo: cfg.repo || "", branch: cfg.branch || GH_DEFAULTS.branch,
      path: cfg.path || GH_DEFAULTS.path, auto: Boolean(cfg.auto), remember: Boolean(cfg.remember), token
    };
  }
  const ghReady = (cfg) => Boolean(cfg.owner && cfg.repo && cfg.token);

  function ghStore(cfg) {
    try {
      localStorage.setItem(GH_KEY, JSON.stringify({ owner: cfg.owner, repo: cfg.repo, branch: cfg.branch, path: cfg.path, auto: cfg.auto, remember: cfg.remember }));
      localStorage.removeItem(GH_TOKEN_KEY);
      sessionStorage.removeItem(GH_TOKEN_KEY);
      if (cfg.token) (cfg.remember ? localStorage : sessionStorage).setItem(GH_TOKEN_KEY, cfg.token);
      return true;
    } catch (error) { return false; }
  }

  function ghForget() {
    try { localStorage.removeItem(GH_KEY); localStorage.removeItem(GH_TOKEN_KEY); sessionStorage.removeItem(GH_TOKEN_KEY); } catch (error) { /* abaikan */ }
  }

  function ghMessage(error) {
    if (!error) return "Terjadi kesalahan.";
    if (error.code === "conflict") return "data.js di GitHub berubah sejak kamu mulai bekerja.";
    if (error.status === 401) return "Token ditolak (salah atau kedaluwarsa).";
    if (error.status === 403) return "Token tidak punya izin menulis. Beri izin Contents: Read and write pada repo ini.";
    if (error.status === 404) return "Repo, cabang, atau file tidak ditemukan, atau token tidak punya akses ke repo ini.";
    if (error.status === 409 || error.status === 422) return "Cabang berubah saat dikirim. Coba lagi.";
    if (error instanceof TypeError) return "Tidak bisa terhubung ke GitHub. Periksa koneksi internet.";
    return error.message || "Terjadi kesalahan.";
  }

  async function gh(cfg, endpoint, options) {
    const opts = options || {};
    const headers = {
      Accept: opts.accept || "application/vnd.github+json",
      Authorization: `Bearer ${cfg.token}`,
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (opts.body) headers["Content-Type"] = "application/json";
    const response = await fetch("https://api.github.com" + endpoint, {
      method: opts.method || "GET", headers, cache: "no-store", body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (opts.raw && response.ok) return response.text();
    let data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      const err = new Error((data && data.message) || `HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }
    return data;
  }

  const ghRepoPath = (cfg) => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  const ghBranchPath = (cfg) => cfg.branch.split("/").map(encodeURIComponent).join("/");
  const ghFilePath = (cfg) => cfg.path.split("/").map(encodeURIComponent).join("/");

  function fetchRemoteDataText(cfg) {
    return gh(cfg, `${ghRepoPath(cfg)}/contents/${ghFilePath(cfg)}?ref=${encodeURIComponent(cfg.branch)}`, { accept: "application/vnd.github.raw+json", raw: true });
  }

  // Hanya format hasil dashboard (JSON setelah "window.STORY_LIBRARY =") yang bisa dibaca balik.
  function parseDataJS(text) {
    try {
      const start = text.indexOf("[");
      const end = text.lastIndexOf("]");
      if (start < 0 || end < start) return null;
      const parsed = JSON.parse(text.slice(start, end + 1));
      return Array.isArray(parsed) ? parsed : null;
    } catch (error) { return null; }
  }

  async function publishToGitHub(options) {
    const force = Boolean(options && options.force);
    const cfg = ghConfig();
    if (!ghReady(cfg)) throw new Error("GitHub belum terhubung.");
    const { library: out, assets } = store.exportable(library);
    const sig = store.signature(out);

    // Cegah menimpa perubahan dari perangkat lain.
    if (!force) {
      let remoteText = null;
      try { remoteText = await fetchRemoteDataText(cfg); } catch (error) { if (error.status !== 404) throw error; }
      const remote = remoteText ? parseDataJS(remoteText) : null;
      if (remote) {
        const remoteSig = store.signature(remote);
        if (remoteSig === sig) {
          try { localStorage.setItem(LAST_PUB_KEY, sig); } catch (error) { /* abaikan */ }
          return { unchanged: true };
        }
        if (remoteSig !== store.publishedSignature && remoteSig !== lastPublishedSig()) {
          const conflict = new Error("conflict");
          conflict.code = "conflict";
          throw conflict;
        }
      }
    }

    const repo = ghRepoPath(cfg);
    const ref = await gh(cfg, `${repo}/git/ref/heads/${ghBranchPath(cfg)}`);
    const parentSha = ref.object.sha;
    const parent = await gh(cfg, `${repo}/git/commits/${parentSha}`);

    // Folder situs di repo = bagian path sebelum "assets/js/data.js" (kosong bila di akar repo).
    const prefix = cfg.path.replace(/assets\/js\/data\.js$/, "");
    const items = [];
    const dataBlob = await gh(cfg, `${repo}/git/blobs`, { method: "POST", body: { content: buildDataJS(), encoding: "utf-8" } });
    items.push({ path: cfg.path, mode: "100644", type: "blob", sha: dataBlob.sha });
    for (const asset of assets) {
      const blob = await gh(cfg, `${repo}/git/blobs`, { method: "POST", body: { content: asset.dataUrl.split(",")[1], encoding: "base64" } });
      items.push({ path: prefix + asset.path, mode: "100644", type: "blob", sha: blob.sha });
    }
    const tree = await gh(cfg, `${repo}/git/trees`, { method: "POST", body: { base_tree: parent.tree.sha, tree: items } });
    const commit = await gh(cfg, `${repo}/git/commits`, {
      method: "POST",
      body: { message: "Dashboard: perbarui data cerita" + (assets.length ? ` dan ${assets.length} cover` : ""), tree: tree.sha, parents: [parentSha] }
    });
    await gh(cfg, `${repo}/git/refs/heads/${ghBranchPath(cfg)}`, { method: "PATCH", body: { sha: commit.sha, force: false } });

    try { localStorage.setItem(LAST_PUB_KEY, sig); } catch (error) { /* abaikan */ }
    return { commitUrl: `https://github.com/${cfg.owner}/${cfg.repo}/commit/${commit.sha}`, assets: assets.length };
  }

  /* --- Publikasi otomatis (opsional): dikirim 4 detik setelah perubahan terakhir --- */
  let autoTimer = null;
  let publishing = false;
  let publishAgain = false;

  function scheduleAutoPublish() {
    const cfg = ghConfig();
    if (!cfg.auto || !ghReady(cfg)) return;
    window.clearTimeout(autoTimer);
    autoTimer = window.setTimeout(runAutoPublish, 4000);
  }

  async function runAutoPublish() {
    if (publishing) { publishAgain = true; return; }
    if (!isDirty()) return;
    publishing = true;
    try {
      const result = await publishToGitHub();
      if (!result.unchanged) toast("Terkirim ke GitHub. Situs diperbarui dalam 1–2 menit.");
    } catch (error) {
      toast("Publikasi otomatis gagal: " + ghMessage(error) + " Buka Publikasi untuk mencoba lagi.", "error");
    } finally {
      publishing = false;
      updateDraftBar();
      if (publishAgain) { publishAgain = false; scheduleAutoPublish(); }
    }
  }

  async function publishNow(button) {
    if (publishing) return;
    publishing = true;
    const label = button ? button.textContent : "";
    if (button) { button.disabled = true; button.textContent = "Mengirim…"; }
    try {
      let result;
      try {
        result = await publishToGitHub();
      } catch (error) {
        if (error.code !== "conflict") throw error;
        const overwrite = await confirmDialog({
          title: "GitHub punya versi lebih baru",
          message: "<code>data.js</code> di GitHub berubah sejak kamu mulai bekerja (mungkin dari perangkat lain). Menimpa akan menghapus perubahan itu. Kamu juga bisa batal lalu pakai <strong>Muat dari GitHub</strong>.",
          confirmLabel: "Timpa dengan draft ini",
          danger: true
        });
        if (!overwrite) return;
        result = await publishToGitHub({ force: true });
      }
      updateDraftBar();
      if (result.unchanged) toast("GitHub sudah berisi data yang sama.");
      else toast(`Terkirim ke GitHub${result.assets ? ` (+${result.assets} cover)` : ""}. GitHub Pages memperbarui situs dalam 1–2 menit.`);
      if (!modalOverlay.hidden) openPublish();
    } catch (error) {
      toast("Gagal mengirim ke GitHub: " + ghMessage(error), "error");
    } finally {
      publishing = false;
      if (button && document.contains(button)) { button.disabled = false; button.textContent = label; }
    }
  }

  async function pullFromGitHub() {
    const cfg = ghConfig();
    if (!ghReady(cfg)) return;
    try {
      const text = await fetchRemoteDataText(cfg);
      const remote = parseDataJS(text);
      if (!remote) {
        toast("data.js di GitHub masih format bawaan, jadi belum bisa dimuat. Publikasikan sekali dari dashboard, lalu fitur ini aktif.", "error");
        return;
      }
      const imported = validateLibrary(remote);
      const ok = await confirmDialog({
        title: "Muat dari GitHub?",
        message: `GitHub berisi ${imported.length} cerita. Draft di browser ini akan diganti dengan data tersebut.`,
        confirmLabel: "Muat data",
        danger: true
      });
      if (!ok) return;
      setLibrary(imported);
      try { localStorage.setItem(LAST_PUB_KEY, store.signature(store.exportable(library).library)); } catch (error) { /* abaikan */ }
      commit("Data dimuat dari GitHub.");
      closeModal();
      go("#/");
      render();
    } catch (error) {
      toast("Gagal memuat dari GitHub: " + ghMessage(error), "error");
    }
  }

  function openGithubSettings() {
    const cfg = ghConfig();
    const connected = ghReady(cfg);
    const v = (value, fallback) => esc(value || fallback || "");
    const card = openModal(`
      <form id="gh-form" novalidate>
        <h2 id="modal-title">Hubungkan GitHub</h2>
        <p class="modal-lead">Dashboard akan mengirim perubahan langsung ke repo GitHub Pages-mu, jadi tidak perlu mengganti <code>data.js</code> manual.</p>
        <div class="field-row">
          <div class="field"><label for="g-owner">Pemilik (username)</label><input id="g-owner" type="text" value="${v(cfg.owner, GH_DEFAULTS.owner)}" autocomplete="off" spellcheck="false" data-autofocus></div>
          <div class="field"><label for="g-repo">Nama repo</label><input id="g-repo" type="text" value="${v(cfg.repo, GH_DEFAULTS.repo)}" autocomplete="off" spellcheck="false"></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="g-branch">Cabang</label><input id="g-branch" type="text" value="${v(cfg.branch, GH_DEFAULTS.branch)}" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label for="g-path">Path data.js di repo</label><input id="g-path" type="text" value="${v(cfg.path, GH_DEFAULTS.path)}" autocomplete="off" spellcheck="false"></div>
        </div>
        <div class="field">
          <label for="g-token">Personal access token</label>
          <input id="g-token" type="password" value="${esc(cfg.token)}" autocomplete="off" spellcheck="false" placeholder="github_pat_…">
          <p class="field-hint">Buat di GitHub → Settings → Developer settings → Personal access tokens → <strong>Fine-grained tokens</strong>. Pilih <em>Only select repositories</em> (repo ini saja), izin <strong>Contents: Read and write</strong>, dan atur masa berlaku. Token tidak ditulis ke file project.</p>
        </div>
        <label class="check"><input type="checkbox" id="g-remember"${cfg.remember ? " checked" : ""}> Ingat token di browser ini (jika tidak, token hilang saat tab ditutup)</label>
        <label class="check"><input type="checkbox" id="g-auto"${cfg.auto ? " checked" : ""}> Kirim otomatis setiap kali menyimpan perubahan</label>
        <p class="field-hint">Mode otomatis membuat satu commit tiap beberapa detik setelah perubahan terakhir. Cerita atau chapter yang terhapus ikut terkirim, tetapi riwayat commit GitHub bisa dipakai untuk memulihkannya.</p>
        <p class="form-error" id="g-error" role="alert" style="margin-top:12px"></p>
        <div class="modal-actions">
          ${connected ? `<button type="button" class="btn btn-danger push-left" data-action="gh-disconnect">Putuskan</button>` : ""}
          <button type="button" class="btn" data-action="gh-back">Batal</button>
          <button type="submit" class="btn btn-primary" id="g-submit">Uji & simpan</button>
        </div>
      </form>`);

    const $ = (sel) => card.querySelector(sel);
    $("#gh-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#g-error");
      const submit = $("#g-submit");
      errorBox.textContent = "";
      const next = {
        owner: $("#g-owner").value.trim(), repo: $("#g-repo").value.trim(),
        branch: $("#g-branch").value.trim() || "main", path: $("#g-path").value.trim().replace(/^\/+/, "") || GH_DEFAULTS.path,
        token: $("#g-token").value.trim(), remember: $("#g-remember").checked, auto: $("#g-auto").checked
      };
      if (!next.owner || !next.repo || !next.token) { errorBox.textContent = "Pemilik, nama repo, dan token wajib diisi."; return; }
      submit.disabled = true;
      submit.textContent = "Menguji…";
      try {
        const info = await gh(next, ghRepoPath(next));
        if (info.permissions && info.permissions.push === false) throw Object.assign(new Error("Token hanya bisa membaca repo ini."), { status: 403 });
        await gh(next, `${ghRepoPath(next)}/git/ref/heads/${ghBranchPath(next)}`);
        try { await fetchRemoteDataText(next); } catch (error) {
          if (error.status === 404) throw new Error(`File ${next.path} tidak ditemukan di cabang ${next.branch}. Periksa path-nya.`);
          throw error;
        }
        if (!ghStore(next)) throw new Error("Pengaturan tidak bisa disimpan di browser ini.");
        toast(`Terhubung ke ${next.owner}/${next.repo}.`);
        openPublish();
      } catch (error) {
        errorBox.textContent = error.status ? ghMessage(error) : (error.message || ghMessage(error));
        submit.disabled = false;
        submit.textContent = "Uji & simpan";
      }
    });
  }

  /* ---------------------------------------------------------------
     Publikasi, cadangan, dan pemulihan
  --------------------------------------------------------------- */
  function buildDataJS() {
    const { library: out } = store.exportable(library);
    const stamp = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" });
    return `/*\n  DATA WEBSITE REN SENSEI\n  Dihasilkan oleh dashboard admin pada ${stamp}.\n  Timpa file ini ke assets/js/data.js, lalu unggah ulang situs.\n*/\nwindow.STORY_LIBRARY = ${JSON.stringify(out, null, 2)};\n`;
  }

  function openPublish() {
    const { assets } = store.exportable(library);
    const dirty = isDirty();
    const used = store.usage();
    const pct = Math.min(100, Math.round((used / QUOTA_CHARS) * 100));
    const canWrite = typeof window.showSaveFilePicker === "function";
    const cfg = ghConfig();
    const connected = ghReady(cfg);

    const githubSection = connected ? `
      <div class="gh-box">
        <p class="gh-status"><span class="gh-dot" aria-hidden="true"></span> Terhubung ke <code>${esc(cfg.owner)}/${esc(cfg.repo)}</code> · cabang <code>${esc(cfg.branch)}</code>${cfg.auto ? " · kirim otomatis aktif" : ""}</p>
        <div class="btn-stack">
          <button class="btn btn-primary" type="button" data-action="gh-publish"${dirty ? "" : " disabled"}>Publikasikan ke GitHub</button>
          <button class="btn" type="button" data-action="gh-pull">Muat dari GitHub</button>
          <button class="btn btn-ghost" type="button" data-action="gh-settings">Pengaturan</button>
        </div>
        <p class="field-hint" style="margin-top:12px">Satu klik mengirim <code>data.js</code>${assets.length ? ` dan ${assets.length} cover baru` : " (serta cover baru, jika ada)"} sebagai satu commit. GitHub Pages lalu memperbarui situs sendiri dalam 1–2 menit.</p>
      </div>` : `
      <div class="gh-box">
        <p class="field-hint" style="margin-bottom:12px">Hubungkan repo GitHub Pages agar perubahan langsung terkirim ke situs, tanpa mengganti file manual dan bisa dari perangkat mana pun.</p>
        <button class="btn btn-primary" type="button" data-action="gh-settings">Hubungkan GitHub</button>
      </div>`;

    openModal(`
      <h2 id="modal-title">Publikasi</h2>
      <p class="modal-lead">${dirty ? "Ada perubahan yang belum dipublikasikan ke situs." : "Tidak ada perubahan yang perlu dipublikasikan."}</p>
      ${githubSection}
      <details class="manual-box"${connected ? "" : " open"}>
        <summary>Cara manual (tanpa GitHub)</summary>
        <ol class="steps">
          <li>${canWrite ? "Klik <strong>Simpan ke data.js</strong> lalu pilih file <code>assets/js/data.js</code> di folder project, atau klik <strong>Unduh data.js</strong> dan timpa file lama." : "Klik <strong>Unduh data.js</strong> lalu timpa file <code>assets/js/data.js</code> di project."}</li>
          ${assets.length ? `<li>Salin cover baru ke folder <code>assets/img/covers/</code> (daftar di bawah).</li>` : ""}
          <li>Unggah ulang project ke hosting.</li>
        </ol>
        <div class="btn-stack">
          ${canWrite ? `<button class="btn btn-sm" type="button" data-action="save-data">Simpan ke data.js</button>` : ""}
          <button class="btn btn-sm" type="button" data-action="dl-data">Unduh data.js</button>
        </div>
        ${assets.length ? `
          <ul class="asset-list">
            ${assets.map((asset, i) => `<li><code>${esc(asset.path)}</code><button class="btn btn-sm" type="button" data-action="dl-asset" data-index="${i}">Unduh</button></li>`).join("")}
          </ul>` : ""}
      </details>
      <div class="modal-section">
        <h3>Cadangan & pemulihan</h3>
        <p class="field-hint" style="margin-bottom:12px">Draft yang belum dikirim hanya ada di browser ini. Simpan cadangan sebelum membersihkan data browser.</p>
        <div class="btn-stack">
          <button class="btn btn-sm" type="button" data-action="dl-backup">Unduh cadangan (.json)</button>
          <button class="btn btn-sm" type="button" data-action="import-open">Impor cadangan…</button>
          <input type="file" id="import-file" accept=".json,.js,application/json,text/javascript" hidden>
          <button class="btn btn-sm btn-danger" type="button" data-action="reset-draft"${dirty ? "" : " disabled"}>Buang draft</button>
        </div>
        <p class="field-hint" style="margin:14px 0 8px">Penyimpanan draft: ${nf.format(used)} dari ±${nf.format(QUOTA_CHARS)} karakter</p>
        <div class="meter${pct > 80 ? " is-high" : ""}" role="img" aria-label="Pemakaian penyimpanan ${pct} persen"><span style="width:${Math.max(pct, used ? 2 : 0)}%"></span></div>
      </div>
      <div class="modal-actions" style="margin-top:22px"><button type="button" class="btn" data-action="modal-close">Tutup</button></div>`, "wide");

    const fileInput = document.getElementById("import-file");
    if (fileInput) fileInput.addEventListener("change", onImportFile);
  }

  async function saveToDataFile() {
    const text = buildDataJS();
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: "data.js",
        types: [{ description: "File JavaScript", accept: { "text/javascript": [".js"] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      toast("data.js berhasil ditulis. Sekarang unggah ulang project ke hosting.");
    } catch (error) {
      if (error && error.name === "AbortError") return;
      download("data.js", text, "text/javascript;charset=utf-8");
      toast("Tidak bisa menulis langsung ke file, jadi data.js diunduh. Timpa file lama dengan file ini.", "error");
    }
  }

  // Pemeriksaan ketat untuk file impor; setelah lolos, bentuk datanya dinormalkan dengan aturan yang sama seperti data.js.
  function validateLibrary(raw) {
    if (!Array.isArray(raw)) throw new Error("Isi file bukan daftar cerita.");
    raw.forEach((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`Cerita nomor ${index + 1} tidak valid.`);
      if (!String(item.title || "").trim()) throw new Error(`Cerita nomor ${index + 1} tidak punya judul.`);
    });
    return store.normalize(raw);
  }

  async function onImportFile(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      let raw;
      if (/\.json$/i.test(file.name)) {
        const parsed = JSON.parse(text);
        raw = Array.isArray(parsed) ? parsed : parsed.library;
      } else {
        const start = text.indexOf("[");
        const end = text.lastIndexOf("]");
        if (start < 0 || end < start) throw new Error("Format tidak dikenali.");
        raw = JSON.parse(text.slice(start, end + 1));
      }
      const imported = validateLibrary(raw);
      const ok = await confirmDialog({
        title: "Ganti seluruh draft?",
        message: `File berisi ${imported.length} cerita. Draft saat ini (${library.length} cerita) akan diganti dengan isi file ini.`,
        confirmLabel: "Ganti draft",
        danger: true
      });
      if (!ok) return;
      setLibrary(imported);
      commit("Data berhasil diimpor.");
      closeModal();
      go("#/");
      render();
    } catch (error) {
      toast("Impor gagal: gunakan file cadangan (.json) atau data.js hasil dashboard ini. " + (error.message || ""), "error");
    }
  }

  async function resetDraft() {
    const ok = await confirmDialog({
      title: "Buang draft?",
      message: "Semua perubahan yang belum dipublikasikan akan hilang dan data kembali mengikuti <code>data.js</code>.",
      confirmLabel: "Buang draft",
      danger: true
    });
    if (!ok) return;
    store.reset();
    setLibrary(store.published());
    closeModal();
    toast("Draft dibuang. Data kembali ke data.js.");
    go("#/");
    render();
  }

  /* ---------------------------------------------------------------
     Draft lama (data.js berubah sejak draft dibuat)
  --------------------------------------------------------------- */
  function handleStaleDraft() {
    if (store.state !== "stale") return;
    openModal(`
      <h2 id="modal-title">Draft lama ditemukan</h2>
      <p class="modal-lead"><code>data.js</code> berubah sejak draft ini dibuat, jadi isinya bisa berbeda. Pilih data yang ingin kamu lanjutkan.</p>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="stale-discard">Pakai data.js</button>
        <button type="button" class="btn btn-primary" data-action="stale-keep">Lanjutkan draft</button>
      </div>`, "small");
  }

  /* ---------------------------------------------------------------
     Event delegation
  --------------------------------------------------------------- */
  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const { action, id, novel } = el.dataset;
    switch (action) {
      case "story-new": openStoryForm(null); break;
      case "story-edit": openStoryForm(id); break;
      case "story-delete": deleteStory(id); break;
      case "chapter-delete": deleteChapter(novel, id); break;
      case "renumber": renumber(id); break;
      case "publish": openPublish(); break;
      case "publish-now": if (ghReady(ghConfig())) publishNow(el); else openPublish(); break;
      case "gh-publish": publishNow(el); break;
      case "gh-pull": pullFromGitHub(); break;
      case "gh-settings": openGithubSettings(); break;
      case "gh-back": openPublish(); break;
      case "gh-disconnect":
        confirmDialog({ title: "Putuskan GitHub?", message: "Token dan pengaturan koneksi dihapus dari browser ini. Isi repo di GitHub tidak berubah.", confirmLabel: "Putuskan", danger: true })
          .then((ok) => { if (ok) { ghForget(); toast("Koneksi GitHub diputuskan."); openPublish(); } });
        break;
      case "modal-close": closeModal(); break;
      case "save-data": saveToDataFile(); break;
      case "dl-data": download("data.js", buildDataJS(), "text/javascript;charset=utf-8"); break;
      case "dl-asset": {
        const asset = store.exportable(library).assets[Number(el.dataset.index)];
        if (asset) download(asset.name, dataUrlToBlob(asset.dataUrl));
        break;
      }
      case "dl-backup": {
        const backup = { app: "ren-sensei-admin", version: 1, exportedAt: new Date().toISOString(), library };
        download(`ren-sensei-cadangan-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), "application/json");
        break;
      }
      case "import-open": { const input = document.getElementById("import-file"); if (input) input.click(); break; }
      case "reset-draft": resetDraft(); break;
      case "stale-keep": {
        setLibrary(clone(store.getDraft().library));
        const result = store.save(library); // rebase draft ke data.js yang sekarang
        if (!result.ok) toast("Draft gagal disimpan ulang di browser.", "error");
        closeModal();
        updateDraftBar();
        render();
        break;
      }
      case "stale-discard":
        store.reset();
        setLibrary(store.published());
        closeModal();
        updateDraftBar();
        render();
        break;
      case "logout":
        try { sessionStorage.removeItem(ADMIN_SESSION_KEY); } catch (error) { /* abaikan */ }
        window.location.href = "index.html";
        break;
      default: break;
    }
  });

  /* ---------------------------------------------------------------
     Render utama
  --------------------------------------------------------------- */
  function render(keepScroll) {
    const route = parseRoute();
    editorDirty = false;
    activeEditor = null;
    updateDraftBar();
    if (route.view === "stories") renderStories();
    else {
      const novel = findNovel(route.novelId);
      if (!novel) renderNotFound("Cerita tidak ditemukan.", "#/", "Kembali ke daftar cerita");
      else if (route.view === "story") renderStory(novel);
      else renderChapterEditor(novel, route.chapterId);
    }
    if (!keepScroll) window.scrollTo(0, 0);
    document.title = "Dashboard Admin — Ren Sensei";
  }

  render();
  handleStaleDraft();
})();

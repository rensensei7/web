/*
  LAPISAN DATA (STATIS, TANPA DATABASE)
  - Sumber resmi tetap assets/js/data.js (window.STORY_LIBRARY).
  - Dashboard admin menyimpan perubahan sebagai DRAFT di localStorage browser admin.
    Draft hanya memuat cerita yang berubah (bukan seluruh data), jadi muat untuk data yang besar.
  - Halaman publik di browser yang sama memakai draft itu sebagai pratinjau; pengunjung lain tetap melihat data.js.
  - Tombol "Publikasi" di dashboard menghasilkan data.js baru (atau mengirimnya ke GitHub).
*/
(function () {
  const DRAFT_KEY = "ren-sensei-admin-draft";
  const DEFAULT_AUTHOR = "Ren Sensei";

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const text = (value, fallback) => (value === undefined || value === null ? fallback : String(value));

  function slugify(value) {
    return String(value || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  }

  function uniqueId(base, taken) {
    let candidate = base;
    let n = 2;
    while (taken.has(candidate)) { candidate = `${base}-${n}`; n += 1; }
    taken.add(candidate);
    return candidate;
  }

  /* ---------- Normalisasi: data yang ditulis tangan/rusak diubah ke bentuk yang pasti aman dipakai ---------- */
  function normalizeBlock(block) {
    if (!isObject(block)) return null;
    if (block.type === "image") {
      return { type: "image", src: text(block.src, ""), alt: text(block.alt, ""), caption: text(block.caption, "") };
    }
    const out = { type: "paragraph", text: text(block.text, "") };
    if (block.html) out.html = String(block.html);
    if (block.align === "center" || block.align === "right") out.align = block.align;
    return out;
  }

  function withExtras(base, source, known) {
    Object.keys(source).forEach((key) => { if (!known.includes(key)) base[key] = source[key]; });
    return base;
  }

  function normalizeLibrary(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const novelIds = new Set();
    const out = [];
    list.forEach((item, index) => {
      if (!isObject(item)) return;
      const title = text(item.title, "");
      const id = uniqueId(text(item.id, "").trim() || slugify(title) || `cerita-${index + 1}`, novelIds);
      const chapterIds = new Set();
      const chapters = (Array.isArray(item.chapters) ? item.chapters : []).filter(isObject).map((chapter, i) => {
        const chapterTitle = text(chapter.title, `Chapter ${i + 1}`);
        const number = chapter.number !== "" && chapter.number !== null && Number.isFinite(Number(chapter.number)) ? Number(chapter.number) : i + 1;
        const base = {
          id: uniqueId(text(chapter.id, "").trim() || slugify(chapterTitle) || `chapter-${i + 1}`, chapterIds),
          number,
          title: chapterTitle,
          published: text(chapter.published, ""),
          blocks: (Array.isArray(chapter.blocks) ? chapter.blocks : []).map(normalizeBlock).filter(Boolean)
        };
        return withExtras(base, chapter, ["id", "number", "title", "published", "blocks"]);
      });
      const novel = {
        id, title: title || id, author: text(item.author, DEFAULT_AUTHOR), cover: text(item.cover, ""),
        status: text(item.status, "On going"), synopsis: text(item.synopsis, ""), chapters
      };
      out.push(withExtras(novel, item, ["id", "title", "author", "cover", "status", "synopsis", "chapters"]));
    });
    return out;
  }

  function hashOf(value) {
    let hash = 5381;
    for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
    return (hash >>> 0).toString(36);
  }

  function signature(library) {
    const json = JSON.stringify(library);
    return hashOf(json) + ":" + json.length;
  }

  function extensionOf(dataUrl) {
    const match = /^data:image\/([\w+]+)/.exec(dataUrl);
    const type = match ? match[1].toLowerCase() : "jpeg";
    if (type === "png") return "png";
    if (type === "webp") return "webp";
    if (type === "gif") return "gif";
    if (type.indexOf("svg") === 0) return "svg";
    return "jpg";
  }

  // Gambar hasil unggahan (data URL) diganti menjadi path file yang harus ikut dikirim ke repo:
  // cover -> assets/img/covers/, gambar di dalam chapter -> assets/img/chapters/.
  function exportNovel(source, assets, seen) {
    const novel = clone(source);
    const base = slugify(novel.title) || novel.id;
    if (typeof novel.cover === "string" && novel.cover.indexOf("data:") === 0) {
      const name = `${base}.${extensionOf(novel.cover)}`;
      if (!seen[name]) { seen[name] = true; assets.push({ name, path: `assets/img/covers/${name}`, dataUrl: novel.cover }); }
      novel.cover = `assets/img/covers/${name}`;
    }
    (novel.chapters || []).forEach((chapter) => {
      (chapter.blocks || []).forEach((block) => {
        if (block.type === "image" && typeof block.src === "string" && block.src.indexOf("data:") === 0) {
          const name = `${base}-${chapter.id}-${hashOf(block.src)}.${extensionOf(block.src)}`;
          if (!seen[name]) { seen[name] = true; assets.push({ name, path: `assets/img/chapters/${name}`, dataUrl: block.src }); }
          block.src = `assets/img/chapters/${name}`;
        }
      });
    });
    return novel;
  }

  function exportable(library) {
    const assets = [];
    const seen = {};
    return { library: library.map((novel) => exportNovel(novel, assets, seen)), assets };
  }

  /* ---------- Data resmi (data.js) ---------- */
  const published = normalizeLibrary(window.STORY_LIBRARY);
  window.STORY_LIBRARY = published;

  let publishedJSON = null;
  function publishedJSONById() {
    if (!publishedJSON) {
      publishedJSON = {};
      published.forEach((novel) => { publishedJSON[novel.id] = JSON.stringify(novel); });
    }
    return publishedJSON;
  }

  let publishedSig = null;
  const getPublishedSignature = () => (publishedSig === null ? (publishedSig = signature(published)) : publishedSig);

  // Apakah library (gambar unggahan dianggap sudah menjadi file) sama persis dengan data.js?
  function sameAsPublished(library) {
    if (library.length !== published.length) return false;
    const byId = publishedJSONById();
    return library.every((novel, i) => {
      if (published[i].id !== novel.id) return false;
      if (JSON.stringify(novel) === byId[novel.id]) return true;
      return JSON.stringify(exportNovel(novel, [], {})) === byId[novel.id];
    });
  }

  /* ---------- Draft (hanya cerita yang berubah) ---------- */
  function readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!isObject(parsed)) return null;
      if (Array.isArray(parsed.library)) return parsed;                      // format lama: seluruh data
      return Array.isArray(parsed.order) && isObject(parsed.changed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  // Menyusun kembali library penuh dari draft. Cerita yang tidak berubah diambil dari data.js (salinan baru).
  function rebuild(source) {
    if (Array.isArray(source.library)) return normalizeLibrary(source.library);
    const byId = {};
    published.forEach((novel) => { byId[novel.id] = novel; });
    return normalizeLibrary(source.order.map((id) => source.changed[id] || byId[id]).filter(Boolean).map(clone));
  }

  const draft = readDraft();
  let draftLibrary = null;
  const getDraftLibrary = () => (draftLibrary || (draftLibrary = draft ? rebuild(draft) : null));

  // none   : tidak ada draft
  // synced : isi draft sudah sama dengan data.js (sudah dipublikasikan)
  // active : draft dibuat dari data.js yang sekarang
  // stale  : data.js berubah sejak draft dibuat
  let state = "none";
  if (draft) {
    if (sameAsPublished(getDraftLibrary())) state = "synced";
    else if (draft.base === getPublishedSignature()) state = "active";
    else state = "stale";
  }

  // Halaman publik memakai draft hanya bila turunan dari data.js yang sekarang.
  if (state === "active") window.STORY_LIBRARY = getDraftLibrary();

  window.StoryStore = {
    state,
    get publishedSignature() { return getPublishedSignature(); },
    getDraft: () => (draft ? { base: draft.base, savedAt: draft.savedAt, library: getDraftLibrary() } : null),
    published: () => clone(published),
    normalize: normalizeLibrary,
    signature,
    slugify,
    exportable,
    save(library) {
      try {
        if (sameAsPublished(library)) {
          localStorage.removeItem(DRAFT_KEY);
          return { ok: true, cleared: true };
        }
        const byId = publishedJSONById();
        const changed = {};
        library.forEach((novel) => { if (JSON.stringify(novel) !== byId[novel.id]) changed[novel.id] = novel; });
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          v: 2, base: getPublishedSignature(), savedAt: Date.now(), order: library.map((novel) => novel.id), changed
        }));
        return { ok: true };
      } catch (error) {
        return { ok: false, error };
      }
    },
    reset() {
      try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* abaikan */ }
    },
    usage() {
      try { return (localStorage.getItem(DRAFT_KEY) || "").length; } catch (error) { return 0; }
    }
  };
})();

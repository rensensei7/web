(function () {
  const app = window.StoryApp;
  const root = document.getElementById("reader-content");
  if (!root) return;

  const novel = app.findNovel(app.getParam("novel")) || app.library[0];
  const chapterList = novel && Array.isArray(novel.chapters) ? novel.chapters : [];
  const chapter = chapterList.find((item) => item.id === app.getParam("chapter")) || chapterList[0];
  if (!novel || !chapter) {
    root.innerHTML = `<div class="not-found"><p class="eyebrow">CHAPTER TIDAK DITEMUKAN</p><h1>Chapter ini belum tersedia.</h1><a class="button button-primary" href="${novel ? app.novelURL(novel.id) : "index.html"}">${novel ? "Kembali ke cerita" : "Kembali ke katalog"}</a></div>`;
    return;
  }

  document.title = `${chapter.title} — ${novel.title} | Ren Sensei`;
  const index = chapterList.findIndex((item) => item.id === chapter.id);
  const previous = index > 0 ? chapterList[index - 1] : null;
  const next = index < chapterList.length - 1 ? chapterList[index + 1] : null;

  const blocks = (chapter.blocks || []).map((block) => {
    if (block.type === "image") {
      return `<figure class="story-figure"><img src="${app.escapeHTML(block.src)}" alt="${app.escapeHTML(block.alt || "Ilustrasi cerita")}"><figcaption>${app.escapeHTML(block.caption || "")}</figcaption></figure>`;
    }
    const align = block.align === "center" || block.align === "right" ? ` class="align-${block.align}"` : "";
    const content = block.html ? app.sanitizeInline(block.html) : app.escapeHTML(block.text).replace(/\n/g, "<br>");
    return `<p${align}>${content}</p>`;
  }).join("");

  const chapterOptions = chapterList.map((item) => {
    const label = `${item.number}. ${item.title}`;
    return `<option value="${app.escapeHTML(item.id)}"${item.id === chapter.id ? " selected" : ""}>${app.escapeHTML(label)}</option>`;
  }).join("");

  root.innerHTML = `
    <header class="reader-heading">
      <p class="eyebrow"><a class="story-title-link" href="${app.novelURL(novel.id)}">${app.escapeHTML(novel.title)}</a></p>
      <h1>${app.escapeHTML(chapter.title)}</h1>
      <p class="reader-byline">${app.escapeHTML(novel.author)} <span>·</span> <strong class="reader-chapter-label">Chapter ${app.escapeHTML(chapter.number)}</strong></p>
    </header>
    <div class="reading-controls">
      <div class="font-controls" role="group" aria-label="Pengaturan ukuran teks">
        <span class="font-controls-label">Ukuran teks</span>
        <button type="button" class="font-button" id="font-smaller" aria-label="A− Perkecil teks">A−</button>
        <button type="button" class="font-button" id="font-larger" aria-label="A+ Perbesar teks">A+</button>
      </div>
      <div class="chapter-select-wrap">
        <select class="chapter-select" id="chapter-select" aria-label="Pilih chapter" autocomplete="off">
          ${chapterOptions}
        </select>
      </div>
    </div>
    <article class="story-body" id="story-body">${blocks}</article>
    <nav class="chapter-navigation" aria-label="Navigasi chapter">
      ${previous ? `<a class="chapter-nav-button previous" href="${app.chapterURL(novel.id, previous.id)}"><span>← Sebelumnya</span><strong>${app.escapeHTML(previous.title)}</strong></a>` : `<a class="chapter-nav-button previous disabled" href="${app.novelURL(novel.id)}"><span>← Kembali</span><strong>Detail cerita</strong></a>`}
      ${next ? `<a class="chapter-nav-button next" href="${app.chapterURL(novel.id, next.id)}"><span>Selanjutnya →</span><strong>${app.escapeHTML(next.title)}</strong></a>` : `<a class="chapter-nav-button next" href="${app.novelURL(novel.id)}"><span>Selesai membaca</span><strong>Kembali ke cerita ↗</strong></a>`}
    </nav>`;

  const chapterSelect = document.getElementById("chapter-select");
  chapterSelect.addEventListener("change", () => {
    if (chapterSelect.value !== chapter.id) {
      window.location.href = app.chapterURL(novel.id, chapterSelect.value);
    }
  });
  // Saat pengguna menekan tombol back browser, pastikan dropdown kembali menunjukkan chapter yang sedang dibuka.
  window.addEventListener("pageshow", () => { chapterSelect.value = chapter.id; });

  const body = document.getElementById("story-body");
  // Ukuran awal mengikuti CSS (berbeda di desktop dan mobile), supaya tombol A+/A− langsung terasa wajar.
  let fontSize = Math.round(parseFloat(window.getComputedStyle(body).fontSize)) || 19;
  document.getElementById("font-smaller").addEventListener("click", () => {
    fontSize = Math.max(16, fontSize - 1);
    body.style.setProperty("--reader-font-size", `${fontSize}px`);
  });
  document.getElementById("font-larger").addEventListener("click", () => {
    fontSize = Math.min(26, fontSize + 1);
    body.style.setProperty("--reader-font-size", `${fontSize}px`);
  });
})();

(function () {
  const app = window.StoryApp;
  const root = document.getElementById("novel-detail");
  if (!root) return;
  const novel = app.findNovel(app.getParam("id")) || app.library[0];

  if (!novel) {
    root.innerHTML = `<div class="not-found"><p class="eyebrow">CERITA TIDAK DITEMUKAN</p><h1>Sepertinya halaman ini belum tersedia.</h1><a class="button button-primary" href="index.html">Kembali ke katalog</a></div>`;
    return;
  }

  document.title = `${novel.title} — Ren Sensei`;
  const chapterList = Array.isArray(novel.chapters) ? novel.chapters : [];
  const chapters = chapterList.map((chapter) => `
    <a class="chapter-row" href="${app.chapterURL(novel.id, chapter.id)}">
      <span class="chapter-number">${app.escapeHTML(String(chapter.number).padStart(2, "0"))}</span>
      <span class="chapter-title-wrap"><strong>${app.escapeHTML(chapter.title)}</strong></span>
      <span class="chapter-arrow" aria-hidden="true">↗</span>
    </a>`).join("");

  root.innerHTML = `
    <section class="novel-hero">
      <div class="detail-cover-wrap"><img class="detail-cover" src="${app.escapeHTML(app.coverSrc(novel))}" alt="Sampul ${app.escapeHTML(novel.title)}"></div>
      <div class="novel-info">
        <p class="eyebrow">DETAIL CERITA</p>
        <h1>${app.escapeHTML(novel.title)}</h1>
        <div class="novel-stats">
          <div><span class="stat-label">PENULIS</span><strong>${app.escapeHTML(novel.author)}</strong></div>
          <div><span class="stat-label">STATUS</span><strong>${app.escapeHTML(novel.status)}</strong></div>
          <div><span class="stat-label">CHAPTER</span><strong>${chapterList.length}</strong></div>
        </div>
        ${chapterList.length ? `<a class="button button-primary" href="${app.chapterURL(novel.id, chapterList[0].id)}">Mulai membaca <span aria-hidden="true">→</span></a>` : ""}
      </div>
    </section>
    <section class="synopsis-section">
      <div class="section-heading"><div><h2>Sinopsis</h2></div></div>
      <div class="synopsis-copy">${String(novel.synopsis || "").split(/\n{2,}/).filter((paragraph) => paragraph.trim()).map((paragraph) => `<p>${app.escapeHTML(paragraph)}</p>`).join("")}</div>
    </section>
    <section class="chapters-section">
      <div class="section-heading chapter-section-heading"><div><h2>Daftar chapter</h2></div></div>
      <div class="chapter-list">${chapters || `<p class="synopsis-copy">Belum ada chapter yang diterbitkan.</p>`}</div>
    </section>`;
})();

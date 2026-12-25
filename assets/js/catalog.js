(function () {
  const app = window.StoryApp;
  const grid = document.getElementById("novel-grid");
  const total = document.getElementById("story-total");
  const empty = document.getElementById("empty-state");
  if (!grid) return;

  const novels = Array.isArray(app.library) ? app.library : [];
  if (total) total.textContent = String(novels.length);
  empty.hidden = novels.length !== 0;
  grid.innerHTML = "";

  novels.forEach((novel, index) => {
    const card = document.createElement("article");
    card.className = "novel-card";
    card.style.setProperty("--card-index", index);
    card.innerHTML = `
      <a class="cover-link" href="${app.novelURL(novel.id)}" aria-label="Buka ${app.escapeHTML(novel.title)}">
        <div class="cover-frame"><img src="${app.escapeHTML(app.coverSrc(novel))}" alt="Sampul ${app.escapeHTML(novel.title)}" loading="lazy"></div>
      </a>
      <div class="card-copy">
        <div class="card-meta"><span>${app.escapeHTML(novel.status)}</span></div>
        <h2><a href="${app.novelURL(novel.id)}">${app.escapeHTML(novel.title)}</a></h2>
        <a class="text-link" href="${app.novelURL(novel.id)}">Lihat cerita <span aria-hidden="true">↗</span></a>
      </div>`;
    grid.appendChild(card);
  });
})();

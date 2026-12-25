(function () {
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");
  const themeKey = "ruang-cerita-theme";
  const root = document.documentElement;

  // Pengaturan login admin. Gerbang ini berjalan di browser, jadi hanya penghalang tampilan, bukan pengaman data.
  const ADMIN_PASSWORD = "nolep";
  const ADMIN_URL = "admin.html";
  const ADMIN_SESSION_KEY = "ruang-cerita-admin";
  // Satu kesempatan: password salah langsung dialihkan (tujuan sama dengan gerbang PIN di pin-gate.js).
  const LOGIN_FAIL_REDIRECT = "https://instagram.com/rensensei_author";

  // Gambar pengganti bila cerita belum punya cover.
  const COVER_PLACEHOLDER = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 500"><rect width="320" height="500" fill="#303a31"/>' +
    '<g fill="none" stroke="#75866e" stroke-width="3" stroke-linecap="round"><path d="M110 210h100v90H110z"/><path d="M160 210v90"/></g>' +
    '<text x="160" y="350" fill="#98a394" font-family="Georgia, serif" font-size="18" text-anchor="middle">Belum ada cover</text></svg>');

  function applyTheme(theme, save = false) {
    const selectedTheme = theme === "light" ? "light" : "dark";
    root.dataset.theme = selectedTheme;

    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.setAttribute("content", selectedTheme === "dark" ? "#151a16" : "#f8f7f2");
    }

    const toggle = document.getElementById("theme-toggle");
    if (toggle) {
      const isDark = selectedTheme === "dark";
      const icon = toggle.querySelector(".theme-toggle-icon");
      const label = toggle.querySelector(".theme-toggle-label");
      if (icon) icon.textContent = isDark ? "☼" : "☾";
      if (label) label.textContent = isDark ? "Mode terang" : "Mode gelap";
      toggle.setAttribute("aria-label", isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap");
      toggle.setAttribute("title", isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap");
      toggle.setAttribute("aria-pressed", String(!isDark));
    }

    if (save) {
      try {
        localStorage.setItem(themeKey, selectedTheme);
      } catch (error) {
        // Tema tetap berubah untuk halaman ini jika penyimpanan browser dinonaktifkan.
      }
    }
  }

  // Navbar hanya ada di halaman index (elemen #site-header hanya dipasang di sana).
  if (header) {
    header.innerHTML = `
      <header class="site-header">
        <div class="header-inner">
          <a class="brand" href="index.html" aria-label="Ren Sensei, halaman utama">
            <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
            <span class="brand-name">Ren <span>Sensei</span></span>
          </a>
          <div class="header-actions">
            <nav class="main-nav" id="main-nav" aria-label="Navigasi utama">
              <button class="login-nav-button" id="login-trigger" type="button">Login</button>
            </nav>
            <button class="theme-toggle" id="theme-toggle" type="button" aria-label="Aktifkan mode terang" title="Aktifkan mode terang" aria-pressed="false">
              <span class="theme-toggle-icon" aria-hidden="true">☼</span>
              <span class="theme-toggle-label">Mode terang</span>
            </button>
          </div>
        </div>
      </header>`;
  }

  // Dialog login untuk menuju halaman pengelolaan (hanya dibutuhkan di halaman dengan navbar).
  if (header) document.body.insertAdjacentHTML("beforeend", `
    <div class="login-overlay" id="login-overlay" hidden>
      <section class="login-card" role="dialog" aria-modal="true" aria-labelledby="login-title" aria-describedby="login-description">
        <button class="login-close" id="login-close" type="button" aria-label="Tutup dialog">&times;</button>
        <p class="eyebrow">AREA KHUSUS</p>
        <h2 id="login-title">Login</h2>
        <p class="login-description" id="login-description">Masukkan password untuk membuka dashboard admin.</p>
        <form id="login-form" class="login-form">
          <label for="login-password">Password</label>
          <input id="login-password" name="password" type="password" placeholder="Masukkan password" autocomplete="off" required>
          <p class="login-error" id="login-error" role="alert" aria-live="polite"></p>
          <button class="login-submit" type="submit">Masuk <span aria-hidden="true">→</span></button>
        </form>
      </section>
    </div>
  `);

  const loginTrigger = document.getElementById("login-trigger");
  const loginOverlay = document.getElementById("login-overlay");
  const loginClose = document.getElementById("login-close");
  const loginForm = document.getElementById("login-form");
  const loginPassword = document.getElementById("login-password");
  const loginError = document.getElementById("login-error");

  function closeLogin() {
    if (!loginOverlay || loginOverlay.hidden) return;
    loginOverlay.hidden = true;
    document.body.style.overflow = "";
    if (loginTrigger) loginTrigger.focus();
  }

  function openLogin() {
    if (!loginOverlay) return;
    loginOverlay.hidden = false;
    document.body.style.overflow = "hidden";
    if (loginError) loginError.textContent = "";
    if (loginPassword) {
      loginPassword.value = "";
      loginPassword.removeAttribute("aria-invalid");
      window.setTimeout(() => loginPassword.focus(), 0);
    }
  }

  if (loginTrigger) loginTrigger.addEventListener("click", openLogin);
  if (loginClose) loginClose.addEventListener("click", closeLogin);
  if (loginOverlay) {
    loginOverlay.addEventListener("click", (event) => {
      if (event.target === loginOverlay) closeLogin();
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeLogin();
  });
  if (loginPassword) {
    loginPassword.addEventListener("input", () => {
      loginPassword.removeAttribute("aria-invalid");
      if (loginError) loginError.textContent = "";
    });
  }
  if (loginForm) {
    loginForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (loginPassword && loginPassword.value === ADMIN_PASSWORD) {
        try { sessionStorage.setItem(ADMIN_SESSION_KEY, "ok"); } catch (error) { /* tanpa penyimpanan sesi, dashboard tidak bisa dibuka */ }
        window.location.href = ADMIN_URL;
        return;
      }
      // Password kosong bukan percobaan. Password salah: langsung dialihkan tanpa pesan apa pun.
      if (loginPassword && !loginPassword.value) { loginPassword.focus(); return; }
      window.location.replace(LOGIN_FAIL_REDIRECT);
    });
  }

  // Ambil tema yang tersimpan. Jika belum pernah dipilih, gunakan dark mode.
  let savedTheme = "dark";
  try {
    savedTheme = localStorage.getItem(themeKey) || "dark";
  } catch (error) {
    savedTheme = "dark";
  }
  applyTheme(savedTheme);

  const themeToggle = document.getElementById("theme-toggle");
  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(nextTheme, true);
    });
  }

  if (footer) {
    footer.innerHTML = `
      <footer class="site-footer" id="tentang">
        <div class="footer-inner">
          <a class="brand footer-brand" href="index.html">
            <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
            <span class="brand-name">Ren <span>Sensei</span></span>
          </a>
          <span class="copyright">© <span id="year-now"></span> Ren Sensei</span>
        </div>
      </footer>`;
    const year = document.getElementById("year-now");
    if (year) year.textContent = new Date().getFullYear();
  }

  window.StoryApp = {
    library: Array.isArray(window.STORY_LIBRARY) ? window.STORY_LIBRARY : [],
    getParam(name) {
      return new URLSearchParams(window.location.search).get(name);
    },
    findNovel(id) {
      return this.library.find((novel) => novel.id === id);
    },
    escapeHTML(value) {
      return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[char]));
    },
    chapterURL(novelId, chapterId) {
      return `chapter.html?novel=${encodeURIComponent(novelId)}&chapter=${encodeURIComponent(chapterId)}`;
    },
    novelURL(novelId) {
      return `novel.html?id=${encodeURIComponent(novelId)}`;
    },
    coverSrc(novel) {
      return novel && novel.cover ? novel.cover : COVER_PLACEHOLDER;
    },
    // Tautan yang diizinkan: http(s) dan mailto. Selain itu dibuang.
    safeHref(value) {
      const href = String(value || "").trim();
      return /^(https?:\/\/|mailto:)/i.test(href) ? href : "";
    },
    // Hanya mengizinkan <strong>, <em>, <a>, dan <br>. Tag lain dilepas, atribut lain dibuang.
    sanitizeInline(html) {
      const doc = new DOMParser().parseFromString("<body>" + String(html || "") + "</body>", "text/html");
      const out = document.createElement("div");
      const self = this;
      (function walk(node, target) {
        node.childNodes.forEach((child) => {
          if (child.nodeType === 3) { target.appendChild(document.createTextNode(child.nodeValue)); return; }
          if (child.nodeType !== 1) return;
          const tag = child.tagName.toLowerCase();
          if (tag === "script" || tag === "style") return;
          if (tag === "br") { target.appendChild(document.createElement("br")); return; }
          let el = null;
          if (tag === "b" || tag === "strong") el = document.createElement("strong");
          else if (tag === "i" || tag === "em") el = document.createElement("em");
          else if (tag === "a") {
            const href = self.safeHref(child.getAttribute("href"));
            if (href) { el = document.createElement("a"); el.setAttribute("href", href); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
          }
          if (el) { walk(child, el); target.appendChild(el); } else walk(child, target);
        });
      })(doc.body, out);
      return out.innerHTML;
    },
    // Teks polos dari HTML inline (<br> menjadi baris baru).
    plainFromHTML(html) {
      const box = document.createElement("div");
      box.innerHTML = html;
      box.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      return box.textContent;
    }
  };
})();

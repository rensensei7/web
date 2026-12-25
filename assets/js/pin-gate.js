(function () {
  const overlay = document.getElementById("pin-overlay");
  const form = document.getElementById("pin-form");
  const fieldsBox = document.getElementById("pin-fields");
  const errorBox = document.getElementById("pin-error");
  if (!overlay || !form || !fieldsBox) return;

  // Pengaturan
  const CORRECT_PIN = "7584";
  const REDIRECT_URL = "https://instagram.com/rensensei_author";
  const UNLOCK_KEY = "ruang-cerita-pin";      // sessionStorage: "ok" jika PIN sudah benar (berlaku selama tab terbuka)

  const root = document.documentElement;
  const digits = Array.from(fieldsBox.querySelectorAll(".pin-digit"));
  const blocked = ["site-header", "site-footer"].map((id) => document.getElementById(id))
    .concat(Array.from(document.querySelectorAll("main")));
  let busy = false;

  function setInert(on) {
    blocked.forEach((el) => {
      if (!el) return;
      if (on) el.setAttribute("inert", "");
      else el.removeAttribute("inert");
    });
  }

  function unlock() {
    try { sessionStorage.setItem(UNLOCK_KEY, "ok"); } catch (error) { /* abaikan */ }
    root.classList.remove("pin-locked");
    setInert(false);
  }

  function currentPin() {
    return digits.map((input) => input.value).join("");
  }

  function showError(message) {
    errorBox.textContent = message;
  }

  if (!root.classList.contains("pin-locked")) return; // sudah terbuka di sesi ini

  setInert(true);
  window.setTimeout(() => digits[0].focus(), 0);

  digits.forEach((input, index) => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(-1);
      showError("");
      digits.forEach((d) => d.removeAttribute("aria-invalid"));
      if (input.value && index < digits.length - 1) digits[index + 1].focus();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Backspace" && !input.value && index > 0) {
        digits[index - 1].value = "";
        digits[index - 1].focus();
        event.preventDefault();
      } else if (event.key === "ArrowLeft" && index > 0) {
        digits[index - 1].focus();
        event.preventDefault();
      } else if (event.key === "ArrowRight" && index < digits.length - 1) {
        digits[index + 1].focus();
        event.preventDefault();
      }
    });
    input.addEventListener("focus", () => input.select());
    input.addEventListener("paste", (event) => {
      const text = ((event.clipboardData || window.clipboardData).getData("text") || "").replace(/\D/g, "").slice(0, digits.length);
      if (!text) return;
      event.preventDefault();
      digits.forEach((d, i) => { d.value = text[i] || ""; });
      digits[Math.min(text.length, digits.length - 1)].focus();
      showError("");
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const pin = currentPin();

    // PIN belum lengkap bukan percobaan: tidak ada pesan, fokus ke kotak yang masih kosong.
    if (pin.length < digits.length) {
      (digits.find((d) => !d.value) || digits[0]).focus();
      return;
    }

    if (pin === CORRECT_PIN) {
      unlock();
      return;
    }

    // PIN salah: satu kesempatan, langsung dialihkan tanpa pesan apa pun.
    busy = true;
    window.location.replace(REDIRECT_URL);
  });
})();

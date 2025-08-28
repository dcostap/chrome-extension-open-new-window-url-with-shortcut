const $ = sel => document.querySelector(sel);
const listEl = $("#list");
const qEl = $("#q");
const optsEl = $("#opts");

let bookmarks = [];
let filtered = [];

async function load() {
  const { bookmarks: bms } = await chrome.storage.sync.get(["bookmarks"]);
  bookmarks = bms || [];
  render("");
}

function render(query) {
  const q = query.trim().toLowerCase();
  filtered = bookmarks.filter(b => !q || b.title.toLowerCase().includes(q));
  listEl.innerHTML = "";
  filtered.slice(0, 20).forEach((b, i) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="row">
        <strong>${b.title}</strong>
        <span class="index">${i < 9 ? (i + 1) : ""}</span>
      </div>
      <div class="subtitle">${Array.isArray(b.urls) ? b.urls.join(", ") : b.urls}</div>
    `;
    li.addEventListener("click", () => open(b.id));
    listEl.appendChild(li);
  });
}

async function open(id) {
  await chrome.runtime.sendMessage({ type: "openBookmark", id });
  window.close();
}

qEl.addEventListener("input", () => render(qEl.value));
qEl.addEventListener("keydown", (e) => {
  // Enter opens the first result; 1..9 open that index
  if (e.key === "Enter") {
    const first = filtered[0];
    if (first) open(first.id);
  } else if (/^[1-9]$/.test(e.key)) {
    const idx = Number(e.key) - 1;
    const item = filtered[idx];
    if (item) open(item.id);
  }
});

optsEl.addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

load();

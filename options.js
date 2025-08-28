const DEFAULTS = {
  windowDefaults: { type: "popup", width: 600, height: 1000, focused: true, state: "normal" }
};

function el(id) { return document.getElementById(id); }
function toBool(v) { return String(v) === "true"; }

async function getAll() {
  const data = await chrome.storage.sync.get(["windowDefaults", "bookmarks", "slots"]);
  return {
    windowDefaults: data.windowDefaults || DEFAULTS.windowDefaults,
    bookmarks: data.bookmarks || [],
    slots: data.slots || {}
  };
}

async function setAll(payload) {
  await chrome.storage.sync.set(payload);
}

function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2, 10);
}

function renderBookmarkList(bookmarks) {
  const wrap = el("bookmarkList");
  wrap.innerHTML = "";
  for (const b of bookmarks) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <strong>${b.title}</strong> <span class="small">(${b.id})</span><br/>
      <span class="small">${Array.isArray(b.urls) ? b.urls.join(", ") : b.urls}</span><br/>
      <span class="small">type=${b.type} · ${b.width || 'auto'}×${b.height || 'auto'} · left=${b.left ?? 'auto'} · top=${b.top ?? 'auto'} · state=${b.state} · focused=${b.focused} · incognito=${b.incognito} · reuse=${b.reuseWindow}</span>
      <div class="bar" style="margin-top:8px;">
        <button data-id="${b.id}" class="btn btn-ghost edit">Edit</button>
        <button data-id="${b.id}" class="btn btn-ghost remove">Remove</button>
      </div>
    `;
    wrap.appendChild(div);
  }
  wrap.querySelectorAll(".edit").forEach(btn => btn.addEventListener("click", onEdit));
  wrap.querySelectorAll(".remove").forEach(btn => btn.addEventListener("click", onRemove));
}

function fillBookmarkForm(b) {
  el("b_id").value = b.id || "";
  el("b_title").value = b.title || "";
  el("b_urls").value = Array.isArray(b.urls) ? b.urls.join("\n") : (b.urls || "");
  el("b_type").value = b.type || "popup";
  el("b_width").value = b.width || "";
  el("b_height").value = b.height || "";
  el("b_left").value = (b.left ?? "");
  el("b_top").value = (b.top ?? "");
  el("b_state").value = b.state || "normal";
  el("b_focused").value = String(b.focused ?? true);
  el("b_incognito").value = String(b.incognito ?? false);
  el("b_reuse").value = String(b.reuseWindow ?? false);
}

function readBookmarkForm() {
  const b = {
    id: el("b_id").value || uuid(),
    title: el("b_title").value.trim() || "Untitled",
    urls: el("b_urls").value,
    type: el("b_type").value,
    width: Number(el("b_width").value) || null,
    height: Number(el("b_height").value) || null,
    left: el("b_left").value === "" ? null : Number(el("b_left").value),
    top: el("b_top").value === "" ? null : Number(el("b_top").value),
    state: el("b_state").value,
    focused: toBool(el("b_focused").value),
    incognito: toBool(el("b_incognito").value),
    reuseWindow: toBool(el("b_reuse").value)
  };
  return b;
}

function renderSlotTable(slots, bookmarks, commands = []) {
  const tbody = document.querySelector("#slotTable tbody");
  tbody.innerHTML = "";

  const byId = new Map(bookmarks.map(b => [b.id, b]));
  const optionsHtml = ['<option value="">— none —</option>']
    .concat(bookmarks.map(b => `<option value="${b.id}">${b.title}</option>`))
    .join("");

  const knownSlots = Object.keys(slots)
    .concat(commands.filter(c => /^slot\d+$/.test(c.name)).map(c => c.name))
    .filter((v, i, a) => a.indexOf(v) === i) // unique
    .sort((a, b) => {
      const na = Number(a.replace("slot",""));
      const nb = Number(b.replace("slot",""));
      return na - nb;
    });

  for (const cmd of commands) {
    if (!/^slot\d+$/.test(cmd.name)) continue;
    if (!knownSlots.includes(cmd.name)) knownSlots.push(cmd.name);
  }

  for (const slotName of knownSlots) {
    const row = document.createElement("tr");

    const cmd = commands.find(c => c.name === slotName);
    const shortcut = cmd?.shortcut || "(no shortcut set)";

    const mappedId = slots[slotName] || "";
    row.innerHTML = `
      <td><code>${slotName}</code></td>
      <td class="small">${shortcut}</td>
      <td>
        <select data-slot="${slotName}">${optionsHtml}</select>
      </td>
    `;
    tbody.appendChild(row);

    const select = row.querySelector("select");
    select.value = mappedId;
  }
}

async function loadCommands() {
  try {
    // Available in extension pages
    const cmds = await chrome.commands.getAll();
    return cmds;
  } catch {
    return [];
  }
}

async function boot() {
  const cfg = await getAll();

  // Defaults
  el("d_type").value = cfg.windowDefaults.type || "popup";
  el("d_width").value = cfg.windowDefaults.width || 600;
  el("d_height").value = cfg.windowDefaults.height || 1000;
  el("d_focused").value = String(cfg.windowDefaults.focused ?? true);
  el("d_state").value = cfg.windowDefaults.state || "normal";

  // Bookmarks
  renderBookmarkList(cfg.bookmarks);
  fillBookmarkForm({ type: "popup", state: "normal", focused: true, incognito: false, reuseWindow: false });

  // Slots
  const commands = await loadCommands();
  renderSlotTable(cfg.slots, cfg.bookmarks, commands);

  // Wire buttons
  el("saveDefaults").addEventListener("click", async () => {
    const windowDefaults = {
      type: el("d_type").value,
      width: Number(el("d_width").value) || 600,
      height: Number(el("d_height").value) || 1000,
      focused: toBool(el("d_focused").value),
      state: el("d_state").value
    };
    await setAll({ windowDefaults });
  });

  el("addBookmark").addEventListener("click", async () => {
    const cfg = await getAll();
    const b = readBookmarkForm();
    const i = cfg.bookmarks.findIndex(x => x.id === b.id);
    if (i >= 0) cfg.bookmarks[i] = b; else cfg.bookmarks.push(b);
    await setAll({ bookmarks: cfg.bookmarks });
    renderBookmarkList(cfg.bookmarks);
    // Keep slot table in sync:
    const cmds = await loadCommands();
    renderSlotTable(cfg.slots, cfg.bookmarks, cmds);
  });

  el("resetForm").addEventListener("click", () => {
    fillBookmarkForm({ id: "", type: "popup", state: "normal", focused: true, incognito: false, reuseWindow: false });
  });

  el("saveSlots").addEventListener("click", async () => {
    const selects = document.querySelectorAll('#slotTable select[data-slot]');
    const slots = {};
    selects.forEach(s => { if (s.value) slots[s.dataset.slot] = s.value; });
    await setAll({ slots });
  });

  // Export / Import
  el("exportJson").addEventListener("click", async () => {
    const cfg = await getAll();
    const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "bookmark-popups-config.json"; a.click();
    URL.revokeObjectURL(url);
  });

  el("importJson").addEventListener("click", async () => {
    const f = el("importFile").files?.[0];
    if (!f) { alert("Choose a JSON file first."); return; }
    const txt = await f.text();
    try {
      const obj = JSON.parse(txt);
      // Basic shape guard:
      const windowDefaults = obj.windowDefaults || DEFAULTS.windowDefaults;
      const bookmarks = Array.isArray(obj.bookmarks) ? obj.bookmarks : [];
      const slots = obj.slots || {};
      await setAll({ windowDefaults, bookmarks, slots });
      // Refresh UI:
      el("d_type").value = windowDefaults.type || "popup";
      el("d_width").value = windowDefaults.width || 600;
      el("d_height").value = windowDefaults.height || 1000;
      el("d_focused").value = String(windowDefaults.focused ?? true);
      el("d_state").value = windowDefaults.state || "normal";
      renderBookmarkList(bookmarks);
      const cmds = await loadCommands();
      renderSlotTable(slots, bookmarks, cmds);
    } catch (e) {
      alert("Invalid JSON.");
    }
  });
}

function onEdit(ev) {
  const id = ev.currentTarget.getAttribute("data-id");
  (async () => {
    const cfg = await getAll();
    const b = cfg.bookmarks.find(x => x.id === id);
    if (b) fillBookmarkForm(b);
  })();
}

function onRemove(ev) {
  const id = ev.currentTarget.getAttribute("data-id");
  (async () => {
    const cfg = await getAll();
    const idx = cfg.bookmarks.findIndex(x => x.id === id);
    if (idx >= 0) {
      cfg.bookmarks.splice(idx, 1);
      // Remove any slot mapping to this bookmark
      for (const k of Object.keys(cfg.slots)) {
        if (cfg.slots[k] === id) delete cfg.slots[k];
      }
      await setAll({ bookmarks: cfg.bookmarks, slots: cfg.slots });
      renderBookmarkList(cfg.bookmarks);
      const cmds = await loadCommands();
      renderSlotTable(cfg.slots, cfg.bookmarks, cmds);
    }
  })();
}

boot();

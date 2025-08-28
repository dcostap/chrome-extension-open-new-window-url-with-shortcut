// MV3 service worker (module)

const DEFAULTS = {
  windowDefaults: {
    type: "popup",
    width: 600,
    height: 1000,
    focused: true,
    state: "normal"
  },
  bookmarks: [
    {
      id: "cgpt",
      title: "ChatGPT",
      urls: ["https://chatgpt.com/?temporary-chat=true&model=gpt-5-instant"],
      type: "popup",
      width: 600,
      height: 1000,
      left: null,
      top: null,
      focused: true,
      state: "normal",
      incognito: false,
      reuseWindow: false
    }
  ],
  slots: { slot1: "cgpt" }
};

const reuseMap = new Map(); // bookmarkId -> windowId

async function getConfig() {
  const data = await chrome.storage.sync.get(["windowDefaults", "bookmarks", "slots"]);
  return {
    windowDefaults: data.windowDefaults || DEFAULTS.windowDefaults,
    bookmarks: data.bookmarks || DEFAULTS.bookmarks,
    slots: data.slots || DEFAULTS.slots
  };
}
async function setConfig(config) { await chrome.storage.sync.set(config); }

function toUrlArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    return value.split(/\r?\n|,/).map(s => s.trim()).filter(Boolean);
  }
  return [];
}

async function openBookmarkById(id) {
  const cfg = await getConfig();
  const bm = (cfg.bookmarks || []).find(b => b.id === id);
  if (!bm) return;

  await openBookmark(bm, cfg);
}

async function openBookmark(bm, cfg) {
  const d = cfg.windowDefaults || DEFAULTS.windowDefaults;

  const createData = {
    url: toUrlArray(bm.urls),
    type: bm.type || d.type || "popup",
    width: bm.width || d.width,
    height: bm.height || d.height,
    left: (bm.left ?? undefined),
    top: (bm.top ?? undefined),
    focused: (bm.focused ?? d.focused ?? true),
    incognito: (bm.incognito ?? false),
    state: bm.state || d.state || "normal"
  };

  if (bm.reuseWindow) {
    const existingId = reuseMap.get(bm.id);
    if (existingId) {
      try {
        await chrome.windows.update(existingId, {
          focused: true,
          width: createData.width,
          height: createData.height,
          left: createData.left,
          top: createData.top,
          state: createData.state
        });
        return;
      } catch {
        reuseMap.delete(bm.id);
      }
    }
  }

  try {
    const win = await chrome.windows.create(createData);
    if (bm.reuseWindow && win && win.id != null) reuseMap.set(bm.id, win.id);
  } catch (e) {
    // Common cause: trying to create an incognito window without "Allow in incognito".
    console.warn("Failed to open bookmark window:", e);
  }
}

/* ===== Commands (4 slots max) ===== */
chrome.commands.onCommand.addListener(async (command) => {
  if (!/^slot\d+$/.test(command)) return;
  const cfg = await getConfig();
  const id = (cfg.slots || {})[command];
  if (!id) { chrome.runtime.openOptionsPage(); return; }
  await openBookmarkById(id);
});

/* ===== Context menu (all bookmarks) ===== */
async function rebuildContextMenus() {
  try { await chrome.contextMenus.removeAll(); } catch {}
  const cfg = await getConfig();

  chrome.contextMenus.create({
    id: "root",
    title: "Bookmark Popups",
    contexts: ["action", "page"]
  });

  for (const b of cfg.bookmarks) {
    chrome.contextMenus.create({
      id: `bm:${b.id}`,
      parentId: "root",
      title: b.title,
      contexts: ["action", "page"]
    });
  }
}

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId?.startsWith("bm:")) {
    const id = info.menuItemId.slice(3);
    await openBookmarkById(id);
  }
});

/* Rebuild menus on install and whenever bookmarks change */
chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.sync.get(null);
  if (!existing || Object.keys(existing).length === 0) {
    await setConfig(DEFAULTS);
  }
  await rebuildContextMenus();
});
chrome.storage.onChanged.addListener(async (changes) => {
  if (changes.bookmarks) await rebuildContextMenus();
});

/* ===== Omnibox: "bp" + space, then type bookmark name ===== */
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const { bookmarks } = await getConfig();
  const q = text.trim().toLowerCase();
  const hits = bookmarks
    .filter(b => !q || b.title.toLowerCase().includes(q))
    .slice(0, 6)
    .map(b => ({
      content: `id:${b.id}`,
      description: `${b.title} — ${Array.isArray(b.urls) ? b.urls.join(", ") : b.urls}`
    }));
  suggest(hits);
});
chrome.omnibox.onInputEntered.addListener(async (text) => {
  if (text.startsWith("id:")) {
    await openBookmarkById(text.slice(3));
  } else {
    // Fallback: try title match
    const { bookmarks } = await getConfig();
    const q = text.trim().toLowerCase();
    const b = bookmarks.find(x => x.title.toLowerCase() === q) ||
              bookmarks.find(x => x.title.toLowerCase().includes(q));
    if (b) await openBookmarkById(b.id);
  }
});

/* ===== Messages from popup ===== */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "openBookmark" && msg.id) {
    openBookmarkById(msg.id).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true; // keep channel open (async)
  }
});

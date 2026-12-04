const { PDFDocument, degrees } = PDFLib;

// ---------- Tool definitions ----------
const TOOLS = {
  merge: {
    icon: "🧩", title: "Merge PDF", short: "Combine PDFs into one",
    help: "Add two or more PDFs. Use the arrows to set the order.",
    accept: ".pdf,application/pdf", multiple: true, min: 2,
    options: "", output: "merged.pdf",
    async run(files) {
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await PDFInterface.load(await f.arrayBuffer());
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach(p => out.addPage(p));
      }
      return out.save();
    }
  },
  split: {
    icon: "✂️", title: "Split PDF", short: "Extract selected pages",
    help: "Choose a PDF and enter the pages you want, like 1-3, 5, 8-10.",
    accept: ".pdf,application/pdf", multiple: false, min: 1,
    options: '<label for="range">Pages to extract</label><input id="range" placeholder="e.g. 1-3, 5">',
    output: "extracted.pdf",
    async run(files) {
      const src = await PDFInterface.load(await files[0].arrayBuffer());
      const total = src.getPageCount();
      const idx = parseRange(document.getElementById("range").value, total);
      const out = await PDFInterface.create();
      const pages = await out.copyPages(src, idx);
      pages.forEach(p => out.addPage(p));
      return out.save();
    }
  },
  rotate: {
    icon: "🔄", title: "Rotate PDF", short: "Turn all pages",
    help: "Choose a PDF and how far to rotate every page.",
    accept: ".pdf,application/pdf", multiple: false, min: 1,
    options: '<label for="angle">Rotation</label><select id="angle"><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counter-clockwise</option></select>',
    output: "rotated.pdf",
    async run(files) {
      const angle = parseInt(document.getElementById("angle").value, 10);
      const doc = await PDFInterface.load(await files[0].arrayBuffer());
      doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
      return doc.save();
    }
  },
  images: {
    icon: "🖼️", title: "Images to PDF", short: "JPG or PNG to PDF",
    help: "Add JPG or PNG images. Each image becomes one page, in the order shown.",
    accept: "image/jpeg,image/png", multiple: true, min: 1,
    options: "", output: "images.pdf",
    async run(files) {
      const out = await PDFInterface.create();
      for (const f of files) {
        const bytes = await f.arrayBuffer();
        const img = f.type === "image/png" ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const page = out.addPage([img.width, img.height]);
        page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
      }
      return out.save();
    }
  }
};

// ---------- Helpers ----------
function parseRange(text, total) {
  const set = new Set();
  for (const part of text.split(",")) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error('Invalid range "' + p + '"');
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b < a || b > total) throw new Error("Pages must be between 1 and " + total);
    for (let i = a; i <= b; i++) set.add(i - 1);
  }
  if (!set.size) throw new Error("Enter at least one page");
  return [...set].sort((x, y) => x - y);
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function kb(n) {
  return n / 1024 < 1024 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";
}

// ---------- UI ----------
const $ = id => document.getElementById(id);
const toolsEl = $("tools");
const workspace = $("workspace");
const input = $("file-input");
const drop = $("drop");
const runBtn = $("run");
const statusEl = $("status");
const filesEl = $("files");

let current = null;
let files = [];

// Render tool buttons
Object.entries(TOOLS).forEach(([key, t]) => {
  const b = document.createElement("button");
  b.className = "tool";
  b.innerHTML = '<span class="icon">' + t.icon + "</span><b>" + t.title + "</b><small>" + t.short + "</small>";
  b.addEventListener("click", () => openTool(key));
  toolsEl.append(b);
});

function openTool(key) {
  current = TOOLS[key];
  $("tool-title").textContent = current.title;
  $("tool-help").textContent = current.help;
  $("options").innerHTML = current.options;
  input.accept = current.accept;
  input.multiple = current.multiple;
  runBtn.textContent = current.title;
  setStatus("");
  toolsEl.hidden = true;
  workspace.hidden = false;
  renderFiles();
}

$("back").addEventListener("click", () => {
  workspace.hidden = true;
  toolsEl.hidden = false;
});

function addFiles(list) {
  const incoming = [...list].filter(f => {
    const ok = current.accept.split(",").some(a => a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : f.type === a);
    return ok;
  });
  files = current.multiple ? files.concat(incoming) : incoming.slice(0, 1);
  setStatus(incoming.length < list.length ? "Some files were skipped (wrong type)." : "");
  renderFiles();
}

function renderFiles() {
  filesEl.innerHTML = "";
  files.forEach((f, i) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = f.name;
    const size = document.createElement("small");
    size.textContent = kb(f.size);
    li.append(name, size);
    if (current.multiple) {
      li.append(mkBtn("↑", "Move up", () => move(i, -1)), mkBtn("↓", "Move down", () => move(i, 1)));
    }
    li.append(mkBtn("×", "Remove", () => { files.splice(i, 1); renderFiles(); }));
    filesEl.append(li);
  });
  runBtn.disabled = files.length < current.min;
}

function mkBtn(label, aria, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.setAttribute("aria-label", aria);
  b.addEventListener("click", fn);
  return b;
}

function move(i, d) {
  const j = i + d;
  if (j < 0 || j >= files.length) return;
  [files[i], files[j]] = [files[j], files[i]];
  renderFiles();
}

function setStatus(msg, type) {
  statusEl.textContent = msg;
  statusEl.className = type || "";
}

// Event listeners
input.addEventListener("change", () => { addFiles(input.files); input.value = ""; });

["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));

drop.addEventListener("drop", e => addFiles(e.dataTransfer.files));

runBtn.addEventListener("click", async () => {
  runBtn.disabled = true;
  setStatus("Working…");
  try {
    const bytes = await current.run(files);
    download(bytes, current.output);
    setStatus("Done! Your download has started.", "ok");
  } catch (err) {
    setStatus("Error: " + err.message, "error");
  }
  runBtn.disabled = files.length < current.min;
});
const $ = (id) => document.getElementById(id);
const canvas = $("view"), ctx = canvas.getContext("2d"), img = new Image();
let start, box, worker, busy = false;

chrome.storage.session.get("shot").then(({ shot }) => (img.src = shot));
img.onload = () => { canvas.width = img.width; canvas.height = img.height; ctx.drawImage(img, 0, 0); };

const point = (e) => {
  const r = canvas.getBoundingClientRect();
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  return { x: clamp((e.clientX - r.left) * canvas.width / r.width, canvas.width),
           y: clamp((e.clientY - r.top) * canvas.height / r.height, canvas.height) };
};
canvas.onpointerdown = (e) => { if (busy) return; start = point(e); box = null; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = (e) => {
  if (!start) return;
  const p = point(e);
  box = [Math.min(start.x, p.x), Math.min(start.y, p.y), Math.abs(p.x - start.x), Math.abs(p.y - start.y)];
  ctx.drawImage(img, 0, 0);
  ctx.strokeStyle = "#ff2d55"; ctx.lineWidth = 3; ctx.strokeRect(...box);
};
canvas.onpointerup = async () => {
  start = null;
  if (!box || box[2] < 10 || box[3] < 10) return;
  busy = true;
  $("status").textContent = "Reading…";
  try {
    // Upscale, greyscale, and make the text dark on a light background
    const k = Math.min(6, Math.max(2, 2400 / box[2]));
    const crop = document.createElement("canvas");
    crop.width = box[2] * k + 40; crop.height = box[3] * k + 40;
    const c = crop.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(img, ...box, 20, 20, box[2] * k, box[3] * k);
    const d = c.getImageData(20, 20, crop.width - 40, crop.height - 40), px = d.data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) {
      px[i] = px[i + 1] = px[i + 2] = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
      sum += px[i];
    }
    const dark = sum / (px.length / 4) < 128;
    if (dark) for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i];
    c.fillStyle = dark ? "rgb(" + [0, 1, 2].map(() => 255 - px[0]) + ")" : "rgb(" + [px[0], px[0], px[0]] + ")";
    c.fillStyle = "#fff"; c.fillRect(0, 0, crop.width, crop.height);
    c.putImageData(d, 20, 20);
    worker ??= await Tesseract.createWorker("eng", 1, {
      workerPath: chrome.runtime.getURL("lib/worker.min.js"),
      corePath: chrome.runtime.getURL("lib/core"),
      langPath: chrome.runtime.getURL("lib/lang"),
      workerBlobURL: false,
    }, { load_system_dawg: "0", load_freq_dawg: "0" }); // no dictionary guessing
    const { data } = await worker.recognize(crop);
    $("text").value = data.text.trim();
    showLinks();
    $("status").textContent = data.text.trim()
      ? "Done. Check links character by character (O/0, l/I/1)."
      : "No text found. Try a tighter box or a sharper frame.";
  } catch (err) {
    $("status").textContent = "Could not read the frame: " + (err.message || err);
  }
  busy = false;
};

function showLinks() {
  const found = $("text").value.match(/(https?:\/\/|www\.|(drive|docs)\.google\.com\/|youtu\.be\/|bit\.ly\/)[^\s<>"]+/gi) || [];
  $("links").replaceChildren(...found.map((raw) => {
    const url = /^https?:/i.test(raw) ? raw : "https://" + raw;
    const li = document.createElement("li"), a = document.createElement("a"), b = document.createElement("button");
    a.href = a.textContent = url; a.target = "_blank";
    b.textContent = "Copy link"; b.onclick = () => copy(url);
    li.append(a, " ", b, fixer(raw));
    return li;
  }));
}
const copy = (t) => navigator.clipboard.writeText(t).then(() => ($("status").textContent = "Copied."));
$("text").oninput = showLinks;
$("copy").onclick = () => copy($("text").value);
$("ai").onclick = () => copy("Explain this in simple words:\n\n" + $("text").value);

// Click a highlighted character to swap it with its lookalike
function fixer(raw) {
  const groups = ["0Oo", "8B", "1lI|", "5S", "2Z", "6G", "9gq", "uv"];
  const row = document.createElement("div");
  row.style.font = "20px ui-monospace,monospace";
  const chars = [...raw];
  chars.forEach((ch, i) => {
    const g = groups.find((x) => x.includes(ch));
    if (!g) return row.append(ch);
    const s = document.createElement("button");
    s.textContent = ch;
    s.style.cssText = "font:inherit;padding:0 2px;margin:1px;background:#ffd60a;color:#000;border:0";
    s.onclick = () => {
      const at = $("text").value.indexOf(chars.join(""));
      if (at < 0) return;
      const old = chars.join("");
      chars[i] = g[(g.indexOf(chars[i]) + 1) % g.length];
      $("text").value = $("text").value.slice(0, at) + chars.join("") + $("text").value.slice(at + old.length);
      showLinks();
    };
    row.append(s);
  });
  return row;
}

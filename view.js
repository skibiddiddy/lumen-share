// Fetches the encrypted pieces of one clip and decrypts them here in the browser.
// The key is in the part of the address after #, which is never sent anywhere.
"use strict";
// The page lives at <account>.github.io, and the clips in that account's lumen-share.
const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
const HOME = `https://raw.githubusercontent.com/${owner ? owner[1] : "Arxhsz"}/lumen-share/`;
const get = (id) => document.getElementById(id);
const [panel, status, loading, stage] = ["panel", "status", "loading", "stage"].map(get);

// Takes the clip off the screen, if it is up, and says why.
function fail(message) {
  stage.hidden = true;
  get("timer").hidden = true;
  get("view").replaceChildren();
  panel.hidden = false;
  panel.classList.remove("busy");
  loading.hidden = true;
  status.textContent = message;
}

async function show() {
  const found = /^#(\d{9,11})\.([0-9a-f]{32})\.(\d{1,2})\.([A-Za-z0-9_-]{43})$/.exec(location.hash);
  if (!found) return fail("This page shows clips shared with Lumen. Open a full share link to see one.");
  const [, expiresText, name, countText, keyText] = found;
  const expires = Number(expiresText), count = Number(countText);
  if (count < 2 || count > 40) return fail("This link is not valid.");
  if (Date.now() / 1000 >= expires) return fail("This link has expired.");
  if (!window.crypto || !crypto.subtle) return fail("This browser cannot open encrypted clips.");

  const raw = Uint8Array.from(atob(keyText.replace(/-/g, "+").replace(/_/g, "/") + "="), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  panel.classList.add("busy");
  loading.hidden = false;
  loading.value = 0;
  const pieces = [];
  for (let index = 0; index < count; index++) {
    status.textContent = "Loading and unlocking...";
    const reply = await fetch(`${HOME}s-${expires}-${name}/${index}`, { cache: "no-store", credentials: "omit" });
    if (!reply.ok) return fail("This clip is no longer shared.");
    // Each piece is tied to its number and the total, so none can be swapped or left out.
    const nonce = new Uint8Array(12), extra = new Uint8Array(8);
    new DataView(nonce.buffer).setUint32(8, index);
    new DataView(extra.buffer).setUint32(0, index);
    new DataView(extra.buffer).setUint32(4, count);
    pieces.push(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: extra }, key, await reply.arrayBuffer()));
    loading.value = (index + 1) / count;
  }

  const about = new DataView(pieces.shift());
  const video = about.getUint8(0) === 1;
  if (Number(about.getBigUint64(1)) !== expires) return fail("This link is not valid.");
  const address = URL.createObjectURL(new Blob(pieces, { type: video ? "video/mp4" : "image/png" }));
  const element = document.createElement(video ? "video" : "img");
  if (video) { element.controls = true; element.autoplay = true; element.muted = false; element.playsInline = true; }
  element.src = address;
  element.alt = "Shared screenshot";
  get("view").append(element);
  stage.classList.toggle("picture", !video);
  stage.hidden = false;
  panel.hidden = true;
  get("about").textContent = `${video ? "Video" : "Screenshot"} shared with Lumen`;

  const save = get("save");
  save.href = address;
  const two = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`;
  save.download = video ? `Lumen clip ${when}.mp4` : `Lumen screenshot ${when}.png`;

  // Count down, and stop showing it the moment it runs out, even if the page was left open.
  const whole = Math.max(expires - Date.now() / 1000, 1);
  const timer = get("timer");
  timer.hidden = false;
  const tick = () => {
    const seconds = Math.ceil(expires - Date.now() / 1000);
    if (seconds <= 0) {
      clearInterval(clock);
      URL.revokeObjectURL(address);
      save.removeAttribute("href");
      return fail("This link has expired.");
    }
    timer.textContent = `Expires in ${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
    get("left").value = Math.min(seconds / whole, 1);
  };
  const clock = setInterval(tick, 500);
  tick();
}

addEventListener("hashchange", () => location.reload());
show().catch(() => fail("Could not open this clip. The link may be incomplete."));

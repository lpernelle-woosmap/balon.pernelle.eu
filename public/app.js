// Gallery page: loads the manifest, renders the sections and opens photos in PhotoSwipe
// (swipe between photos, pinch/double-tap to zoom, drag down to close).
import PhotoSwipe from "/vendor/photoswipe/photoswipe.esm.min.js";

/** @typedef {{ id: string, file: string, width: number, height: number }} Photo */
/** @typedef {{ slug: string, title: string, photos: Photo[] }} Section */

const url = {
  /** @param {string} slug @param {Photo} p */ thumb: (slug, p) => `/photos/${slug}/thumb/${p.id}.webp`,
  /** @param {string} slug @param {Photo} p */ medium: (slug, p) => `/photos/${slug}/medium/${p.id}.webp`,
  /** @param {string} slug @param {Photo} p */ original: (slug, p) => `/photos/${slug}/original/${p.file}`,
};

const ICON_DOWNLOAD = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Phones and tablets can save straight to the photo library through the share sheet. */
const useShareSheet = (() => {
  if (!window.matchMedia("(pointer: coarse)").matches || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([""], "x.jpg", { type: "image/jpeg" })] });
  } catch {
    return false;
  }
})();

/**
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @param {(Node | string)[]} [children]
 */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** One PhotoSwipe slide per photo, across all sections. */
const slides = [];

/** @param {Section} section */
function renderSection(section) {
  const grid = el("div", { class: "grid" });
  for (const photo of section.photos) {
    const img = el("img", {
      src: url.thumb(section.slug, photo),
      alt: `${section.title} — photo ${photo.id}`,
      loading: "lazy",
      decoding: "async",
    });
    const index = slides.push({
      src: url.medium(section.slug, photo),
      msrc: url.thumb(section.slug, photo),
      width: photo.width,
      height: photo.height,
      alt: img.getAttribute("alt"),
      element: img,
      thumbCropped: true,
      original: url.original(section.slug, photo),
      file: photo.file,
      section: section.slug,
      id: photo.id,
    }) - 1;
    const tile = el("button", { class: "tile", style: `--r:${(photo.width / photo.height).toFixed(4)}` }, [img]);
    tile.addEventListener("click", () => openViewer(index));
    grid.append(tile);
  }
  const count = `${section.photos.length} photo${section.photos.length > 1 ? "s" : ""}`;
  return el("section", { class: "gallery-section", id: section.slug }, [
    el("header", { class: "section-header" }, [
      el("h2", {}, [section.title]),
      el("p", { class: "section-meta" }, [count]),
    ]),
    grid,
  ]);
}

/** @param {Section[]} sections */
function render(sections) {
  const gallery = /** @type {HTMLElement} */ (document.getElementById("gallery"));
  const nav = /** @type {HTMLElement} */ (document.getElementById("section-nav"));
  if (sections.length === 0) {
    gallery.replaceChildren(el("p", { class: "status" }, ["Les photos arrivent bientôt !"]));
    return;
  }
  nav.replaceChildren(...sections.map((s) => {
    const link = el("a", { href: `#${s.slug}` }, [s.title]);
    // Scroll without adding history entries, so "back" leaves the gallery instead of jumping between sections.
    link.addEventListener("click", (event) => {
      event.preventDefault();
      document.getElementById(s.slug)?.scrollIntoView({ behavior: "smooth" });
    });
    return link;
  }));
  gallery.replaceChildren(...sections.map(renderSection));
}

/** Last fetched original, so a second tap shares instantly. */
let cachedOriginal = { url: "", file: /** @type {File | null} */ (null) };

/** @param {{ original: string, file: string }} slide */
async function fetchOriginal(slide) {
  if (cachedOriginal.url !== slide.original) {
    const blob = await (await fetch(slide.original)).blob();
    cachedOriginal = { url: slide.original, file: new File([blob], slide.file, { type: "image/jpeg" }) };
  }
  return /** @type {File} */ (cachedOriginal.file);
}

/** @param {HTMLButtonElement} button @param {"idle" | "loading" | "ready"} state */
function setButtonState(button, state) {
  const labels = {
    idle: useShareSheet ? "Enregistrer la photo" : "Télécharger l'original",
    loading: "Préparation…",
    ready: "Touchez pour enregistrer",
  };
  button.dataset.state = state;
  button.disabled = state === "loading";
  button.innerHTML = `${ICON_DOWNLOAD}<span>${labels[state]}</span>`;
}

/** @param {HTMLButtonElement} button @param {{ original: string, file: string }} slide */
async function saveSlide(button, slide) {
  if (!useShareSheet) {
    el("a", { href: slide.original, download: slide.file }).click();
    return;
  }
  setButtonState(button, "loading");
  try {
    const file = await fetchOriginal(slide);
    await navigator.share({ files: [file] });
    setButtonState(button, "idle");
  } catch (error) {
    // Safari drops the tap "permission" if the download took too long: ask for a second tap.
    const name = error instanceof DOMException ? error.name : "";
    setButtonState(button, name === "NotAllowedError" ? "ready" : "idle");
  }
}

/**
 * Gives the open viewer its own history entry: the browser/Android "back" closes it
 * instead of leaving the gallery, and closing it with the UI removes that entry.
 * @param {PhotoSwipe} pswp
 */
function closeOnBack(pswp) {
  history.pushState({ viewer: true }, "");
  let closedByBack = false;
  const onPopState = () => {
    closedByBack = true;
    pswp.close();
  };
  window.addEventListener("popstate", onPopState, { once: true });
  pswp.on("close", () => {
    window.removeEventListener("popstate", onPopState);
    if (!closedByBack && history.state?.viewer) history.back();
  });
}

/** A photo counts as looked at once it has stayed on screen this long, not when it is swiped past. */
const VIEW_DELAY_MS = 1000;
/** Photos already reported since the page was loaded: one count per photo and per visit. */
const reportedViews = new Set();

/**
 * Tells the server a photo was looked at. Statistics only: failures are ignored.
 * @param {{ section: string, id: string }} slide
 */
function reportView(slide) {
  const key = `${slide.section}/${slide.id}`;
  if (reportedViews.has(key)) return;
  reportedViews.add(key);
  fetch("/api/view", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ section: slide.section, photo: slide.id }),
  }).catch(() => undefined);
}

/** @param {PhotoSwipe} pswp */
function trackViews(pswp) {
  let timer = 0;
  // "change" also fires for the first photo, when the viewer opens.
  pswp.on("change", () => {
    clearTimeout(timer);
    const slide = /** @type {any} */ (pswp.currSlide?.data);
    if (slide) timer = setTimeout(() => reportView(slide), VIEW_DELAY_MS);
  });
  pswp.on("close", () => clearTimeout(timer));
}

/** @param {number} index */
function openViewer(index) {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const pswp = new PhotoSwipe({
    dataSource: slides,
    index,
    bgOpacity: 1,
    showHideAnimationType: "zoom",
    maxZoomLevel: 4,
    secondaryZoomLevel: 2.5,
    preload: [1, 2],
    // Keep the photo clear of the download button on phones.
    paddingFn: () => (coarse ? { top: 0, bottom: 96, left: 0, right: 0 } : { top: 30, bottom: 100, left: 70, right: 70 }),
    closeTitle: "Fermer",
    zoomTitle: "Zoomer",
    arrowPrevTitle: "Photo précédente",
    arrowNextTitle: "Photo suivante",
    errorMsg: "La photo n'a pas pu être chargée.",
    indexIndicatorSep: " / ",
  });
  pswp.on("uiRegister", () => {
    pswp.ui?.registerElement({
      name: "save",
      order: 20,
      isButton: true,
      tagName: "button",
      appendTo: "root",
      className: "pswp-save",
      onInit: (button) => {
        setButtonState(/** @type {HTMLButtonElement} */ (button), "idle");
        pswp.on("change", () => setButtonState(/** @type {HTMLButtonElement} */ (button), "idle"));
      },
      onClick: (_event, button) => {
        saveSlide(/** @type {HTMLButtonElement} */ (button), /** @type {any} */ (pswp.currSlide?.data));
      },
    });
  });
  closeOnBack(pswp);
  trackViews(pswp);
  pswp.init();
}

async function init() {
  const response = await fetch("/photos/manifest.json", { cache: "no-cache" });
  if (response.status === 401) {
    location.replace("/login.html");
    return;
  }
  if (response.status === 404) return render([]);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  render((await response.json()).sections);
}

init().catch(() => {
  const gallery = /** @type {HTMLElement} */ (document.getElementById("gallery"));
  gallery.replaceChildren(el("p", { class: "status" }, ["Impossible de charger les photos, réessayez plus tard."]));
});

// Renders the pages from content/*.json, which the CMS at /admin edits.

// The CMS stores image paths as "/images/x.jpg". Strip the leading slash so
// they resolve relative to the page, which also works when the site is served
// from a subpath (e.g. user.github.io/repo/).
const asset = (path) => (path || "").replace(/^\//, "");

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== ""));
  return node;
};

const dimensions = ({ background }) => background && `${background.height} × ${background.width} cm`;

const metaLine = (work) =>
  [work.medium, dimensions(work), work.year].filter(Boolean).join(", ");

const caption = (work) => [
  el("span", { className: "caption-title", textContent: work.title }),
  el("span", { className: "caption-meta", textContent: metaLine(work) }),
];

async function loadJSON(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return res.json();
}

function renderSite(site) {
  const page = document.body.dataset.pageTitle;
  document.title = page ? `${site.name} · ${page}` : site.name;
  document.querySelectorAll('[data-site="name"]').forEach((n) => (n.textContent = site.name));
  document.querySelector("[data-year]").textContent = new Date().getFullYear();

  const about = document.querySelector('[data-site="about"]');
  if (about) {
    about.replaceChildren(
      ...(site.about || "").split(/\n\s*\n/).map((p) => el("p", { textContent: p.trim() }))
    );
  }

  const links = document.querySelector(".contact-links");
  if (links && site.email) {
    links.append(el("li", {}, el("a", { href: `mailto:${site.email}`, textContent: site.email })));
  }
  if (links && site.instagram) {
    const handle = site.instagram.replace(/^@/, "");
    links.append(
      el("li", {}, el("a", { href: `https://instagram.com/${handle}`, textContent: `Instagram @${handle}` }))
    );
  }
}

// Home page: the headline image set in home.json.
function renderFeatured(site) {
  const section = document.querySelector(".featured");
  if (!section || !site.headline_image) return;
  section.replaceChildren(
    el("img", { src: asset(site.headline_image), alt: site.headline_caption || site.name, fetchPriority: "high" }),
    el(
      "div",
      { className: "featured-caption" },
      el("span", { className: "caption-meta", textContent: site.headline_caption })
    )
  );
  trackHeader();
  const onScroll = () => document.documentElement.classList.toggle("scrolled", window.scrollY > 20);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

// The image and header fill the first screen, so the header's height is needed.
// It is measured because the header can wrap.
function trackHeader() {
  const header = document.querySelector(".site-header");
  new ResizeObserver(() =>
    document.documentElement.style.setProperty("--header", `${header.offsetHeight}px`)
  ).observe(header);
}

// About page: a photo of the artist, or a placeholder until one is uploaded.
function renderPortrait(site) {
  const box = document.querySelector(".portrait");
  if (!box) return;
  box.replaceChildren(
    site.portrait
      ? el("img", { src: asset(site.portrait), alt: site.name })
      : el("div", { className: "portrait-empty", textContent: "Photo to come" })
  );
}

const slug = (title) =>
  title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

// "2025–26" from the years of the works.
function years(works) {
  const all = works.flatMap(({ year }) => {
    const found = String(year || "").match(/\d+/g) || [];
    return found.map((y) => (y.length === 2 ? found[0].slice(0, 2) + y : y));
  });
  const [first, last] = [all.sort()[0], all.at(-1)];
  return first === last ? first || "" : `${first}–${last.slice(0, 2) === first.slice(0, 2) ? last.slice(2) : last}`;
}

// Portfolio page: all series, or a single one at portfolio#its-name.
function renderPortfolio(series, name) {
  const root = document.querySelector(".portfolio");
  if (!root) return;
  const lightbox = createLightbox(name);

  const headline = (s) => (s.image ? s : s.artworks[0]);

  // Every grey panel stands for the same width of wall, wide enough for the
  // largest work, so works keep their true relative sizes. 1.12 is the panel's
  // height over its width, as in the CSS.
  const sizes = series.flatMap((s) => [headline(s), ...s.artworks]).map((w) => w.background).filter(Boolean);
  const wall = 1.14 * Math.max(...sizes.map(({ height, width }) => Math.max(width, height / 1.12)));
  const panel = ({ image, background }, props) => {
    const img = el("img", { src: asset(image), ...props });
    if (background) img.style.width = `${(100 * background.width) / wall}%`;
    else img.className = "panel-fill";
    return el("span", { className: "panel" }, img);
  };

  const overview = el(
    "div",
    { className: "grid" },
    ...series.map((s) =>
      el(
        "a",
        { className: "series-card", href: `#${slug(s.title)}` },
        panel(headline(s), { alt: "" }),
        el("h2", { textContent: s.title }),
        el("span", { className: "caption-meta", textContent: years(s.artworks) }),
        el("span", { className: "series-link", textContent: "View series" })
      )
    )
  );

  const page = (s) =>
    el(
      "div",
      {},
      el("a", { className: "back", href: "#", textContent: "← All series" }),
      el("h1", { textContent: s.title }),
      el("p", { className: "caption-meta", textContent: years(s.artworks) }),
      s.text && el("p", { className: "series-text", textContent: s.text }),
      el(
        "ul",
        { className: "grid" },
        ...s.artworks.map((work, i) =>
          el(
            "li",
            {},
            el(
              "button",
              { type: "button", onclick: () => lightbox.open(s.artworks, i) },
              panel(work, { alt: work.title, loading: i < 3 ? "eager" : "lazy" }),
              el("span", { className: "caption" }, ...caption(work))
            )
          )
        )
      )
    );

  const show = () => {
    const current = series.find((s) => `#${slug(s.title)}` === decodeURIComponent(location.hash));
    root.replaceChildren(current ? page(current) : overview);
    document.title = [name, current?.title || "Portfolio"].join(" · ");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  window.addEventListener("hashchange", show);
  show();
}

function createLightbox(name) {
  const dialog = document.querySelector(".lightbox");
  const wall = dialog.querySelector(".lightbox-wall");
  const img = wall.querySelector("img");
  const figure = dialog.querySelector("figure");
  const figcaption = dialog.querySelector("figcaption");
  const fade = { duration: 350, easing: "ease" };
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let items = [];
  let index = 0;

  const show = () => {
    const work = items[index];
    img.src = asset(work.image);
    img.alt = work.title;
    wall.classList.toggle("lightbox-bare", !work.background);
    figcaption.replaceChildren(
      ...caption(work),
      el("span", { className: "copyright", textContent: `© ${name}` })
    );
    const single = items.length < 2;
    dialog.querySelector(".lightbox-prev").hidden = single;
    dialog.querySelector(".lightbox-next").hidden = single;
  };

  // Crossfade: put copies of the current image and caption beneath them, swap
  // in the next work, and fade it in on top. The copies stay solid for the
  // first half, so a browser that is slow to draw the new image never shows a
  // blank frame.
  const ghost = (node) => {
    const copy = node.cloneNode(true);
    const r = node.getBoundingClientRect();
    const f = figure.getBoundingClientRect();
    copy.classList.add("lightbox-fading");
    Object.assign(copy.style, {
      left: `${r.left - f.left}px`,
      top: `${r.top - f.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    figure.append(copy);
    return copy;
  };

  let latest = 0;
  const crossfade = async () => {
    const run = ++latest;
    figure.querySelectorAll(".lightbox-fading").forEach((old) => old.remove());
    if (reduceMotion()) return show();
    const ghosts = [ghost(wall), ghost(figcaption)];
    // Wait until the copy can be drawn, or some browsers show a blank frame.
    await ghosts[0].querySelector("img").decode().catch(() => {});
    if (run !== latest) return; // A newer step has taken over.
    wall.style.opacity = figcaption.style.opacity = 0;
    show();
    await img.decode().catch(() => {});
    wall.style.opacity = figcaption.style.opacity = "";
    wall.animate([{ opacity: 0 }, { opacity: 1 }], fade);
    figcaption.animate([{ opacity: 0 }, { opacity: 1 }], fade);
    ghosts.forEach((old) =>
      old.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { ...fade, fill: "forwards" }).finished.then(
        () => old.remove(),
        () => {}
      )
    );
  };

  const step = (delta) => {
    index = (index + delta + items.length) % items.length;
    crossfade();
  };

  // Fade the whole view in on open and out on close. Escape fades out too.
  const fadeDialog = (from, to) =>
    reduceMotion() ? Promise.resolve() : dialog.animate([{ opacity: from }, { opacity: to }], fade).finished;
  const close = () => fadeDialog(1, 0).then(() => dialog.close());
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  // Stop the page behind from scrolling (and showing a scrollbar) while open.
  dialog.addEventListener("close", () => (document.documentElement.style.overflow = ""));

  dialog.querySelector(".lightbox-close").onclick = close;
  dialog.querySelector(".lightbox-prev").onclick = () => step(-1);
  dialog.querySelector(".lightbox-next").onclick = () => step(1);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });

  return {
    open(list, i) {
      items = list;
      index = i;
      show();
      document.documentElement.style.overflow = "hidden";
      dialog.showModal();
      // Focus the view itself, not the close button, so phones don't
      // highlight the button on open.
      dialog.focus();
      fadeDialog(0, 1);
    },
  };
}

Promise.all(["home", "about", "series"].map((file) => loadJSON(`content/${file}.json`)))
  .then(([home, about, series]) => {
    const site = { ...home, ...about };
    const published = series
      .map((s) => ({ ...s, artworks: (s.artworks || []).filter((w) => w.published !== false) }))
      .filter((s) => s.artworks.length);
    renderSite(site);
    renderFeatured(site);
    renderPortrait(site);
    renderPortfolio(published, site.name);
  })
  .catch((err) => {
    console.error(err);
    document.querySelector("main").prepend(el("p", { textContent: "Sorry, the page could not be loaded." }));
  });

// Se carga una vez desde LayoutBoda.astro para toda la página.
//
// Dos responsabilidades independientes:
// 1. Aparición al entrar en pantalla (título/subtítulo/párrafos/fotos), una
//    sola vez, al 25% visible. Esto siempre necesita JS: una animación ligada
//    al scroll con animation-timeline se repetiría al subir y bajar, y el
//    efecto pedido es "una sola vez".
// 2. Fallback de parallax con IntersectionObserver + rAF + translate3d para
//    navegadores sin soporte de `animation-timeline: view()` (que ya cubre
//    el efecto vía CSS puro en global.css).

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function setupReveal() {
  if (prefersReducedMotion()) return;

  const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
  if (targets.length === 0) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.25 },
  );

  targets.forEach((el) => observer.observe(el));
}

const PARALLAX_SPEED_VAR: Record<string, string> = {
  bg: "--parallax-bg",
  title: "--parallax-title",
  text: "--parallax-text",
  deco: "--parallax-deco",
  milestone: "--parallax-bg",
};

// El título y las fotos de hitos se mueven en sentido contrario al fondo.
const INVERTED_SPEEDS = new Set(["title", "milestone"]);

function setupParallaxFallback() {
  if (prefersReducedMotion()) return;
  if (CSS.supports("animation-timeline", "view()")) return;

  const els = Array.from(document.querySelectorAll<HTMLElement>("[data-parallax-speed]"));
  if (els.length === 0) return;

  const rootStyle = getComputedStyle(document.documentElement);
  const visible = new Set<HTMLElement>();

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          visible.add(el);
        } else {
          visible.delete(el);
          el.style.transform = "";
        }
      }
    },
    { rootMargin: "25% 0px" },
  );

  els.forEach((el) => observer.observe(el));

  let rafId = 0;
  function tick() {
    const viewportHeight = window.innerHeight || 1;
    for (const el of visible) {
      const speedKey = el.dataset.parallaxSpeed || "text";
      const varName = PARALLAX_SPEED_VAR[speedKey] ?? "--parallax-text";
      const speed = parseFloat(rootStyle.getPropertyValue(varName)) || 0;
      const multiplier = speedKey === "milestone" ? 1.4 : 1;

      const rect = el.getBoundingClientRect();
      const elementCenter = rect.top + rect.height / 2;
      // -1 (arriba del todo) .. 0 (centro) .. 1 (abajo del todo)
      const progress = Math.max(-1, Math.min(1, 1 - elementCenter / (viewportHeight / 2)));
      const sign = INVERTED_SPEEDS.has(speedKey) ? -1 : 1;
      const offset = sign * progress * speed * multiplier;

      el.style.transform = `translate3d(0, ${offset}%, 0)`;
    }
    rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);

  document.addEventListener("astro:before-swap", () => cancelAnimationFrame(rafId), { once: true });
}

function setupMotion() {
  setupReveal();
  setupParallaxFallback();
}

setupMotion();
document.addEventListener("astro:after-swap", setupMotion);

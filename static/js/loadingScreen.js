/**
 * Three-Needle Compass Preloader: rotates three needles independently until real assets & fonts
 * are ready, aligns all three to North with a smooth progress bar, then fades into the landing page.
 */
export function runCompassLoader(readyPromise) {
  const el = document.getElementById("compass-loader");
  const fill = document.getElementById("loader-bar-fill");
  const pct = document.getElementById("loader-pct");
  if (!el) return Promise.resolve();

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reducedMotion) {
    el.classList.add("done");
    setTimeout(() => el.remove(), 120);
    return readyPromise;
  }

  let progress = 12;
  const setProgress = (val) => {
    progress = Math.min(100, Math.max(progress, val));
    if (fill) fill.style.width = `${progress}%`;
    if (pct) pct.textContent = `${Math.round(progress)}%`;
  };
  setProgress(18);

  const ticker = setInterval(() => {
    if (progress < 86) {
      setProgress(progress + (88 - progress) * 0.18);
    }
  }, 90);

  const minShow = new Promise((res) => setTimeout(res, 950));

  return Promise.all([readyPromise, minShow]).then(() => {
    clearInterval(ticker);
    el.classList.add("aligned");
    setProgress(100);
    return new Promise((res) => {
      setTimeout(() => {
        el.classList.add("done");
        setTimeout(() => {
          el.remove();
          res();
        }, 420);
      }, 420);
    });
  });
}

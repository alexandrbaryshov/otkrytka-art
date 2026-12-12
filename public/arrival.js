import { playLetterFilm } from './film.js';

const find = id => document.getElementById(id);
const shell = find('shell');
let finishArrival;

export function startArrival() {
  if (finishArrival) return;
  const film = find("arrival-film");
  const video = find("arrival-video");
  const trigger = document.activeElement;

  const destination = document.body.dataset.step;
  video.poster = video.dataset.poster;
  shell.inert = true;
  film.hidden = false;
  film.querySelector("button").focus({ preventScroll:true });
  film.querySelector("button").onclick = () => finishArrival?.();
  finishArrival = playLetterFilm(film, video, video.dataset.src, () => {
    if (video.ended && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const veil = document.createElement("div");
      veil.style.cssText = "position:fixed;inset:0;background:white;z-index:9;pointer-events:none";
      document.body.append(veil);
      veil.animate([{ opacity: 1 }, { opacity: 0 }], 540).onfinish = () => veil.remove();
      if (destination === "recipient") {
        const elements = shell.querySelectorAll(".recipient-copy > *, .hero-gallery");
        elements.forEach((element, index) => element.animate([
          { translate: "0 18px", opacity: 0 },
          { translate: "0 -3px", opacity: 1, offset: 0.74 },
          { translate: "0 0", opacity: 1 }
        ], { duration: 640, delay: index * 45, easing: "ease-out", fill: "backwards" }));
      }
    }
    film.hidden = true;
    shell.inert = false;
    finishArrival = null;
    const title = document.querySelector('[data-screen="' + destination + '"] h1');
    (trigger?.classList.contains("replay") ? trigger : title)?.focus({preventScroll:true});
  });
}

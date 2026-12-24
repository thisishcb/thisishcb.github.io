/* Small site behaviours. */
(() => {
  "use strict";

  // Mondrian blocks: click an empty block to repaint it.
  const palette = ["b-red", "b-yellow", "b-blue", "b-white"];
  document.querySelectorAll(".m-blank").forEach((cell) => {
    cell.addEventListener("click", () => {
      const now = palette.findIndex((c) => cell.classList.contains(c));
      cell.classList.remove(...palette);
      cell.classList.add(palette[(now + 1) % palette.length]);
    });
  });

  // Publication list follows the metro legend.
  const timeline = document.querySelector("[data-pub-timeline]");
  if (timeline) {
    const status = document.querySelector("[data-filter-status]");
    const total = timeline.querySelectorAll(".pub").length;
    document.addEventListener("metro:line", (e) => {
      const { line, name } = e.detail;
      let shown = 0;
      timeline.querySelectorAll(".pub").forEach((pub) => {
        const ok = !line || pub.dataset.lines.split(" ").includes(line);
        pub.hidden = !ok;
        if (ok) shown++;
      });
      timeline.querySelectorAll("[data-year-group]").forEach((g) => {
        g.hidden = !g.querySelector(".pub:not([hidden])");
      });
      if (status) status.textContent = line ? `Showing ${shown} of ${total} works on the ${name} line` : `Showing all ${total} works`;
    });
  }
})();

/* Small site behaviours. */
(() => {
  "use strict";

  // The publication list follows the theme chosen under the research plot.
  const timeline = document.querySelector("[data-pub-timeline]");
  if (!timeline) return;
  const status = document.querySelector("[data-filter-status]");
  const total = timeline.querySelectorAll(".pub").length;
  document.addEventListener("research:line", (e) => {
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
    if (status) status.textContent = line ? `Showing ${shown} of ${total} works in ${name}` : `Showing all ${total} works`;
  });
})();

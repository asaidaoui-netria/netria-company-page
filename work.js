// Work page: on wide screens the pinned preview follows the work under the pointer or the
// keyboard focus (works without a preview keep the last one). Sterope's demo plays only while it
// is on screen and shown, and never with reduced motion (its poster stays).
const works = document.querySelectorAll(".work-list > li");
const demos = [...document.querySelectorAll(".stage-sterope video")];
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
const inView = new Set();

const syncDemos = () => {
    demos.forEach((video) => {
        if (motion.matches && inView.has(video) && video.checkVisibility?.({ visibilityProperty: true })) {
            video.play().catch(() => {});
        } else {
            video.pause();
        }
    });
};

if (demos.length) {
    const seen = new IntersectionObserver((entries) => {
        entries.forEach((entry) => (entry.isIntersecting ? inView.add(entry.target) : inView.delete(entry.target)));
        syncDemos();
    });
    demos.forEach((video) => seen.observe(video));
    motion.addEventListener("change", syncDemos);
}

works.forEach((work) => {
    const show = () => {
        const panes = document.querySelectorAll(".work-pane > div");
        if (![...panes].some((pane) => pane.dataset.work === work.dataset.work)) {
            return;
        }
        works.forEach((other) => other.classList.toggle("is-on", other === work));
        panes.forEach((pane) => pane.classList.toggle("is-on", pane.dataset.work === work.dataset.work));
        syncDemos();
    };
    work.addEventListener("mouseenter", show);
    work.addEventListener("focusin", show);
});

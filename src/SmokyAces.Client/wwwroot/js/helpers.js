window.smokyScrollBottom = id => {
    const el = document.getElementById(id);
    if (el) el.scrollTop = el.scrollHeight;
};
window.smokyIsNarrow = () => window.innerWidth < 900 || window.innerHeight < 560;

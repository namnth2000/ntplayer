try {
  document.documentElement.dataset.theme = localStorage.getItem("ntplayer:theme") || "dark";
} catch {}

// Applies the saved (or system) light/dark theme before the page paints,
// so there is no white flash in dark mode. Loaded in <head>, not as a module.
(function () {
  var saved = localStorage.getItem("reviewer:theme");
  var theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
})();

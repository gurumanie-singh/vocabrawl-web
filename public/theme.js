// Runs before anything is drawn, so a chosen light or dark look doesn't flash. See src/ui/theme.ts.
try {
  const theme = JSON.parse(localStorage.getItem('vocabrawl.theme'));
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // Storage is off. The device's own setting is used.
}

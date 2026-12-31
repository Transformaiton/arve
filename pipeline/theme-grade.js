// Live preview grades, matching the style-card stills. Applied in the browser only;
// the finished video still gets its grade at make time.
export const THEME_FILTER = {
  modern: 'contrast(1.28) saturate(0.78) brightness(0.96)',
  minimal: 'contrast(0.72) saturate(0.22) brightness(1.1)',
  gta6: 'contrast(1.38) saturate(1.9) hue-rotate(16deg) brightness(1.05)',
  editorial: 'contrast(1.06) saturate(0.38) brightness(1.08)',
  glass: 'contrast(1.08) saturate(1.18) brightness(1.1)',
  fashion: 'contrast(1.34) saturate(0.62) brightness(0.95)',
  futuristic: 'contrast(1.32) saturate(1.45) hue-rotate(-24deg)',
  comic: 'contrast(1.55) saturate(1.75)',
  lifestyle: 'contrast(0.94) saturate(1.08) brightness(1.08)',
  historical: 'grayscale(1) contrast(1.18) brightness(1.06)',
  grunge: 'contrast(1.45) saturate(0.38) brightness(0.92)',
  horror: 'contrast(1.5) saturate(0.12) brightness(0.82)',
  'lines-of-light': 'contrast(1.28) saturate(1.25) hue-rotate(28deg)',
  psychedelic: 'contrast(1.28) saturate(1.95) hue-rotate(48deg)',
  chalkboard: 'contrast(1.08) saturate(0.42) hue-rotate(40deg)',
};

export function themeFilter(theme) {
  return THEME_FILTER[theme] || 'contrast(1.08) saturate(1.05)';
}

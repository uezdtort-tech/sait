// WCAG 2.1 contrast check for oklch() colors used in CONDITERA footer/header
// oklch -> oklab -> linear sRGB -> sRGB gamma -> relative luminance -> contrast

function oklchToOklab(L, C, Hdeg) {
  const h = (Hdeg * Math.PI) / 180;
  return [L, C * Math.cos(h), C * Math.sin(h)];
}

// Oklab -> linear sRGB (Bjorn Ottosson's matrices)
function oklabToLinearSrgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function linToGamma(c) {
  c = Math.min(1, Math.max(0, c));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function oklchToSrgb(L, C, H) {
  const [l, a, b] = oklchToOklab(L, C, H);
  return oklabToLinearSrgb(l, a, b).map(linToGamma); // [r,g,b] 0..1 gamma-encoded
}

function relLuminance(rgbGamma) {
  const [r, g, b] = rgbGamma.map((c) => {
    const lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return lin;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fgL, bgL) {
  const [hi, lo] = fgL > bgL ? [fgL, bgL] : [bgL, fgL];
  return (hi + 0.05) / (lo + 0.05);
}

function blend(fgRGB, alpha, bgRGB) {
  // CSS sRGB blending (gamma space)
  return fgRGB.map((c, i) => c * alpha + bgRGB[i] * (1 - alpha));
}

// --- Backgrounds ---
const bgTop = oklchToSrgb(0.245, 0.02, 40);
const bgBottom = oklchToSrgb(0.21, 0.02, 38);
const accent = oklchToSrgb(0.45, 0.12, 20); // radial 35% opacity, top-right corner
const white = [1, 1, 1];

// worst-case (lightest) footer bg: accent over bgTop in top-right zone
const bgAccentZone = blend(accent, 0.35, bgTop);
// chip bg: white 10% over bgTop (also over accent zone as worst case)
const bgChip = blend(white, 0.10, bgTop);
const bgChipAccent = blend(white, 0.10, bgAccentZone);

const L = {
  bgTop: relLuminance(bgTop),
  bgAccentZone: relLuminance(bgAccentZone),
  bgChip: relLuminance(bgChip),
  bgChipAccent: relLuminance(bgChipAccent),
};

const texts = {
  "desc/copyright oklch(0.70 0.02 65)": oklchToSrgb(0.70, 0.02, 65),
  "footer-link oklch(0.80 0.02 70)": oklchToSrgb(0.80, 0.02, 70),
  "heading oklch(0.92 0.012 80)": oklchToSrgb(0.92, 0.012, 80),
  "chips oklch(0.85 0.02 75)": oklchToSrgb(0.85, 0.02, 75),
};

const rows = [];
for (const [name, rgb] of Object.entries(texts)) {
  const Lt = relLuminance(rgb);
  const pairs = name.includes("chips")
    ? [["chip (white/10)", L.bgChip], ["chip (white/10 + accent)", L.bgChipAccent]]
    : [["footer-bg-top", L.bgTop], ["footer-bg-accent-zone", L.bgAccentZone]];
  for (const [bn, Lb] of pairs) {
    const r = contrast(Lt, Lb);
    rows.push({ text: name, bg: bn, ratio: r });
  }
}

console.log("=== WCAG 2.1 contrast (AA: 4.5 normal, 3.0 large) ===");
for (const r of rows) {
  const passN = r.ratio >= 4.5 ? "PASS-normal" : "FAIL-normal";
  const passL = r.ratio >= 3 ? "PASS-large" : "FAIL-large";
  console.log(
    `${r.text}  on  ${r.bg}  =>  ${r.ratio.toFixed(2)}:1  [${passN} | ${passL}]`
  );
}

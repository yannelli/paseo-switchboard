function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const value = parseInt(color.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const light = {
  canvas: "#F6F6F4", paper: "#FFFFFF", field: "#E8E8E4", subtle: "#F6F6F4",
  selected: "#EAEAE6", selectedInk: "#1D1E1A", primary: "#242521", onPrimary: "#FFFFFF",
  divider: "#DFDFDA", outline: "#D6D7D1", muted: "#666760", copy: "#444641",
  amber: "#915C09", red: "#BD302F", accent: "#ED5127", review: "#7052AC",
};
const dark: typeof light = {
  canvas: "#18191A", paper: "#202123", field: "#303234", subtle: "#2A2C2E",
  selected: "#2A2C2E", selectedInk: "#F6F6F4", primary: "#F2F2EF", onPrimary: "#191A1A",
  divider: "#353637", outline: "#424446", muted: "#AAACA8", copy: "#D3D4D1",
  amber: "#EFBB63", red: "#FF888D", accent: "#FF754A", review: "#B99AEF",
};

export function palette(surface: string): typeof light {
  return luminance(surface) < 0.18 ? dark : light;
}

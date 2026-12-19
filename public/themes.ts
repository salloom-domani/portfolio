export const themes = [
  {
    n: 'Catppuccin Mocha',
    crust: '#11111b',
    base: '#1e1e2e',
    mantle: '#181825',
    surface0: '#313244',
    surface1: '#45475a',
    text: '#cdd6f4',
    subtext1: '#bac2de',
    subtext0: '#a6adc8',
    accent: '#89b4fa',
    second: '#fab387',
    kw: '#cba6f7',
    prop: '#b4befe',
    str: '#a6e3a1',
    num: '#fab387',
    red: '#f38ba8',
    yellow: '#f9e2af',
  },
  {
    n: 'Catppuccin Macchiato',
    crust: '#181926',
    base: '#24273a',
    mantle: '#1e2030',
    surface0: '#363a4f',
    surface1: '#494d64',
    text: '#cad3f5',
    subtext1: '#b8c0e0',
    subtext0: '#a5adcb',
    accent: '#8aadf4',
    second: '#f5a97f',
    kw: '#c6a0f6',
    prop: '#b7bdf8',
    str: '#a6da95',
    num: '#f5a97f',
    red: '#ed8796',
    yellow: '#eed49f',
  },
  {
    n: 'Catppuccin Frappé',
    crust: '#232634',
    base: '#303446',
    mantle: '#292c3c',
    surface0: '#414559',
    surface1: '#51576d',
    text: '#c6d0f5',
    subtext1: '#b5bfe2',
    subtext0: '#a5adce',
    accent: '#8caaee',
    second: '#ef9f76',
    kw: '#ca9ee6',
    prop: '#babbf1',
    str: '#a6d189',
    num: '#ef9f76',
    red: '#e78284',
    yellow: '#e5c890',
  },
  {
    n: 'Catppuccin Latte',
    crust: '#dce0e8',
    base: '#eff1f5',
    mantle: '#e6e9ef',
    surface0: '#ccd0da',
    surface1: '#bcc0cc',
    text: '#4c4f69',
    subtext1: '#5c5f77',
    subtext0: '#6c6f85',
    accent: '#1e66f5',
    second: '#fe640b',
    kw: '#8839ef',
    prop: '#7287fd',
    str: '#40a02b',
    num: '#fe640b',
    red: '#d20f39',
    yellow: '#df8e1d',
  },
  {
    n: 'Tokyo Night',
    crust: '#101018',
    base: '#1a1b26',
    mantle: '#16161e',
    surface0: '#292e42',
    surface1: '#414868',
    text: '#c0caf5',
    subtext1: '#a9b1d6',
    subtext0: '#9aa5ce',
    accent: '#7aa2f7',
    second: '#ff9e64',
    kw: '#bb9af7',
    prop: '#73daca',
    str: '#9ece6a',
    num: '#ff9e64',
    red: '#f7768e',
    yellow: '#e0af68',
  },
  {
    n: 'Tokyo Night Storm',
    crust: '#1a1d2c',
    base: '#24283b',
    mantle: '#1f2335',
    surface0: '#292e42',
    surface1: '#414868',
    text: '#c0caf5',
    subtext1: '#a9b1d6',
    subtext0: '#9aa5ce',
    accent: '#7aa2f7',
    second: '#ff9e64',
    kw: '#bb9af7',
    prop: '#73daca',
    str: '#9ece6a',
    num: '#ff9e64',
    red: '#f7768e',
    yellow: '#e0af68',
  },
  {
    n: 'Tokyo Night Moon',
    crust: '#191b29',
    base: '#222436',
    mantle: '#1e2030',
    surface0: '#2f334d',
    surface1: '#444a73',
    text: '#c8d3f5',
    subtext1: '#b4c2f0',
    subtext0: '#a9b8e8',
    accent: '#82aaff',
    second: '#ff966c',
    kw: '#c099ff',
    prop: '#4fd6be',
    str: '#c3e88d',
    num: '#ff966c',
    red: '#ff757f',
    yellow: '#ffc777',
  },
  {
    n: 'Tokyo Night Day',
    crust: '#d0d5e3',
    base: '#e1e2e7',
    mantle: '#e9e9ed',
    surface0: '#c4c8da',
    surface1: '#a8aecb',
    text: '#3760bf',
    subtext1: '#3b4a80',
    subtext0: '#4a5582',
    accent: '#2e7de9',
    second: '#b15c00',
    kw: '#9854f1',
    prop: '#118c74',
    str: '#587539',
    num: '#b15c00',
    red: '#f52a65',
    yellow: '#8c6c3e',
  },
]

export function palette(theme: (typeof themes)[number]) {
  const c: Record<string, string> = { ...theme, green: theme.str }
  const h2 = (h: string) => {
    const n = parseInt(h.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255]
  }
  const mix = (a: string, b: string, t: number) => {
    const A = h2(a),
      B = h2(b)
    return (
      '#' +
      A.map((v, i) =>
        Math.round(v + (B[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      ).join('')
    )
  }
  const lum = (h: string) =>
    h2(h)
      .map((x) => {
        x /= 255
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
      })
      .reduce((s, x, j) => s + x * [0.2126, 0.7152, 0.0722][j], 0)
  const light = lum(c.base) > 0.5,
    ol = light ? c.text : c.crust,
    W = '#ffffff'
  const d = light
    ? [mix(c.surface1, c.subtext0, 0.55), mix(c.surface1, c.subtext0, 0.25), c.surface1, c.surface0]
    : [
        mix(c.surface0, c.accent, 0.12),
        mix(c.surface1, '#6396c4', 0.25),
        mix(c.surface1, '#94bfe1', 0.39),
        mix(c.surface1, c.text, 0.68),
      ]
  // A cool steel cast, with the same contrast hierarchy in each theme.
  const fl0 = light ? c.base : mix(c.base, '#175983', 0.08),
    fl1 = light ? c.mantle : mix(fl0, c.accent, 0.086),
    wl0 = light ? mix(c.surface0, c.surface1, 0.5) : c.mantle,
    wl1 = light ? c.surface0 : mix(fl0, c.accent, 0.057)
  const acc = c.accent,
    aL = lum(acc) > 0.25 ? acc : mix(acc, W, 0.4)
  const o: Record<string, string> = {
    ol,
    d1: d[0],
    d2: d[1],
    d3: d[2],
    d4: d[3],
    fl0,
    fl1,
    wl0,
    wl1,
    wl2: mix(wl1, d[1], 0.5),
    sh: mix(fl0, ol, 0.5),
    lsh: fl1,
    aD: light ? mix(acc, '#06124a', 0.35) : mix(acc, '#142851', 0.62),
    neon: mix(aL, '#71faff', 0.77),
    aM: acc,
    aL,
    aH: mix(aL, W, 0.67),
    glass: '#141826',
    W: '#f4f6fb',
    vH: '#2c3554',
    scan: '#1a2136',
  }
  o.d0 = mix(o.d1, ol, 0.5)
  o.aX = mix(aL, o.aD, 0.4)
  ;['second', 'green', 'red', 'yellow', 'kw', 'prop'].forEach((k) => {
    const x = c[k],
      p = k.slice(0, 2)
    o[p + 'D'] = mix(x, ol, k === 'second' ? 0.5 : 0.45)
    o[p + 'M'] = x
    o[p + 'L'] = mix(x, W, 0.45)
  })
  return o
}

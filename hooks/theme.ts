// Pure conversion: a Doki theme -> Claude Code theme JSON, Windows Terminal scheme, shared accent record.
import type { Accent, DokiTheme, TermcnRaw } from '../types'
import { TERMCN_EXTRA_RAW } from './termcn-extra-themes'
import { TERMCN_RAW } from './termcn-themes'
import { THEMES as DOKI_THEMES } from './themes'

export const WT_PROFILE_GUID = '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}'

// Doki "Ram": the default theme, and the fallback when the accent file is missing.
export const RAM_ACCENT: Accent = {
  name: 'Ram',
  dark: true,
  accent: '#e594bf',
  accent2: '#a1e9ff',
  muted: '#ab7b9d',
  text: '#F8F8F2',
  subtle: '#666879',
}

// Tokens that must stay with the daltonized (color-blind-safe) base: never overridden.
export const PROTECTED_TOKEN = /^(diff|success$|error$)/

type Rgb = [number, number, number]

const parse = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const format = (rgb: readonly number[]): string =>
  '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')

/** Blend `a` toward `b` by `t` (0..1). */
export function mix(a: string, b: string, t: number): string {
  const A = parse(a)
  const B = parse(b)
  return format(A.map((v, i) => v + ((B[i] ?? v) - v) * t))
}

/** Shift HSL lightness by `delta` (-1..1), keeping hue and saturation. */
export function lightness(hex: string, delta: number): string {
  const [r, g, b] = parse(hex).map(v => v / 255) as Rgb
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  let l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h /= 6
  }
  l = Math.max(0, Math.min(1, l + delta))
  if (s === 0) return format([l * 255, l * 255, l * 255])
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return format([channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255])
}

/** Relative luminance (0..1) of a #rrggbb color. */
export function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map(v => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio (1..21) between two #rrggbb colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// The lowest contrast a termcn theme's subtle text gets against its background.
// Doki themes' own subtle colors have a median of about 3.0.
export const SUBTLE_CONTRAST = 2.5

/** The first blend of bg toward fg that reaches SUBTLE_CONTRAST: dim, but still readable. */
function readableSubtle(bg: string, fg: string): string {
  for (let t = 0.05; t < 1; t += 0.05) {
    const c = mix(bg, fg, t)
    if (contrast(bg, c) >= SUBTLE_CONTRAST) return c
  }
  return fg
}

// The lowest contrast text gets against a light theme's background. Doki light themes keep
// dark-theme role colors (subtle #aaaaaa, warning #EFA554): 1.5 to 2.8:1 on a light page.
export const TEXT_CONTRAST = 7
export const ROLE_CONTRAST = 4.5
export const LIGHT_SUBTLE_CONTRAST = 3.5

/** `color` darkened (light `bg`) or lightened (dark `bg`) in 1% steps until it reaches `min`; unchanged if it already does. */
export function readableOn(bg: string, color: string, min: number): string {
  const step = luminance(bg) < 0.5 ? 0.01 : -0.01
  for (let i = 0; i <= 100; i++) {
    const c = i === 0 ? color : lightness(color, step * i)
    if (contrast(bg, c) >= min) return c
  }
  return step < 0 ? '#000000' : '#ffffff'
}

/** A termcn theme as the picker's theme: termcn has no ANSI palette, so the roles stand in for it. */
export function toTermcnTheme(raw: TermcnRaw): DokiTheme {
  const k = raw.colors
  const dark = luminance(k.background) < 0.5
  return {
    name: raw.name,
    slug: `termcn-${raw.slug}`,
    dark,
    source: 'termcn',
    colors: {
      bg: k.background,
      fg: k.foreground,
      accent: k.accent,
      muted: k.mutedForeground,
      // termcn `muted` is a background tint, not a text color: as subtle text it was near-invisible.
      subtle: readableSubtle(k.background, k.foreground),
      selection: k.selection,
      widget: lightness(k.background, dark ? 0.04 : -0.04),
      cursor: k.focusRing,
      red: k.error,
      green: k.success,
      yellow: k.warning,
      blue: k.info,
      magenta: k.secondary,
      cyan: k.info,
      error: k.error,
      interface: k.info,
      purple: k.primary,
      func: k.primary,
      constant: k.success,
      cls: k.warning,
      bool: k.accent,
    },
  }
}

/** The generated termcn themes plus the hand-written light ones, one per slug, sorted by name. */
export const TERMCN_ALL_RAW: readonly TermcnRaw[] = [...new Map([...TERMCN_RAW, ...TERMCN_EXTRA_RAW].map(r => [r.slug, r] as const)).values()].sort(
  (a, b) => a.name.localeCompare(b.name),
)

export const THEMES: readonly DokiTheme[] = [...DOKI_THEMES, ...TERMCN_ALL_RAW.map(toTermcnTheme)]

/** The label a theme goes by in names and toasts: "Doki Ram", "termcn Dracula", "VS Code Cute". */
export const sourceLabel = (theme: DokiTheme): string => (theme.source === 'termcn' ? 'termcn' : theme.source === 'vscode' ? 'VS Code' : 'Doki')

/** The Claude Code theme preference for a theme: custom:doki-ram, custom:termcn-dracula, custom:vscode-webfreak-cute-theme-cute. */
export const preferenceOf = (theme: DokiTheme): string => (theme.source === 'termcn' || theme.source === 'vscode' ? `custom:${theme.slug}` : `custom:doki-${theme.slug}`)

/**
 * The one theme file the picker rewrites at each pick (~/.claude/themes/doki-theme-picker.json) and the preference
 * that names it. Claude Code reads the theme preference only at start or from /theme, but it reloads a custom theme
 * file when the file changes (seen in 2.1.302): a preference that always names this file shows each pick at once.
 */
export const LIVE_SLUG = 'doki-theme-picker'
export const LIVE_PREFERENCE = `custom:${LIVE_SLUG}`

/** The name /theme shows for the live file: the theme's own name with " (picker)". */
const liveName = (theme: DokiTheme): string => `${sourceLabel(theme)} ${theme.name} (picker)`

export type ClaudeTheme = { name: string; base: 'dark-daltonized' | 'light-daltonized'; overrides: Record<string, string> }

/** The live file's copy of a theme: the same colors as its own file, a name that tells the two apart in /theme. */
export function toLiveTheme(theme: DokiTheme): ClaudeTheme {
  return { ...toClaudeTheme(theme), name: liveName(theme) }
}

/** The slug of the theme the live file holds, by its name; "" when the text is not a live file of a known theme. */
export function slugOfLiveTheme(text: string | undefined, themes: readonly DokiTheme[] = THEMES): string {
  try {
    const name = (JSON.parse(text ?? '') as { name?: unknown }).name
    return themes.find(t => liveName(t) === name)?.slug ?? ''
  } catch {
    return ''
  }
}

/** The same tokens ~/.claude/themes/doki-ram.json sets, sourced from the theme's own colors. */
export function toClaudeTheme(theme: DokiTheme): ClaudeTheme {
  const c = theme.colors
  // Dark themes lift message backgrounds toward light; light themes push them toward dark.
  const lift = (d: number) => lightness(c.bg, theme.dark ? d : -d)
  const ink = (hex: string, min = ROLE_CONTRAST) => inkFor(theme, hex, min)
  return {
    name: `${sourceLabel(theme)} ${theme.name}`,
    base: theme.dark ? 'dark-daltonized' : 'light-daltonized',
    overrides: {
      claude: ink(c.accent),
      text: ink(c.fg, TEXT_CONTRAST),
      inverseText: c.widget,
      inactive: ink(c.muted),
      subtle: ink(c.subtle, LIGHT_SUBTLE_CONTRAST),
      suggestion: ink(c.interface),
      permission: ink(c.purple),
      remember: ink(c.func),
      warning: ink(c.yellow),
      merged: ink(c.purple),
      promptBorder: c.selection,
      planMode: ink(c.cyan),
      autoAccept: ink(c.func),
      bashBorder: c.yellow,
      ide: ink(c.constant),
      fastMode: ink(c.cls),
      effortUltra: ink(c.bool),
      userMessageBackground: lift(0.033),
      userMessageBackgroundHover: lift(0.065),
      bashMessageBackgroundColor: mix(c.bg, c.yellow, 0.03),
      memoryBackgroundColor: mix(c.bg, c.purple, 0.065),
      selectionBg: c.selection,
      rate_limit_fill: c.accent,
      rate_limit_empty: lift(0.08),
      briefLabelYou: ink(c.interface),
      briefLabelClaude: ink(c.accent),
    },
  }
}

/** A text color as the theme shows it: light themes darken it to `min` contrast; dark themes keep the source color. */
function inkFor(theme: DokiTheme, hex: string, min: number): string {
  return theme.dark ? hex : readableOn(theme.colors.bg, hex, min)
}

export type WtScheme = Record<string, string>

/**
 * Windows Terminal color scheme. Doki ships 6 terminal.ansi* colors (red..cyan); the rest
 * come from the same keys the hand-made "Doki Ram" scheme used.
 */
export function toWtScheme(theme: DokiTheme): WtScheme {
  const c = theme.colors
  const up = (hex: string) => hex.toUpperCase()
  return {
    name: `${sourceLabel(theme)} ${theme.name}`,
    background: up(c.bg),
    foreground: up(c.fg),
    cursorColor: up(c.cursor),
    selectionBackground: up(c.selection),
    black: up(theme.dark ? c.widget : c.fg),
    red: up(c.red),
    green: up(c.green),
    yellow: up(c.yellow),
    blue: up(c.blue),
    purple: up(c.func),
    cyan: up(c.cyan),
    // Light themes: shells print plain text in ANSI white (PSReadLine's default token is ESC[37m),
    // so white and brightWhite must be readable on the light background, not a background tint.
    white: up(c.fg),
    brightBlack: up(c.subtle),
    brightRed: up(c.error),
    brightGreen: up(c.constant),
    brightYellow: up(c.cls),
    brightBlue: up(c.purple),
    brightPurple: up(c.bool),
    brightCyan: up(c.interface),
    brightWhite: theme.dark ? '#FFFFFF' : up(c.fg),
  }
}

// Warp's custom theme files in %APPDATA%\warp\Warp\data\themes. Warp does not reload a theme file that changes,
// so each pick writes the other file and points settings.toml at it; Warp reloads settings.toml at once.
export const WARP_FILES = ['doki-theme-picker-a.yaml', 'doki-theme-picker-b.yaml'] as const
export const warpThemeName = (theme: DokiTheme) => `Doki: ${theme.name}`

/** The theme file the next pick writes: the one settings.toml does not name now. */
export function nextWarpFile(settings: string | undefined): (typeof WARP_FILES)[number] {
  return settings?.includes(`path = "${WARP_FILES[0]}"`) ? WARP_FILES[1] : WARP_FILES[0]
}

/** Warp's settings.toml with [appearance.themes] set to the custom theme in `file`; other lines stay as they are. */
export function updateWarpSettings(settings: string | undefined, file: string, name: string): string {
  const line = `theme = { custom = { name = ${JSON.stringify(name)}, path = ${JSON.stringify(file)} } }`
  const lines = (settings ?? '').split(/\r?\n/)
  const start = lines.findIndex(l => l.trim() === '[appearance.themes]')
  if (start < 0) {
    const body = (settings ?? '').replace(/\s*$/, '')
    return `${body}${body ? '\n\n' : ''}[appearance.themes]\nsystem_theme = false\n${line}\n`
  }
  let end = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l))
  if (end < 0) end = lines.length
  const kept = lines.slice(start + 1, end).filter(l => l.trim() !== '' && !/^\s*(theme|system_theme)\s*=/.test(l))
  const out = [...lines.slice(0, start + 1), 'system_theme = false', line, ...kept]
  if (end < lines.length) out.push('')
  return [...out, ...lines.slice(end)].join('\n')
}

/** A Warp custom theme (YAML), with the same 16 terminal colors as the Windows Terminal scheme. */
export function toWarpTheme(theme: DokiTheme): string {
  const s = toWtScheme(theme)
  const ansi = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
  const key = (name: string, bright: boolean) => {
    const base = name === 'magenta' ? 'purple' : name
    return bright ? `bright${base[0]!.toUpperCase()}${base.slice(1)}` : base
  }
  const block = (bright: boolean) => ansi.map(n => `    ${n}: '${s[key(n, bright)]}'`).join('\n')
  return [
    `# ${s.name}, written by doki-theme-picker. Each pick rewrites this file.`,
    `name: ${JSON.stringify(warpThemeName(theme))}`,
    `accent: '${theme.colors.accent.toUpperCase()}'`,
    `cursor: '${s.cursorColor}'`,
    `background: '${s.background}'`,
    `foreground: '${s.foreground}'`,
    `details: ${theme.dark ? 'darker' : 'lighter'}`,
    `terminal_colors:`,
    `  normal:`,
    block(false),
    `  bright:`,
    block(true),
    '',
  ].join('\n')
}

// Herdr app (~/.config/herdr-app). Its theme menu pick beats settings.json "theme", so the picker also writes every
// UI color to settings.json "colors": those apply on top of any theme, live, for terminals and panels alike.
export const HERDR_THEME = 'doki-theme-picker'

/** Every Herdr UI color by its theme name, from the same colors as the Windows Terminal scheme. */
export function toHerdrColors(theme: DokiTheme): Record<string, string> {
  const c = theme.colors
  const s = toWtScheme(theme)
  const lc = (hex: string) => hex.toLowerCase()
  const step = (delta: number) => lc(lightness(c.bg, theme.dark ? delta : -delta))
  const ansi = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white']
  const colors: Record<string, string> = {
    background: lc(c.bg),
    surface: lc(c.bg),
    // Doki themes carry Doki's own panel colors; termcn and VS Code themes have none, so steps of bg stand in.
    canvas: lc(c.frame ?? lightness(c.bg, -0.02)),
    chrome: lc(c.sidebar ?? c.widget),
    popover: lc(c.popup ?? step(0.03)),
    raised: lc(c.button ?? step(0.05)),
    hover: lc(c.hover ?? step(0.07)),
    selected: lc(c.selection),
    border: lc(c.border ?? step(0.1)),
    input: lc(c.input ?? step(0.03)),
    foreground: lc(c.fg),
    muted: lc(readableOn(c.bg, c.muted, ROLE_CONTRAST)),
    dim: lc(readableOn(c.bg, c.subtle, SUBTLE_CONTRAST)),
    accent: lc(c.accent),
    accent_foreground: contrast(c.accent, '#ffffff') >= contrast(c.accent, '#000000') ? '#ffffff' : '#000000',
    solid: lc(c.fg),
    solid_foreground: lc(c.bg),
    selection: lc(c.selection),
  }
  ansi.forEach((name, i) => {
    colors[`ansi${i}`] = lc(s[name]!)
    colors[`ansi${i + 8}`] = lc(s[`bright${name[0]!.toUpperCase()}${name.slice(1)}`]!)
  })
  return colors
}

/** A Herdr theme file (themes/<name>.json): the terminal colors, with the UI colors as overrides. */
export function toHerdrTheme(theme: DokiTheme): string {
  const colors = toHerdrColors(theme)
  const ansi = Array.from({ length: 16 }, (_, i) => colors[`ansi${i}`])
  const ui = Object.fromEntries(Object.entries(colors).filter(([k]) => !/^(ansi\d+|background|foreground|selection)$/.test(k)))
  const file = { background: colors.background, foreground: colors.foreground, selection: colors.selection, cursor: theme.colors.cursor.toLowerCase(), ansi, colors: ui }
  return JSON.stringify(file, null, 2) + '\n'
}

/** Herdr's settings.json with the theme, its appearance and every color set; other settings stay as they are. */
export function updateHerdrSettings(text: string | undefined, theme: DokiTheme): string {
  const settings = JSON.parse(text?.trim() ? text : '{}') as Record<string, unknown>
  return JSON.stringify({ ...settings, theme: HERDR_THEME, appearance: theme.dark ? 'dark' : 'light', colors: toHerdrColors(theme) }, null, 2) + '\n'
}

/** Herdr terminal UI colors (config.toml [theme.custom]), from the same colors as the Windows Terminal scheme. */
export function toHerdrTuiColors(theme: DokiTheme): Record<string, string> {
  const k = toHerdrColors(theme)
  return {
    panel_bg: k.background!,
    sidebar_bg: k.chrome!,
    active_row_bg: k.raised!,
    selection_bg: k.hover!,
    surface0: k.raised!,
    surface1: k.hover!,
    surface_dim: k.canvas!,
    overlay0: k.dim!,
    overlay1: k.muted!,
    text: k.foreground!,
    subtext0: k.muted!,
    accent: k.accent!,
    mauve: k.ansi5!,
    green: k.ansi2!,
    yellow: k.ansi3!,
    red: k.ansi1!,
    blue: k.ansi4!,
    teal: k.ansi6!,
    peach: k.ansi9!,
  }
}

/** Herdr terminal config.toml: the [theme] and [theme.custom] tables are set from the theme; every other line stays. */
export function updateHerdrTuiConfig(text: string | undefined, theme: DokiTheme): string {
  const kept: string[] = []
  let skipping = false
  for (const line of (text ?? '').split(/\r?\n/)) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line)
    if (header) skipping = header[1]!.trim() === 'theme' || header[1]!.trim().startsWith('theme.')
    if (!skipping) kept.push(line)
  }
  const body = kept.join('\n').replace(/\s*$/, '')
  const custom = Object.entries(toHerdrTuiColors(theme)).map(([key, value]) => `${key} = "${value}"`)
  return `${body}${body ? '\n\n' : ''}[theme]\nname = "terminal"\n\n[theme.custom]\n${custom.join('\n')}\n`
}

export function toAccent(theme: DokiTheme): Accent {
  const c = theme.colors
  const ink = (hex: string, min = ROLE_CONTRAST) => inkFor(theme, hex, min)
  return {
    name: theme.name,
    dark: theme.dark,
    accent: ink(c.accent),
    accent2: ink(c.interface),
    muted: ink(c.muted),
    text: ink(c.fg, TEXT_CONTRAST),
    subtle: ink(c.subtle, LIGHT_SUBTLE_CONTRAST),
  }
}

/** Reads the accent file's text; anything missing or malformed falls back to Ram. */
export function parseAccent(text: string | undefined): Accent {
  try {
    const raw = JSON.parse(text ?? '') as Partial<Accent>
    const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback)
    return {
      name: typeof raw.name === 'string' ? raw.name : RAM_ACCENT.name,
      dark: typeof raw.dark === 'boolean' ? raw.dark : RAM_ACCENT.dark,
      accent: hex(raw.accent, RAM_ACCENT.accent),
      accent2: hex(raw.accent2, RAM_ACCENT.accent2),
      muted: hex(raw.muted, RAM_ACCENT.muted),
      text: hex(raw.text, RAM_ACCENT.text),
      subtle: hex(raw.subtle, RAM_ACCENT.subtle),
    }
  } catch {
    return RAM_ACCENT
  }
}

/** "vanilla", "Doki Mai Dark", "mai dark", "termcn dracula", "custom:termcn-nord", or bare "nord" -> the theme. */
export function findTheme(query: string, themes: readonly DokiTheme[] = THEMES): DokiTheme | undefined {
  const key = query
    .trim()
    .toLowerCase()
    .replace(/^custom:/, '')
    .replace(/^doki[\s-]+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (!key) return undefined
  // Doki names win; a bare termcn name ("nord") is tried as "termcn-nord" after them.
  const termcn = `termcn-${key}`
  // A VS Code theme goes by its name ("lunar pink", "vscode cute"): its slug holds the extension's id too.
  const vscode = key.replace(/^vscode-/, '')
  const nameKey = (t: DokiTheme) => t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return (
    themes.find(t => t.slug === key) ??
    themes.find(t => t.slug === termcn) ??
    themes.find(t => t.source === 'vscode' && nameKey(t) === vscode) ??
    themes.find(t => t.slug.startsWith(key)) ??
    themes.find(t => t.slug.startsWith(termcn))
  )
}

/**
 * The slug in a theme preference ("custom:doki-ram" -> "ram", "custom:termcn-nord" -> "termcn-nord"), or "" for a
 * built-in theme and for the live file (its theme is in the file: slugOfLiveTheme).
 */
export function slugOfPreference(preference: unknown): string {
  if (typeof preference !== 'string' || preference === LIVE_PREFERENCE) return ''
  if (preference.startsWith('custom:doki-')) return preference.slice('custom:doki-'.length)
  return preference.startsWith('custom:termcn-') || preference.startsWith('custom:vscode-') ? preference.slice('custom:'.length) : ''
}

/** Doki, then termcn, then VS Code; within each, dark first, then light, each by name: the order the picker lists them in. */
export function ordered(themes: readonly DokiTheme[] = THEMES): DokiTheme[] {
  const rank = (t: DokiTheme) => (t.source === 'vscode' ? 2 : t.source === 'termcn' ? 1 : 0)
  return [...themes].sort((a, b) => rank(a) - rank(b) || Number(b.dark) - Number(a.dark) || a.name.localeCompare(b.name))
}

/** The first index of a `size`-row window over `count` rows that keeps `index` in its middle. */
export function windowStart(index: number, count: number, size: number): number {
  if (count <= size) return 0
  const start = index - Math.floor(size / 2)
  return Math.max(0, Math.min(count - size, start))
}

/** Gives freshly serialized `text` the line endings (CRLF or LF) and final newline (or none) of `original`. */
export function matchStyle(original: string, text: string): string {
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const body = text.replace(/\r?\n$/, '').replace(/\r?\n/g, eol)
  return /\r?\n$/.test(original) ? body + eol : body
}

/**
 * Adds or replaces `scheme` (by name) and points one profile at it. Returns the new file text.
 * The profile: `current` (Windows Terminal's WT_PROFILE_ID, the tab Claude Code runs in), else the
 * default profile (a guid or a name), else Windows PowerShell.
 */
export function updateWtSettings(text: string, scheme: WtScheme, current?: string | null): string {
  const settings = JSON.parse(text) as {
    defaultProfile?: unknown
    schemes?: WtScheme[]
    profiles?: { list?: Array<Record<string, unknown>> }
  }
  const list = settings.profiles?.list ?? []
  const same = (a: unknown, b: unknown) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()
  const profile = [current, settings.defaultProfile, WT_PROFILE_GUID]
    .map(want => list.find(p => same(p.guid, want) || same(p.name, want)))
    .find(p => p !== undefined)
  if (!profile) throw new Error('Windows Terminal profile not found')
  const schemes = (settings.schemes ?? []).filter(s => s.name !== scheme.name)
  settings.schemes = [...schemes, scheme]
  profile.colorScheme = scheme.name
  return matchStyle(text, JSON.stringify(settings, null, 4))
}

/**
 * Sets the top-level "theme" key of Claude Code's settings.json text. Edits that one line in place
 * when it can (a one-line diff); otherwise re-serializes in the file's own line endings.
 */
export function updateClaudeSettings(text: string, preference: string): string {
  const line = /^( {2}"theme"\s*:\s*)"(?:[^"\\\r\n]|\\.)*"/gm
  if ((text.match(line) ?? []).length === 1) {
    const edited = text.replace(line, (_all, head: string) => `${head}${JSON.stringify(preference)}`)
    try {
      if ((JSON.parse(edited) as { theme?: unknown }).theme === preference) return edited
    } catch {
      // fall through to a full rewrite
    }
  }
  const settings = JSON.parse(text) as Record<string, unknown>
  settings.theme = preference
  return matchStyle(text, JSON.stringify(settings, null, 2))
}

/** The theme's name for the status line's `--theme` argument: lower-case letters, digits and dashes only. */
export const statusLineSlug = (theme: DokiTheme): string =>
  preferenceOf(theme)
    .replace(/^custom:/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// The `--theme <name>` (or `--theme=<name>`) argument in a status line command.
const THEME_ARG = /(\s--theme(?:\s+|=))(\S*)/

/**
 * Sets the `--theme` argument of the statusLine command in Claude Code's settings.json text. Claude Code runs the
 * status line again when its command changes, so every open session redraws it with the new accent at once.
 * Only a command that already has `--theme` is changed: the argument is the person's opt-in, and their script
 * must ignore it. Edits the command string in place and nothing else. Returns undefined when nothing changes,
 * the text is not JSON, or the in-place edit cannot be made.
 */
export function updateStatusLineTheme(text: string, slug: string): string | undefined {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return undefined
  let settings: { statusLine?: { command?: unknown } }
  try {
    settings = JSON.parse(text) as typeof settings
  } catch {
    return undefined
  }
  const command = settings?.statusLine?.command
  if (typeof command !== 'string' || !THEME_ARG.test(command)) return undefined
  const next = command.replace(THEME_ARG, (_all, head: string) => `${head}${slug}`)
  if (next === command) return undefined
  const key = text.search(/"statusLine"\s*:\s*\{/)
  const old = JSON.stringify(command)
  const at = key < 0 ? -1 : text.indexOf(old, key)
  if (at < 0) return undefined
  const edited = text.slice(0, at) + JSON.stringify(next) + text.slice(at + old.length)
  // The edit must change statusLine.command and nothing else.
  try {
    const parsed = JSON.parse(edited) as { statusLine: { command: unknown } }
    if (parsed.statusLine.command !== next) return undefined
    parsed.statusLine.command = command
    if (JSON.stringify(parsed) !== JSON.stringify(settings)) return undefined
  } catch {
    return undefined
  }
  return edited
}

/**
 * A Raster strip of the theme's colors: row 1 the UI colors, row 2 the terminal colors.
 * Each swatch is `width` full-block cells in that color.
 */
export function swatchCells(theme: DokiTheme, width = 2): { columns: number; rows: number; cells: string } {
  const c = theme.colors
  const rows = [
    [c.bg, c.fg, c.accent, c.muted, c.subtle, c.selection, c.interface, c.purple],
    [c.red, c.green, c.yellow, c.blue, c.func, c.cyan, c.constant, c.cls],
  ]
  const columns = rows[0]!.length * width
  const words: number[] = []
  for (const row of rows) {
    for (const hex of row) {
      const color = parseInt(hex.slice(1, 7), 16)
      for (let i = 0; i < width; i++) words.push(0x2588, color, 0x01000000)
    }
  }
  const bytes = new Uint8Array(new Uint32Array(words).buffer)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return { columns, rows: rows.length, cells: btoa(binary) }
}

export function stamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-')
}

import { expect, test } from 'claude-code/testing'

import {
  LIGHT_SUBTLE_CONTRAST,
  LIVE_PREFERENCE,
  PROTECTED_TOKEN,
  RAM_ACCENT,
  ROLE_CONTRAST,
  SUBTLE_CONTRAST,
  TERMCN_ALL_RAW,
  TEXT_CONTRAST,
  THEMES as ALL_THEMES,
  contrast,
  toHerdrTuiColors,
  updateHerdrTuiConfig,
  findTheme,
  lightness,
  matchStyle,
  luminance,
  ordered,
  preferenceOf,
  parseAccent,
  readableOn,
  slugOfLiveTheme,
  slugOfPreference,
  swatchCells,
  toAccent,
  toClaudeTheme,
  toLiveTheme,
  toTermcnTheme,
  toWarpTheme,
  toHerdrColors,
  toHerdrTheme,
  updateHerdrSettings,
  HERDR_THEME,
  nextWarpFile,
  updateWarpSettings,
  WARP_FILES,
  toWtScheme,
  statusLineSlug,
  updateClaudeSettings,
  updateStatusLineTheme,
  updateWtSettings,
  windowStart,
} from './theme'
import { TERMCN_RAW } from './termcn-themes'
import { TERMCN_EXTRA_RAW } from './termcn-extra-themes'
import { THEMES } from './themes'

// The hand-made files from before this mod (2026-10-04): the reference mapping.
const RAM_CLAUDE = {
  name: 'Doki Ram',
  base: 'dark-daltonized',
  overrides: {
    claude: '#e594bf',
    text: '#F8F8F2',
    inverseText: '#2b252b',
    inactive: '#ab7b9d',
    subtle: '#666879',
    suggestion: '#a1e9ff',
    permission: '#9d8df6',
    remember: '#e88def',
    warning: '#EFA554',
    merged: '#9d8df6',
    promptBorder: '#7a546f',
    planMode: '#75D7EC',
    autoAccept: '#e88def',
    bashBorder: '#EFA554',
    ide: '#85FFEF',
    fastMode: '#FBFF90',
    effortUltra: '#ef57bf',
    userMessageBackground: '#3d343d',
    userMessageBackgroundHover: '#463b46',
    bashMessageBackgroundColor: '#3a3034',
    memoryBackgroundColor: '#3b3042',
    selectionBg: '#7a546f',
    rate_limit_fill: '#e594bf',
    rate_limit_empty: '#4a3f4a',
    briefLabelYou: '#a1e9ff',
    briefLabelClaude: '#e594bf',
  } as Record<string, string>,
}
// Two blended backgrounds were hand-tuned; the formula lands within a few RGB units.
const BLENDED = ['bashMessageBackgroundColor', 'memoryBackgroundColor']

const RAM_WT = {
  background: '#342C34',
  black: '#2B252B',
  blue: '#9B6BDF',
  brightBlack: '#666879',
  brightBlue: '#9D8DF6',
  brightCyan: '#A1E9FF',
  brightGreen: '#85FFEF',
  brightPurple: '#EF57BF',
  brightRed: '#FF5555',
  brightWhite: '#FFFFFF',
  brightYellow: '#FBFF90',
  cursorColor: '#E594BF',
  cyan: '#75D7EC',
  foreground: '#F8F8F2',
  green: '#42E66C',
  name: 'Doki Ram',
  purple: '#E88DEF',
  red: '#E356A7',
  selectionBackground: '#7A546F',
  white: '#F8F8F2',
  yellow: '#EFA554',
}

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white']
const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const ram = findTheme('ram')!

test('88 themes: 64 dark, 24 light, unique slugs', async () => {
  expect(THEMES).toHaveLength(88)
  expect(THEMES.filter(t => t.dark)).toHaveLength(64)
  expect(THEMES.filter(t => !t.dark)).toHaveLength(24)
  expect(new Set(THEMES.map(t => t.slug)).size).toBe(88)
})

test('Ram converts to the hand-made doki-ram.json', async () => {
  const theme = toClaudeTheme(ram)
  expect(theme.name).toBe(RAM_CLAUDE.name)
  expect(theme.base).toBe(RAM_CLAUDE.base)
  expect(Object.keys(theme.overrides).sort()).toEqual(Object.keys(RAM_CLAUDE.overrides).sort())
  for (const [token, want] of Object.entries(RAM_CLAUDE.overrides)) {
    const got = theme.overrides[token]!
    if (BLENDED.includes(token)) {
      const drift = channels(got).map((v, i) => Math.abs(v - channels(want)[i]!))
      expect(Math.max(...drift) <= 3, `${token} ${got} vs ${want}`).toBe(true)
    } else {
      expect(got.toLowerCase(), token).toBe(want.toLowerCase())
    }
  }
})

test('Ram converts to the hand-made Windows Terminal scheme', async () => {
  expect(toWtScheme(ram)).toEqual(RAM_WT)
})

test('every theme keeps the daltonized base and never overrides diff, success or error', async () => {
  for (const t of THEMES) {
    const theme = toClaudeTheme(t)
    expect(theme.base, t.name).toBe(t.dark ? 'dark-daltonized' : 'light-daltonized')
    for (const token of Object.keys(theme.overrides)) expect(PROTECTED_TOKEN.test(token), `${t.name}: ${token}`).toBe(false)
    for (const [token, value] of Object.entries(theme.overrides)) expect(value, `${t.name}: ${token}`).toMatch(/^#[0-9a-fA-F]{6}$/)
  }
  expect(PROTECTED_TOKEN.test('diffAdded')).toBe(true)
  expect(PROTECTED_TOKEN.test('success')).toBe(true)
  expect(PROTECTED_TOKEN.test('error')).toBe(true)
})

test('light themes get light-daltonized', async () => {
  const senko = findTheme('senko')!
  expect(senko.dark).toBe(false)
  expect(toClaudeTheme(senko).base).toBe('light-daltonized')
  for (const t of THEMES.filter(t => !t.dark)) expect(toClaudeTheme(t).base).toBe('light-daltonized')
  // Light message backgrounds are darker than the page, not lighter.
  const page = channels(senko.colors.bg).reduce((a, b) => a + b)
  expect(channels(toClaudeTheme(senko).overrides.userMessageBackground!).reduce((a, b) => a + b) < page).toBe(true)
})

// The Claude Code tokens that are text, and the contrast each needs on a light theme's background.
const TEXT_TOKENS: Record<string, number> = {
  text: TEXT_CONTRAST,
  subtle: LIGHT_SUBTLE_CONTRAST,
  ...Object.fromEntries(
    ['claude', 'inactive', 'suggestion', 'permission', 'remember', 'warning', 'merged', 'planMode', 'autoAccept', 'ide', 'fastMode', 'effortUltra', 'briefLabelYou', 'briefLabelClaude'].map(
      t => [t, ROLE_CONTRAST],
    ),
  ),
}

test('light themes darken every text color to a readable contrast', async () => {
  const light = ALL_THEMES.filter(t => !t.dark)
  expect(light.length).toBeGreaterThanOrEqual(24)
  for (const t of light) {
    const o = toClaudeTheme(t).overrides
    for (const [token, min] of Object.entries(TEXT_TOKENS)) {
      expect(contrast(t.colors.bg, o[token]!) >= min, `${t.name}: ${token} ${o[token]} on ${t.colors.bg}`).toBe(true)
    }
    const a = toAccent(t)
    expect(contrast(t.colors.bg, a.text) >= TEXT_CONTRAST, `${t.name}: accent text`).toBe(true)
    for (const hex of [a.accent, a.accent2, a.muted]) expect(contrast(t.colors.bg, hex) >= ROLE_CONTRAST, `${t.name}: accent ${hex}`).toBe(true)
    expect(contrast(t.colors.bg, a.subtle) >= LIGHT_SUBTLE_CONTRAST, `${t.name}: accent subtle`).toBe(true)
  }
  // Emilia Light: the faint Doki colors get darker; the dark main text stays as it is.
  const emilia = toClaudeTheme(findTheme('emilia light')!).overrides
  expect(emilia.text).toBe('#4D4D4A')
  expect(emilia.subtle).not.toBe('#aaaaaa')
  expect(emilia.warning).not.toBe('#EFA554')
})

test('dark themes keep their source text colors', async () => {
  for (const t of ALL_THEMES.filter(t => t.dark)) {
    const o = toClaudeTheme(t).overrides
    expect([o.text, o.subtle, o.warning, o.planMode, o.claude], t.name).toEqual([t.colors.fg, t.colors.subtle, t.colors.yellow, t.colors.cyan, t.colors.accent])
  }
})

test('readableOn keeps a passing color and moves a faint one away from the background', async () => {
  expect(readableOn('#fbf0ff', '#4D4D4A', 7)).toBe('#4D4D4A')
  expect(contrast('#fbf0ff', readableOn('#fbf0ff', '#aaaaaa', 3.5))).toBeGreaterThanOrEqual(3.5)
  expect(luminance(readableOn('#fbf0ff', '#aaaaaa', 3.5))).toBeLessThan(luminance('#aaaaaa'))
  expect(luminance(readableOn('#282A36', '#44475A', 4.5))).toBeGreaterThan(luminance('#44475A'))
})

test('every Windows Terminal scheme has the 16 ansi colors', async () => {
  for (const t of THEMES) {
    const scheme = toWtScheme(t)
    const names = [...ANSI, ...ANSI.map(n => `bright${n[0]!.toUpperCase()}${n.slice(1)}`)]
    expect(names).toHaveLength(16)
    for (const n of names) expect(scheme[n], `${t.name}: ${n}`).toMatch(/^#[0-9A-F]{6}$/)
    expect(scheme.name).toBe(`Doki ${t.name}`)
  }
})

test('accent record and its file fallback', async () => {
  expect(toAccent(ram)).toEqual(RAM_ACCENT)
  expect(parseAccent(undefined)).toEqual(RAM_ACCENT)
  expect(parseAccent('{bad json')).toEqual(RAM_ACCENT)
  expect(parseAccent(JSON.stringify(toAccent(findTheme('vanilla')!))).name).toBe('Vanilla')
  expect(parseAccent('{"accent":"pink"}').accent).toBe(RAM_ACCENT.accent)
})

test('findTheme takes a slug, a name, or a preference', async () => {
  expect(findTheme('vanilla')?.name).toBe('Vanilla')
  expect(findTheme('Doki Mai Dark')?.slug).toBe('mai-dark')
  expect(findTheme('custom:doki-ram')?.slug).toBe('ram')
  expect(findTheme('C.C.')?.slug).toBe('c-c')
  expect(findTheme('nope-not-a-theme')).toBeUndefined()
  expect(findTheme('  ')).toBeUndefined()
})

test('list order is dark first, and the window keeps the highlight inside', async () => {
  const list = ordered()
  expect(list[0]!.dark).toBe(true)
  expect(list[list.length - 1]!.dark).toBe(false)
  expect(windowStart(0, 90, 10)).toBe(0)
  expect(windowStart(89, 90, 10)).toBe(80)
  expect(windowStart(50, 90, 10)).toBe(45)
  expect(windowStart(5, 8, 10)).toBe(0)
})

test('settings updates change only what they should', async () => {
  const wt = JSON.stringify({
    schemes: [{ name: 'Doki Vanilla', background: '#000000' }, { name: 'Tango Light' }],
    profiles: { list: [{ guid: '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}', colorScheme: 'Doki Ram', name: 'Windows PowerShell' }] },
    keep: 1,
  })
  const next = JSON.parse(updateWtSettings(wt, toWtScheme(findTheme('vanilla')!)))
  expect(next.keep).toBe(1)
  expect(next.schemes).toHaveLength(2)
  expect(next.schemes.find((s: { name: string }) => s.name === 'Doki Vanilla').background).toBe('#2B2C3D')
  expect(next.profiles.list[0].colorScheme).toBe('Doki Vanilla')
  expect(() => updateWtSettings(JSON.stringify({ profiles: { list: [] } }), toWtScheme(ram))).toThrow('not found')

  // The profile: the tab's WT_PROFILE_ID first, then defaultProfile (a guid or a name), then Windows PowerShell.
  const three = JSON.stringify({
    defaultProfile: 'Command Prompt',
    profiles: {
      list: [
        { guid: '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}', name: 'Windows PowerShell' },
        { guid: '{0caa0dad-35be-5f56-a8ff-afceeeaa6101}', name: 'Command Prompt' },
        { guid: '{574e775e-4f2a-5b96-ac1e-a2962a402336}', name: 'PowerShell' },
      ],
    },
  })
  const schemeOf = (text: string) => (JSON.parse(text) as { profiles: { list: Array<{ colorScheme?: string }> } }).profiles.list.map(p => p.colorScheme)
  expect(schemeOf(updateWtSettings(three, toWtScheme(ram), '{574E775E-4F2A-5B96-AC1E-A2962A402336}'))).toEqual([undefined, undefined, 'Doki Ram'])
  expect(schemeOf(updateWtSettings(three, toWtScheme(ram), '{not-in-the-list}'))).toEqual([undefined, 'Doki Ram', undefined])
  expect(schemeOf(updateWtSettings(three.replace('Command Prompt"', 'Gone"'), toWtScheme(ram)))).toEqual(['Doki Ram', undefined, undefined])

  const settings = JSON.parse(updateClaudeSettings('{"env":{"A":"1"},"theme":"custom:doki-ram"}', 'custom:doki-vanilla'))
  expect(settings).toEqual({ env: { A: '1' }, theme: 'custom:doki-vanilla' })
})

test('settings.json keeps its CRLF and gets a one-line diff', async () => {
  const before = '{\r\n  "env": {\r\n    "theme": "nested-stays"\r\n  },\r\n  "theme": "custom:doki-ram",\r\n  "model": "opus"\r\n}'
  const after = updateClaudeSettings(before, 'custom:doki-vanilla')
  expect(after).toBe(before.replace('"theme": "custom:doki-ram"', '"theme": "custom:doki-vanilla"'))
  // No top-level line to edit: a full rewrite, still CRLF, still no final newline.
  const compact = '{"a":1}\r\n'
  expect(updateClaudeSettings(compact, 'custom:doki-ram')).toBe('{\r\n  "a": 1,\r\n  "theme": "custom:doki-ram"\r\n}\r\n')
  expect(matchStyle('{\n}', '{\n  "a": 1\n}\n')).toBe('{\n  "a": 1\n}')
})

test('status line slug: the preference name in safe characters', async () => {
  expect(statusLineSlug(findTheme('ram')!)).toBe('doki-ram')
  for (const theme of ordered()) expect(statusLineSlug(theme)).toMatch(/^[a-z0-9][a-z0-9-]*$/)
})

test('status line --theme: only that argument changes, in place, and only when the command has one', async () => {
  const cmd = 'node C:/x/statusline-usage.mjs'
  const before = `{\r\n  "hooks": { "Stop": [{ "command": "${cmd} --theme doki-ram" }] },\r\n  "statusLine": {\r\n    "type": "command",\r\n    "command": "${cmd} --theme doki-ram",\r\n    "padding": 0\r\n  },\r\n  "theme": "custom:doki-theme-picker"\r\n}\r\n`
  const after = updateStatusLineTheme(before, 'doki-vanilla')
  // One line changes; the same text in another key, CRLF and the final newline stay.
  expect(after).toBe(before.replace(`"command": "${cmd} --theme doki-ram",`, `"command": "${cmd} --theme doki-vanilla",`))
  expect(JSON.parse(after!).hooks.Stop[0].command).toBe(`${cmd} --theme doki-ram`)
  // Same theme: no write.
  expect(updateStatusLineTheme(after!, 'doki-vanilla')).toBeUndefined()
  // `--theme=name` form.
  expect(JSON.parse(updateStatusLineTheme(`{"statusLine":{"command":"${cmd} --theme=a"}}`, 'b')!).statusLine.command).toBe(`${cmd} --theme=b`)
  // No --theme argument, no statusLine, not JSON, an unsafe slug: nothing changes.
  expect(updateStatusLineTheme(`{"statusLine":{"type":"command","command":"${cmd}"}}`, 'doki-vanilla')).toBeUndefined()
  expect(updateStatusLineTheme('{"theme":"x"}', 'doki-vanilla')).toBeUndefined()
  expect(updateStatusLineTheme('{ not json', 'doki-vanilla')).toBeUndefined()
  expect(updateStatusLineTheme(before, 'a; rm -rf')).toBeUndefined()
})

test('swatch strip is a valid 2-row raster', async () => {
  const strip = swatchCells(ram, 2)
  expect(strip.columns).toBe(16)
  expect(strip.rows).toBe(2)
  expect(atob(strip.cells).length).toBe(16 * 2 * 12)
})

const DRACULA = {
  name: 'Dracula',
  slug: 'dracula',
  colors: {
    accent: '#FF79C6', background: '#282A36', error: '#FF5555', focusRing: '#BD93F9', foreground: '#F8F8F2', info: '#8BE9FD',
    muted: '#44475A', mutedForeground: '#6272A4', primary: '#BD93F9', secondary: '#FF79C6', selection: '#44475A', success: '#50FA7B', warning: '#F1FA8C',
  },
}

test('a termcn theme maps onto the picker colors', async () => {
  const t = toTermcnTheme(DRACULA)
  expect(t).toMatchObject({ name: 'Dracula', slug: 'termcn-dracula', dark: true, source: 'termcn' })
  expect(t.colors).toMatchObject({
    bg: '#282A36', fg: '#F8F8F2', accent: '#FF79C6', muted: '#6272A4', selection: '#44475A', cursor: '#BD93F9',
    red: '#FF5555', error: '#FF5555', green: '#50FA7B', constant: '#50FA7B', yellow: '#F1FA8C', cls: '#F1FA8C',
    blue: '#8BE9FD', cyan: '#8BE9FD', interface: '#8BE9FD', magenta: '#FF79C6', purple: '#BD93F9', func: '#BD93F9', bool: '#FF79C6',
  })
  expect(t.colors.widget).toBe(lightness('#282A36', 0.04))
  expect(toClaudeTheme(t).name).toBe('termcn Dracula')
  expect(toWtScheme(t).name).toBe('termcn Dracula')
  // dark is read off the background's luminance
  expect(luminance('#ffffff')).toBeGreaterThan(0.99)
  expect(toTermcnTheme({ ...DRACULA, colors: { ...DRACULA.colors, background: '#FAFAFA' } }).dark).toBe(false)
})

test('termcn subtle text is readable on its background in every termcn theme', async () => {
  // termcn `muted` is a background tint: Dracula's #44475A on #282A36 is only 1.6:1.
  expect(contrast('#282A36', '#44475A')).toBeLessThan(SUBTLE_CONTRAST)
  for (const raw of TERMCN_ALL_RAW) {
    const c = toTermcnTheme(raw).colors
    expect(contrast(c.bg, c.subtle)).toBeGreaterThanOrEqual(SUBTLE_CONTRAST)
    // still dimmer than the main text
    expect(contrast(c.bg, c.subtle)).toBeLessThan(contrast(c.bg, c.fg))
  }
})

test('termcn slug and preference round-trip, and findTheme finds termcn names', async () => {
  const t = toTermcnTheme(DRACULA)
  expect(preferenceOf(t)).toBe('custom:termcn-dracula')
  expect(slugOfPreference(preferenceOf(t))).toBe(t.slug)
  const ram = findTheme('ram')!
  expect(slugOfPreference(preferenceOf(ram))).toBe('ram')
  expect(slugOfPreference('custom:other')).toBe('')
  expect(findTheme('termcn dracula')?.slug).toBe('termcn-dracula')
  expect(findTheme('custom:termcn-nord')?.slug).toBe('termcn-nord')
  expect(findTheme('nord')?.slug).toBe('termcn-nord')
  expect(findTheme('ram')?.slug).toBe('ram')
  expect(new Set(TERMCN_RAW.map(r => `termcn-${r.slug}`)).size).toBe(TERMCN_RAW.length)
})

test('extra light termcn themes join the generated list, sorted, with unique slugs', async () => {
  expect(TERMCN_EXTRA_RAW.length).toBe(9)
  expect(TERMCN_ALL_RAW.length).toBe(TERMCN_RAW.length + TERMCN_EXTRA_RAW.length)
  expect(new Set(TERMCN_ALL_RAW.map(r => r.slug)).size).toBe(TERMCN_ALL_RAW.length)
  const names = TERMCN_ALL_RAW.map(r => r.name)
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  for (const raw of TERMCN_EXTRA_RAW) {
    const t = ALL_THEMES.find(x => x.slug === `termcn-${raw.slug}`)
    expect(t, raw.name).toBeDefined()
    expect(t!.dark).toBe(false)
  }
  expect(ALL_THEMES.filter(t => t.slug.startsWith('termcn-') && !t.dark).length).toBe(10)
})

test('the live file holds the same colors, and its name finds the theme again', async () => {
  expect(LIVE_PREFERENCE).toBe('custom:doki-theme-picker')
  // The live preference is not a theme slug: "theme-picker" must not reach findTheme.
  expect(slugOfPreference(LIVE_PREFERENCE)).toBe('')
  for (const theme of ALL_THEMES) {
    const own = toClaudeTheme(theme)
    const live = toLiveTheme(theme)
    expect(live.name).toBe(`${own.name} (picker)`)
    expect(live.base).toBe(own.base)
    expect(live.overrides).toEqual(own.overrides)
    expect(slugOfLiveTheme(JSON.stringify(live, null, 2) + '\n')).toBe(theme.slug)
  }
  // Each name is used once, so the name in the live file names one theme.
  expect(new Set(ALL_THEMES.map(t => toLiveTheme(t).name)).size).toBe(ALL_THEMES.length)
  expect(slugOfLiveTheme(undefined)).toBe('')
  expect(slugOfLiveTheme('{bad json')).toBe('')
  expect(slugOfLiveTheme(JSON.stringify(toClaudeTheme(findTheme('ram')!)))).toBe('')
})

test('list groups Doki first, then termcn, each dark before light', async () => {
  const list = ordered()
  const firstTermcn = list.findIndex(t => t.source === 'termcn')
  expect(firstTermcn).toBe(88)
  expect(list.slice(0, 88).every(t => t.source !== 'termcn')).toBe(true)
  expect(list.slice(firstTermcn).every(t => t.source === 'termcn')).toBe(true)
  const flags = list.slice(firstTermcn).map(t => t.dark)
  expect(flags).toEqual([...flags].sort((a, b) => Number(b) - Number(a)))
})

test('Warp settings.toml points at the other theme file each pick and keeps the other lines', () => {
  const toml = '[appearance]\n\n[appearance.themes]\nsystem_theme = true\ntheme = "Dark"\n\n[appearance.text]\nfont_size = 12.0\n'
  expect(nextWarpFile(toml)).toBe(WARP_FILES[0])
  const once = updateWarpSettings(toml, WARP_FILES[0], 'Doki: Ram')
  expect(once).toBe(
    '[appearance]\n\n[appearance.themes]\nsystem_theme = false\n' +
      'theme = { custom = { name = "Doki: Ram", path = "doki-theme-picker-a.yaml" } }\n\n[appearance.text]\nfont_size = 12.0\n',
  )
  expect(nextWarpFile(once)).toBe(WARP_FILES[1])
  expect(updateWarpSettings(updateWarpSettings(once, WARP_FILES[1], 'X'), WARP_FILES[0], 'Doki: Ram')).toBe(once)
  expect(updateWarpSettings(undefined, WARP_FILES[0], 'Y')).toContain('[appearance.themes]\nsystem_theme = false\ntheme = ')
})

test('the Warp theme is named after the pick and has the 16 terminal colors of the Windows Terminal scheme', () => {
  for (const t of [findTheme('ram')!, findTheme('emilia light')!]) {
    const yaml = toWarpTheme(t)
    const wt = toWtScheme(t)
    expect(yaml).toContain(`name: "Doki: ${t.name}"\n`)
    expect(yaml).toContain(`background: '${wt.background}'`)
    expect(yaml).toContain(`details: ${t.dark ? 'darker' : 'lighter'}`)
    expect(yaml).toContain(`    magenta: '${wt.purple}'`)
    expect(yaml).toContain(`    white: '${wt.brightWhite}'`)
    expect(yaml.match(/^ {4}\w+: '#[0-9A-F]{6}'$/gm)).toHaveLength(16)
  }
})

test('Herdr gets every UI color, the 16 terminal colors and the matching appearance; other settings stay', () => {
  for (const t of [findTheme('ram')!, findTheme('emilia light')!]) {
    const colors = toHerdrColors(t)
    const wt = toWtScheme(t)
    expect(Object.keys(colors)).toHaveLength(34)
    for (const hex of Object.values(colors)) expect(hex).toMatch(/^#[0-9a-f]{6}$/)
    expect(colors.background).toBe(wt.background!.toLowerCase())
    expect(colors.ansi5).toBe(wt.purple!.toLowerCase())
    expect(colors.ansi15).toBe(wt.brightWhite!.toLowerCase())
    const file = JSON.parse(toHerdrTheme(t))
    expect(file.ansi).toHaveLength(16)
    expect(file.colors.chrome).toBe(colors.chrome)
    // Doki themes: the panel colors are Doki's own (the VS Code theme's), not steps of the background.
    expect(colors).toMatchObject({ chrome: t.colors.sidebar!.toLowerCase(), canvas: t.colors.frame!.toLowerCase(), border: t.colors.border!.toLowerCase(), hover: t.colors.hover!.toLowerCase(), input: t.colors.input!.toLowerCase(), popover: t.colors.popup!.toLowerCase(), raised: t.colors.button!.toLowerCase() })
    const next = JSON.parse(updateHerdrSettings('{"zoom":1,"colors":{"accent":"#000000"}}', t))
    expect(next).toMatchObject({ zoom: 1, theme: HERDR_THEME, appearance: t.dark ? 'dark' : 'light', colors })
  }
  for (const t of THEMES.filter(x => !x.source)) for (const k of ['sidebar', 'frame', 'popup', 'button', 'hover', 'border', 'input'] as const) expect(t.colors[k]).toMatch(/^#[0-9a-f]{6}$/i)
  const nord = toHerdrColors(findTheme('nord')!)
  expect(nord.border).toMatch(/^#[0-9a-f]{6}$/)
  expect(JSON.parse(updateHerdrSettings(undefined, findTheme('ram')!)).theme).toBe(HERDR_THEME)
})

test('the Herdr terminal config is valid and readable for every theme, and rewriting it twice changes nothing', () => {
  for (const t of ALL_THEMES) {
    const colors = toHerdrTuiColors(t)
    expect(Object.keys(colors)).toHaveLength(19)
    for (const hex of Object.values(colors)) expect(hex).toMatch(/^#[0-9a-f]{6}$/)
    expect(contrast(colors.text!, colors.panel_bg!)).toBeGreaterThanOrEqual(4)
    expect(contrast(colors.text!, colors.sidebar_bg!)).toBeGreaterThanOrEqual(3.5)
    expect(contrast(colors.text!, colors.active_row_bg!)).toBeGreaterThanOrEqual(3.5)
    const once = updateHerdrTuiConfig('onboarding = false\n', t)
    expect(updateHerdrTuiConfig(once, t)).toBe(once)
    expect(once).toContain('onboarding = false')
  }
})

import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { findTheme, ordered, sourceLabel } from './theme'

const PANE = 'doki-theme-picker'
const PLUGIN = 'doki-theme-picker'
const HOME = 'C:/home'
const SETTINGS = `${HOME}/.claude/settings.json`
const WT = 'C:/local/Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState/settings.json'

const paneProps = (bodyRows: number) => ({
  title: 'Doki themes',
  isFocused: true,
  bodyColumns: 46,
  placement: 'dock' as const,
  scroll: { offset: 0, bodyRows },
  view: {},
})

const norm = (path: string) => path.replace(/\//g, '\\')

/** Paths keyed as the engine hands them (backslashes on Windows), looked up either way. */
class Files extends Map<string, string> {
  override get(path: string) {
    return super.get(norm(path))
  }
  override has(path: string) {
    return super.has(norm(path))
  }
  override set(path: string, text: string) {
    return super.set(norm(path), text)
  }
}

/** A file system in memory and a log of everything the plugin asked the outside world for. */
function world(on: On, env: Record<string, string> = {}) {
  const files = new Files([
    // Another local mod, so ~/.claude/mods exists and the accent file is written.
    [`${HOME}/.claude/mods/other-mod/hooks.json`, '{}'],
    [SETTINGS, JSON.stringify({ env: { A: '1' }, theme: 'custom:doki-ram' }, null, 2)],
    [
      WT,
      JSON.stringify({
        schemes: [{ name: 'Doki Ram' }],
        profiles: { list: [{ guid: '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}', colorScheme: 'Doki Ram' }] },
      }),
    ],
  ])
  const log = { toasts: [] as string[], config: [] as unknown[], opened: [] as unknown[], closed: [] as string[], focused: [] as string[] }
  mock.env(on, { USERPROFILE: HOME, LOCALAPPDATA: 'C:/local', ...env })
  // A path exists when it is a file, or a folder that holds one.
  on('fs.exists', async (_$, e) => ({ value: files.has(e.path) || [...files.keys()].some(k => k.startsWith(`${norm(e.path)}\\`)) }))
  on('fs.read', async (_$, e) => {
    const text = files.get(e.path)
    if (text === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: text }
  })
  on('fs.write', async (_$, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  // The engine refuses a plugin's theme change: the row changes only through its /theme dialog (seen live 2026-10-05).
  on('config.set', async (_$, e) => {
    log.config.push(e.value)
    return { deny: 'only its dialog changes it' }
  })
  on('ui.toast', async (_$, e) => {
    log.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', async (_$, e) => {
    log.opened.push(e)
    return { value: { isPlaced: true as const } }
  })
  on('ui.close', async (_$, e) => {
    log.closed.push(e.id)
    return { value: undefined }
  })
  on('ui.focus', { plugin: '*' }, async (_$, e) => {
    if (e.element) log.focused.push(e.element)
    return {}
  })
  on('command.register', async (_$, e) => ({ value: { command: e.name } }))
  on('session.start', async (_$, e) => ({ cwd: e.cwd }))
  return { files, log }
}

const START = { cwd: HOME, surface: 'terminal' as const, isInteractive: true }
const LIVE = 'custom:doki-theme-picker'
const LIVE_FILE = `${HOME}/.claude/themes/doki-theme-picker.json`
const RESTART = '. Restart Claude Code one time to see it here.'
const RUN = { command: 'doki-theme-picker', origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 160 } }
const person = { kind: 'person' as const }
const focus = (element: string) => ({ component: 'Pane' as const, requestId: PANE, plugin: PLUGIN, element, origin: person })
const indexOf = (slug: string) => ordered().findIndex(t => t.slug === slug)
/** The person's arrow that the engine reads as a scroll: moves the highlight by `by` themes. */
const jump = ($: { ui: { scroll: (a: never) => Promise<unknown> } }, by: number) =>
  $.ui.scroll({ component: 'Pane', requestId: PANE, offset: 0, by, bodyRows: 30, contentRows: 40, origin: person } as never)

// The buttons are keyed by SLOT (slot-0, slot-1, ...), not by theme: find a theme's button by its label.
type Row = { key?: string; props: { label?: unknown; autoFocus?: unknown } }
type Mounted = { findAll: (q: { type: string }) => Promise<Row[]>; find: (q: { type: string; text: RegExp }) => Promise<{ text?: unknown } | undefined> }
const buttons = async (ui: Mounted) => await ui.findAll({ type: 'Button' })
const keyOf = async (ui: Mounted, slug: string) => (await buttons(ui)).find(b => String(b.props.label).slice(3) === findTheme(slug)!.name)!.key!
const labelAt = async (ui: Mounted, slot: number) => String((await buttons(ui))[slot]!.props.label).slice(3)
const headerText = async (ui: Mounted) => String((await ui.find({ type: 'Text', text: /^(Doki|termcn) .* · (dark|light)( · current)?$/ }))?.text)
const named = (slug: string) => `${sourceLabel(findTheme(slug)!)} ${findTheme(slug)!.name} · ${findTheme(slug)!.dark ? 'dark' : 'light'}`

test('the picker pane validates on terminal, previews the ring, and Enter applies the theme', async ($, on) => {
  const { files, log } = world(on)
  await $.session.start(START)

  // /doki-theme-picker with no argument opens the focused pane on the current theme.
  const opened = await $.command.run({ ...RUN, args: '' })
  expect(opened.text).toContain('picker opened')
  expect(log.opened[0]).toMatchObject({ id: PANE, focus: true, closeOnEscape: true })

  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })
  expect(await ui.find({ type: 'Text', text: 'Doki Ram · dark · current' }), "find#1").toBeDefined()
  expect(await ui.find({ type: 'Raster', key: 'swatch' }), "find#2").toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'DOKI · DARK (64)' }), "find#3").toBeDefined()
  const ramButton = (await buttons(ui as never)).find(b => String(b.props.label) === '●  Ram')
  expect(ramButton?.props.autoFocus).toBe(true)
  // The window fits the body, so the engine has nothing to scroll and the arrows walk the ring.
  expect((await ui.findAll({ type: 'Button' })).length <= 30 - 11).toBe(true)

  // The person's arrow moves the ring onto Rem: the preview follows.
  await $.ui.focus(focus(await keyOf(ui as never, 'rem')))
  expect(await ui.find({ type: 'Text', text: 'Doki Rem · dark' }), "find#4").toBeDefined()

  // An arrow the engine reads as a scroll moves the highlight one theme down instead.
  const scrolled = await $.ui.scroll({ component: 'Pane', requestId: PANE, offset: 1, by: 1, bodyRows: 30, contentRows: 40, origin: person })
  expect(scrolled).toEqual({})
  const afterRem = (await ui.find({ type: 'Text', text: /^Doki .* · dark$/ }))?.text
  expect(afterRem).not.toBe('Doki Rem · dark')

  // Move to Vanilla, press Enter on it.
  await jump($ as never, indexOf('vanilla') - (indexOf('rem') + 1))
  expect(await ui.find({ type: 'Text', text: 'Doki Vanilla · dark' }), "find#5").toBeDefined()
  await ui.press({ key: await keyOf(ui as never, 'vanilla') })

  const theme = JSON.parse(files.get(`${HOME}/.claude/themes/doki-vanilla.json`)!)
  expect(theme.name).toBe('Doki Vanilla')
  expect(theme.base).toBe('dark-daltonized')
  // The preference names the live file, which holds the same colors under a name of its own.
  expect(log.config).toEqual([LIVE])
  expect(JSON.parse(files.get(SETTINGS)!).theme).toBe(LIVE)
  const liveTheme = JSON.parse(files.get(LIVE_FILE)!)
  expect(liveTheme.name).toBe('Doki Vanilla (picker)')
  expect(liveTheme.overrides).toEqual(theme.overrides)
  expect(liveTheme.base).toBe(theme.base)
  expect(JSON.parse(files.get(SETTINGS)!).env).toEqual({ A: '1' })
  const wt = JSON.parse(files.get(WT)!)
  expect(wt.profiles.list[0].colorScheme).toBe('Doki Vanilla')
  expect(JSON.parse(files.get(`${HOME}/.claude/mods/theme-accent.json`)!).name).toBe('Vanilla')
  // This session started on Ram's own file: Claude Code shows the live file from its next start.
  expect(log.toasts).toEqual([`Theme: Doki Vanilla${RESTART}`])
  expect(log.closed).toEqual([PANE])
  // Backups were taken before settings.json and Windows Terminal were changed.
  expect([...files.keys()].some(k => k.startsWith(norm(`${HOME}/.claude/backups/settings/claude/settings.json.`)))).toBe(true)
  expect([...files.keys()].some(k => k.startsWith(norm(`${HOME}/.claude/backups/settings/windows-terminal/wt-settings.json.`)))).toBe(true)

  // The list now marks Vanilla as current.
  expect((await buttons(ui as never)).find(b => String(b.props.label) === '●  Vanilla')).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Doki Vanilla · dark · current' }), 'vanilla current').toBeDefined()
  // Ram, the old theme, loses its mark.
  await jump($ as never, indexOf('ram') - indexOf('vanilla'))
  expect((await buttons(ui as never)).find(b => String(b.props.label) === '   Ram')).toBeDefined()
  await ui.unmount()
})

test('a pick sets the status line --theme argument so every session redraws it; no argument, no change', async ($, on) => {
  const { files } = world(on)
  const command = 'node C:/home/.claude/statusline-usage.mjs'
  const settings = (statusLine: string) =>
    JSON.stringify({ env: { A: '1' }, statusLine: { type: 'command', command: statusLine, padding: 0 }, theme: LIVE }, null, 2) + '\n'
  files.set(SETTINGS, settings(`${command} --theme doki-ram`))
  await $.session.start(START)
  const done = await $.command.run({ ...RUN, args: 'vanilla' })
  expect(done.text).toContain('status line theme')
  // Only the argument changed: the rest of the file is byte for byte the same.
  expect(files.get(SETTINGS)).toBe(settings(`${command} --theme doki-vanilla`))
  // The same theme again: settings.json is not written.
  const backups = [...files.keys()].filter(k => k.includes(norm('/backups/settings/claude/'))).length
  await $.command.run({ ...RUN, args: 'vanilla' })
  expect([...files.keys()].filter(k => k.includes(norm('/backups/settings/claude/'))).length).toBe(backups)

  // A status line without --theme is left alone.
  files.set(SETTINGS, settings(command))
  const other = await $.command.run({ ...RUN, args: 'rem' })
  expect(other.text).not.toContain('status line')
  expect(files.get(SETTINGS)).toBe(settings(command))
})

test('a fresh home: the tab Windows Terminal profile gets the scheme, and no mods folder is made', async ($, on) => {
  const { files } = world(on, { WT_PROFILE_ID: '{574E775E-4F2A-5B96-AC1E-A2962A402336}' })
  files.delete(norm(`${HOME}/.claude/mods/other-mod/hooks.json`))
  files.delete(norm(SETTINGS))
  files.set(
    WT,
    JSON.stringify({
      defaultProfile: '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}',
      profiles: {
        list: [
          { guid: '{61c54bbd-c2c6-5271-96e7-009a87ff44bf}', name: 'Windows PowerShell' },
          { guid: '{574e775e-4f2a-5b96-ac1e-a2962a402336}', name: 'PowerShell' },
        ],
      },
    }),
  )
  await $.session.start(START)
  const done = await $.command.run({ ...RUN, args: 'vanilla' })
  expect(done.text).toContain('Windows Terminal scheme')
  const wt = JSON.parse(files.get(WT)!)
  expect(wt.profiles.list[0].colorScheme).toBeUndefined()
  expect(wt.profiles.list[1].colorScheme).toBe('Doki Vanilla')
  expect([...files.keys()].some(k => k.includes(norm('/.claude/mods/')))).toBe(false)
  // No settings.json before: one is made that holds only the theme.
  expect(JSON.parse(files.get(SETTINGS)!)).toEqual({ theme: LIVE })
})

test('the window slides: focusing the last drawn theme draws the next one', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(20) })
  const before = await buttons(ui as never)
  const last = before[before.length - 1]!
  await $.ui.focus(focus(last.key!))
  const after = (await buttons(ui as never)).map(b => String(b.props.label))
  expect(after).toContain(String(last.props.label))
  expect(after.indexOf(String(last.props.label)) < after.length - 1).toBe(true)
  // Light themes sit under their own header at the end of the list.
  const lastSlug = ordered().find(t => t.name === String(last.props.label).slice(3))!.slug
  await jump($ as never, indexOf('beatrice') - indexOf(lastSlug))
  expect(await ui.find({ type: 'Text', text: 'DOKI · LIGHT (24)' }), "find#6").toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Doki Beatrice · light' }), "find#7").toBeDefined()
  await ui.unmount()
})

test('a click on a theme the ring is not on applies that theme, not the highlight', async ($, on) => {
  const { files, log } = world(on)
  await $.session.start(START)
  await $.command.run({ ...RUN, args: '' })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })
  expect(await headerText(ui as never)).toContain(named('ram'))
  // A click raises only ui.press for the clicked slot; the ring and the highlight stay on Ram (seen live 2026-10-06).
  const remKey = await keyOf(ui as never, 'rem')
  expect(remKey).not.toBe(await keyOf(ui as never, 'ram'))
  await ui.press({ key: remKey })
  expect(JSON.parse(files.get(SETTINGS)!).theme).toBe(LIVE)
  expect(JSON.parse(files.get(LIVE_FILE)!).name).toBe('Doki Rem (picker)')
  expect(log.toasts).toEqual([`Theme: Doki Rem${RESTART}`])
  expect(log.closed).toEqual([PANE])
  await ui.unmount()
})

test('/doki-theme-picker <name> applies directly; an unknown name fails', async ($, on) => {
  const { files } = world(on)
  await $.session.start(START)
  const ok = await $.command.run({ ...RUN, args: 'senko' })
  expect(ok.text).toContain('Theme: Doki Senko')
  expect(JSON.parse(files.get(`${HOME}/.claude/themes/doki-senko.json`)!).base).toBe('light-daltonized')
  const nord = await $.command.run({ ...RUN, args: 'nord' })
  expect(nord.text).toContain('Theme: termcn Nord')
  expect(JSON.parse(files.get(`${HOME}/.claude/themes/termcn-nord.json`)!).name).toBe('termcn Nord')
  expect(JSON.parse(files.get(LIVE_FILE)!).name).toBe('termcn Nord (picker)')
  expect(JSON.parse(files.get(SETTINGS)!).theme).toBe(LIVE)
  expect(nord.text).toContain('Claude Code changes after a restart')
  const bad = await $.command.run({ ...RUN, args: 'not-a-theme' })
  expect(bad.exitCode).toBe(1)
})

test('each backup goes in its section folder under ~/.claude/backups, with the same file name', async ($, on) => {
  const { files } = world(on)
  const themePath = `${HOME}/.claude/themes/doki-vanilla.json`
  const oldSettings = files.get(SETTINGS)!
  const oldWt = files.get(WT)!
  files.set(themePath, '{"name":"old vanilla"}')
  await $.session.start(START)
  await $.command.run({ ...RUN, args: 'vanilla' })

  const root = norm(`${HOME}/.claude/backups/`)
  const under = (folder: string, name: string) => [...files.keys()].filter(k => k.startsWith(norm(`${root}${folder}/${name}.`)))
  const settingsCopies = under('settings/claude', 'settings.json')
  const wtCopies = under('settings/windows-terminal', 'wt-settings.json')
  const themeCopies = under('themes', 'doki-vanilla.json')
  expect(settingsCopies.length).toBe(1)
  expect(wtCopies.length).toBe(1)
  expect(themeCopies.length).toBe(1)
  // Each copy holds the file as it was before the change.
  expect(files.get(settingsCopies[0]!)).toBe(oldSettings)
  expect(files.get(wtCopies[0]!)).toBe(oldWt)
  expect(files.get(themeCopies[0]!)).toBe('{"name":"old vanilla"}')
  // No backup is left flat in ~/.claude/backups.
  const flat = [...files.keys()].filter(k => k.startsWith(root) && !k.slice(root.length).includes(norm('/')))
  expect(flat).toEqual([])
})

const typed = (text: string) => ({ text, wait: false, origin: { kind: 'composer' as const } })
const accentName = (files: Files) => JSON.parse(files.get(`${HOME}/.claude/mods/theme-accent.json`) ?? '{}').name
const backups = (files: Files) => [...files.keys()].filter(k => k.includes(norm('/.claude/backups/'))).length

test('/theme sets one of our themes: the next prompt brings Windows Terminal and the accent file along', async ($, on) => {
  const { files } = world(on)
  on('prompt.submit', async (_$, e) => ({ text: e.text }))
  await $.session.start(START)
  await $.command.run({ ...RUN, args: 'vanilla' })
  expect(accentName(files)).toBe('Vanilla')

  // Claude Code's /theme writes only settings.json.
  files.set(SETTINGS, JSON.stringify({ env: { A: '1' }, theme: 'custom:termcn-nord' }, null, 2))
  await $.prompt.submit(typed('hello'))
  expect(accentName(files)).toBe('Nord')
  expect(JSON.parse(files.get(WT)!).profiles.list[0].colorScheme).toBe('termcn Nord')
  // settings.json is left as the person set it.
  expect(JSON.parse(files.get(SETTINGS)!).theme).toBe('custom:termcn-nord')

  // In step: the next prompt writes nothing.
  const before = backups(files)
  await $.prompt.submit(typed('again'))
  expect(backups(files)).toBe(before)

  // A built-in theme is not ours: nothing follows.
  files.set(SETTINGS, JSON.stringify({ theme: 'dark' }, null, 2))
  await $.prompt.submit(typed('dark now'))
  expect(accentName(files)).toBe('Nord')
  expect(backups(files)).toBe(before)
})

test('a session that started on the live file shows each pick at once: no restart', async ($, on) => {
  const { files, log } = world(on)
  on('prompt.submit', async (_$, e) => ({ text: e.text }))
  files.set(SETTINGS, JSON.stringify({ theme: LIVE }, null, 2))
  files.set(LIVE_FILE, JSON.stringify({ name: 'Doki Rem (picker)', base: 'dark-daltonized', overrides: {} }))
  await $.session.start(START)

  // The picker opens on the theme the live file holds.
  await $.command.run({ ...RUN, args: '' })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })
  expect(await ui.find({ type: 'Text', text: 'Doki Rem · dark · current' }), 'rem current').toBeDefined()
  await ui.unmount()

  const done = await $.command.run({ ...RUN, args: 'vanilla' })
  expect(done.text).not.toContain('restart')
  expect(JSON.parse(files.get(LIVE_FILE)!).name).toBe('Doki Vanilla (picker)')
  // settings.json already names the live file: it is not written again.
  expect(files.get(SETTINGS)).toBe(JSON.stringify({ theme: LIVE }, null, 2))
  // The old live file was backed up before it was rewritten.
  expect([...files.keys()].some(k => k.startsWith(norm(`${HOME}/.claude/backups/themes/doki-theme-picker.json.`)))).toBe(true)
  await $.command.run({ ...RUN, args: 'emilia light' })
  expect(JSON.parse(files.get(LIVE_FILE)!).base).toBe('light-daltonized')
  expect(log.toasts).toEqual(['Theme: Doki Vanilla', 'Theme: Doki Emilia Light'])

  // Another session's picker writes the same preference: nothing changes here.
  await $.prompt.submit(typed('hello'))
  expect(accentName(files)).toBe('Emilia Light')

  // /theme picks a theme's own file: Claude Code draws that file now, so the next pick needs a restart again.
  files.set(SETTINGS, JSON.stringify({ theme: 'custom:doki-rem' }, null, 2))
  await $.prompt.submit(typed('after /theme'))
  expect(accentName(files)).toBe('Rem')
  await $.command.run({ ...RUN, args: 'vanilla' })
  expect(log.toasts[log.toasts.length - 1]).toBe(`Theme: Doki Vanilla${RESTART}`)
  expect(JSON.parse(files.get(SETTINGS)!).theme).toBe(LIVE)
})

test('termcn themes sit under their own sticky header in the list', async ($, on) => {
  world(on)
  await $.session.start(START)
  await $.command.run({ ...RUN, args: '' })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })
  await jump($ as never, indexOf('termcn-nord') - indexOf('ram'))
  expect(await ui.find({ type: 'Text', text: 'termcn Nord · dark' }), 'termcn title').toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^TERMCN · DARK \(\d+\)$/ }), 'termcn header').toBeDefined()
  await ui.unmount()
})

/**
 * The engine model: the ring sits on a slot of the drawing the engine holds, and a Down names the next slot of THAT
 * drawing. `see()` takes the drawing; presses between two see() calls have no redraw between them.
 */
function engine(log: { focused: string[] }, ui: Mounted) {
  let ring = 0
  let drawn: string[] = []
  return {
    async see(fromAutoFocus = false) {
      const rows = await buttons(ui)
      drawn = rows.map(b => b.key!)
      if (fromAutoFocus) ring = rows.findIndex(b => b.props.autoFocus === true)
    },
    async down($: { ui: { focus: (a: ReturnType<typeof focus>) => Promise<unknown> } }, by = 1) {
      log.focused.length = 0
      await $.ui.focus(focus(drawn[ring + by]!))
      ring = drawn.indexOf(log.focused[log.focused.length - 1] ?? drawn[ring + by]!)
    },
    get ring() {
      return ring
    },
  }
}

test('several Downs with no redraw between them move that many rows; the ring row and the header name one theme', async ($, on) => {
  const { log } = world(on)
  await $.session.start(START)
  await $.command.run({ ...RUN, args: '' })
  const ui = (await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })) as never as Mounted & {
    unmount: () => Promise<void>
  }
  const eng = engine(log, ui)
  const list = ordered()
  const start = indexOf('ram')
  await eng.see(true)
  // 8 quick Downs. The engine names each next button from the drawing it still holds (taken once, before the burst),
  // so a hook that goes by theme names sees the same theme 8 times and moves 1 row (observed live, 2026-10-04).
  for (let i = 0; i < 8; i++) await eng.down($)
  const down8 = list[start + 8]!.slug
  expect(await headerText(ui), 'header after 8 Downs').toContain(named(down8))
  expect(await labelAt(ui, eng.ring), 'the row under the ring after 8 Downs').toBe(findTheme(down8)!.name)

  // 8 Ups from there, again with no redraw taken between them.
  await eng.see()
  for (let i = 0; i < 8; i++) await eng.down($, -1)
  const home = list[start]!.slug
  expect(await headerText(ui), 'header after 8 Ups').toContain(named(home))
  expect(await labelAt(ui, eng.ring), 'the row under the ring after 8 Ups').toBe(findTheme(home)!.name)
  await ui.unmount()
})

test('Down across group boundaries keeps row and header on one theme, with a redraw between presses', async ($, on) => {
  const { log } = world(on)
  await $.session.start(START)
  await $.command.run({ ...RUN, args: '' })
  const ui = (await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: PANE, props: paneProps(30) })) as never as Mounted & {
    unmount: () => Promise<void>
  }
  const eng = engine(log, ui)
  const list = ordered()
  const lastDark = list.filter(t => (t.source ?? 'doki') === 'doki' && t.dark).slice(-1)[0]!.slug
  await jump($ as never, indexOf(lastDark) - indexOf('ram'))
  await eng.see(true)
  let at = indexOf(lastDark)
  // Down across DOKI DARK -> DOKI LIGHT -> TERMCN, a fresh drawing before each press.
  for (let i = 0; i < 40; i++) {
    await eng.down($)
    await eng.see()
    at += 1
    const slug = list[at]!.slug
    expect(await labelAt(ui, eng.ring), `row under the ring at ${slug}`).toBe(findTheme(slug)!.name)
    expect(await headerText(ui), `header at ${slug}`).toContain(named(slug))
  }
  await ui.unmount()
})

const ORCA_EXE = 'D:/Apps/Orca/resources/bin/orca.exe'
const ORCA_DIR = `${HOME}/Documents/GitHub/doki-orca-sync`

test('a pick asks Orca for the same-named theme through its CLI, with a one second limit', async ($, on) => {
  const { files } = world(on)
  files.set(ORCA_EXE, '')
  files.set(`${ORCA_DIR}/orca-plugin.json`, '{}')
  const calls: { argv: readonly string[]; timeoutMs?: number }[] = []
  on('process.run', async (_$, e) => {
    calls.push({ argv: e.argv, timeoutMs: e.init?.timeoutMs })
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  await $.session.start(START)
  const done = await $.command.run({ ...RUN, args: 'nord' })
  expect(done.text).toContain('Orca terminal theme')
  expect(calls).toHaveLength(1)
  expect(calls[0]!.argv.slice(0, 6)).toEqual([ORCA_EXE, 'plugin', 'dev', 'request', ORCA_DIR, 'apply'])
  expect(JSON.parse(calls[0]!.argv[7]!)).toEqual({ name: 'termcn Nord' })
  expect(calls[0]!.timeoutMs).toBeLessThanOrEqual(1000)
})

test('no Orca, or no plugin folder: nothing is run; a failing Orca never stops the pick', async ($, on) => {
  const { files } = world(on)
  let runs = 0
  on('process.run', async () => {
    runs++
    throw new Error('Orca is not running')
  })
  await $.session.start(START)
  const none = await $.command.run({ ...RUN, args: 'nord' })
  expect(none.text).toContain('Theme: termcn Nord')
  expect(runs).toBe(0)
  files.set(ORCA_EXE, '')
  files.set(`${ORCA_DIR}/orca-plugin.json`, '{}')
  const failed = await $.command.run({ ...RUN, args: 'senko' })
  expect(runs).toBe(1)
  expect(failed.text).toContain('Theme: Doki Senko')
})

test('a pick recolors Herdr: theme file and settings.json colors, settings backed up; no Herdr folder, nothing written', async ($, on) => {
  const { files } = world(on)
  const herdr = `${HOME}/.config/herdr-app`
  await $.session.start(START)
  const none = await $.command.run({ ...RUN, args: 'nord' })
  expect(none.text).not.toContain('Herdr')
  expect([...files.keys()].some(k => k.includes('herdr-app'))).toBe(false)

  const old = JSON.stringify({ zoom: 1, theme: 'atom-one-dark' })
  files.set(`${herdr}/settings.json`, old)
  const done = await $.command.run({ ...RUN, args: 'nakano nino' })
  expect(done.text).toContain('Herdr theme')
  expect(done.text).not.toContain('Herdr skipped')
  const bg = findTheme('nakano-nino')!.colors.bg.toLowerCase()
  const settings = JSON.parse(files.get(`${herdr}/settings.json`)!)
  expect(settings.zoom).toBe(1)
  expect(settings.theme).toBe('doki-theme-picker')
  expect(settings.colors.background.toLowerCase()).toBe(bg)
  expect(JSON.parse(files.get(`${herdr}/themes/doki-theme-picker.json`)!).background.toLowerCase()).toBe(bg)
  const copies = [...files.keys()].filter(k => k.startsWith(norm(`${HOME}/.claude/backups/settings/herdr/settings.json.`)))
  expect(copies.length).toBe(1)
  expect(files.get(copies[0]!)).toBe(old)
})

test('a pick recolors the Herdr terminal: config.toml theme tables set, other lines kept, config backed up; no folder, nothing written', async ($, on) => {
  const { files } = world(on, { APPDATA: 'C:/roaming' })
  const dir = 'C:/roaming/herdr'
  const ran: string[][] = []
  on('process.run', async (_$, e) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  await $.session.start(START)
  const none = await $.command.run({ ...RUN, args: 'nord' })
  expect(none.text).not.toContain('Herdr terminal')

  const old = 'onboarding = false\n\n[theme]\nname = "catppuccin"\n\n[theme.custom]\naccent = "#000000"\n\n[ui.toast]\ndelivery = "system"\n'
  files.set(`${dir}/config.toml`, old)
  const done = await $.command.run({ ...RUN, args: 'nakano nino' })
  expect(done.text).toContain('Herdr terminal theme')
  expect(done.text).not.toContain('next start')
  // The running Herdr server is asked to read the file again, after the write.
  expect(ran.some(a => a.slice(1).join(' ') === 'server reload-config')).toBe(true)
  const toml = files.get(`${dir}/config.toml`)!
  const bg = findTheme('nakano-nino')!.colors.bg.toLowerCase()
  expect(toml).toContain('onboarding = false')
  expect(toml).toContain('[ui.toast]\ndelivery = "system"')
  expect(toml).toContain('name = "terminal"')
  expect(toml).toContain(`panel_bg = "${bg}"`)
  expect(toml).not.toContain('catppuccin')
  expect(toml).not.toContain('#000000')
  expect(toml.match(/\[theme\]/g)?.length).toBe(1)
  const copies = [...files.keys()].filter(k => k.startsWith(norm(`${HOME}/.claude/backups/settings/herdr-terminal/config.toml.`)))
  expect(copies.length).toBe(1)
  expect(files.get(copies[0]!)).toBe(old)
})

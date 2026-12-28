import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('media.ts CLI', () => {
  it('binds peers and routes menu/cookies/clearcache through bridgemediapipe', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/firmware/cli/commands/media.ts'),
      'utf8',
    )
    expect(src).toContain('bridgemediapipe')
    expect(src).toContain("'bind'")
    expect(src).toContain("'menu'")
    expect(src).toContain("'cookies'")
    expect(src).toContain("'clearcache'")
    expect(src).toContain('bridgequeuepanel')
    expect(src).toContain("'attach'")
    expect(src).toContain("'skip'")
    expect(src).toContain("'stop'")
    expect(src).toContain('MEDIA_TV_ACTION_KEYWORDS')
    expect(src).not.toContain("'status'")
    expect(src).not.toContain('bridgemediapanel')
  })

  it('mediasubmiturl owns the add path', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/mediasubmit.ts'),
      'utf8',
    )
    expect(src).toContain('bridgemediapanel')
    expect(src).toContain("'add'")
    expect(src).toContain('mediapayloadwithboardhelper')
  })
})

describe('panel.ts split', () => {
  it('documents media attach and watch submit paths', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/panel.ts'),
      'utf8',
    )
    expect(src).toContain('handlequeuepanel')
    expect(src).toContain('turn tv on from #media first')
    expect(src).toContain('usage: #watch <url>')
    expect(src).toContain('showmediamenu')
    expect(src).toContain('mediaqueue:approve')
    expect(src).toContain('registercopy')
    expect(src).toContain('watch requested:')
    expect(src).not.toContain('showqueuemenu')
    expect(src).not.toContain('workstatus')
    expect(src).not.toContain('usage: #media add')
    expect(src).not.toContain('usage: #queue')
  })
})

describe('receive.ts status UX', () => {
  it('toasts soft outcomes and uses apierror for failures', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/receive.ts'),
      'utf8',
    )
    expect(src).not.toContain('mediaqueueapplyworkstatus')
    expect(src).not.toContain('mediaqueuestatusworklabel')
    expect(src).not.toContain('workstatus(')
    expect(src).toContain("status === 'queue-added'")
    expect(src).toContain('apitoast')
    expect(src).toContain('media added:')
    expect(src).toContain("data.status === 'download-failed'")
    expect(src).toContain("data.status === 'playback-failed'")
    expect(src).toContain("status === 'queue-unplayable'")
    expect(src).toContain('apierror')
  })
})

describe('watchmenu.ts queue list', () => {
  it('renders stored submitter names without touching bridge MEMORY', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/watchmenu.ts'),
      'utf8',
    )
    expect(src).toContain('state.names[i]')
    expect(src).toContain('state.titles[i]')
    expect(src).toContain('zsstexttablelines')
    expect(src).toContain("['who', 'title']")
    expect(src).toContain('zsszedlinkline')
    expect(src).toContain('media playlist')
    expect(src).toContain('$yellow')
    expect(src).not.toContain("['', 'who', 'url']")
    expect(src).not.toContain("['who', 'url']")
    expect(src).not.toContain('shortplayerid')
    expect(src).not.toContain('canmanage')
  })
})

describe('mediaguards.ts payload', () => {
  it('resolves the submitter name on the VM side of the bridge hop', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/mediaguards.ts'),
      'utf8',
    )
    expect(src).toContain('mediaplayerdisplayname(player)')
    expect(src).toContain('displayname')
  })
})

describe('playerdisplayname.ts', () => {
  it('resolves pid to user flag via memoryreadflags', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/playerdisplayname.ts'),
      'utf8',
    )
    expect(src).toContain('memoryreadflags')
    expect(src).toContain('sanitizechatrostername')
  })
})

describe('mediamenu.ts TV links', () => {
  it('uses media subcommand zed links and Turn tv on/off', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/mediamenu.ts'),
      'utf8',
    )
    expect(src).toContain("'media attach'")
    expect(src).toContain('Turn tv $greenon')
    expect(src).toContain("'media skip'")
    expect(src).toContain("'media clear'")
    expect(src).toContain("'media stop'")
    expect(src).toContain('Turn tv $redoff')
    expect(src).toContain("'media clearcache'")
    expect(src).toContain('Clear unused downloads')
    expect(src).toContain('media approve ${i}')
    expect(src).toContain('media reject ${i}')
    expect(src).toContain('mediaqueuereadperplayerlimit')
    expect(src).toContain('zsstexttablelines')
    expect(src).toContain("['peer', peerid]")
    expect(src).toContain("['tv', helper ? 'on' : 'off']")
    expect(src).toContain("['queue', String(queuelength)]")
    expect(src).toContain("['dest', dest]")
    expect(src).toContain("['live', live]")
    expect(src).not.toContain("'queue skip'")
    expect(src).not.toContain("'Turn off media'")
    expect(src).not.toContain('Clear downloads')
  })
})

describe('broadcast Dual Format hide', () => {
  it('rejects dualformat and crop until mux exists', () => {
    const cli = readFileSync(
      join(process.cwd(), 'zss/firmware/cli/commands/multiplayer.ts'),
      'utf8',
    )
    const menu = readFileSync(
      join(process.cwd(), 'zss/feature/mediapipe/broadcastmenu.ts'),
      'utf8',
    )
    expect(cli).toContain('Dual Format mux is not available')
    expect(cli).toContain("head === 'dualformat' || head === 'crop'")
    expect(menu).not.toContain('dualformat')
    expect(menu).not.toContain('#broadcast crop')
  })
})

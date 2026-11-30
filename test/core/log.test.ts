// Acceptance tests for HL-107 item 4: the logger. The cases come from
// .hydraloop/specs/HL-107/spec.md and design.md ("The logger").
//
// Most tests give the logger their own write function. The tests of the
// default swap process.stderr.write and process.stdout.write with spies.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOG_LEVELS, createLogger, formatLogLine } from '../../src/core/log.js'
import type { LogLevel, Logger } from '../../src/core/log.js'

const LEVELS = ['debug', 'info', 'warn', 'error'] as const

/** A logger that keeps each write, one entry per call. */
function recording(verbose?: unknown): { log: Logger; lines: string[] } {
  const lines: string[] = []
  const write = (text: string): void => {
    lines.push(text)
  }
  const options = verbose === undefined ? { write } : { verbose: verbose as boolean, write }
  return { log: createLogger(options), lines }
}

/** Calls the logger with a value that is not a string, as a caller outside TypeScript would. */
function logLoose(log: Logger, level: LogLevel, value: unknown): void {
  ;(log[level] as (message: unknown) => void)(value)
}

describe('item 4: the line', () => {
  it.each(LEVELS)('a %s line is "hydraloop: <level>: <message>" and a line end', (level) => {
    expect(formatLogLine(level, 'hello there')).toBe(`hydraloop: ${level}: hello there\n`)
  })

  it.each([
    ['LF', 'a\nb', 'a b'],
    ['CR', 'a\rb', 'a b'],
    ['CR LF', 'a\r\nb', 'a b'],
    ['a run of line breaks', 'a\n\n\r\n\nb', 'a b'],
    ['spaces around a line break', 'a   \n   b', 'a b'],
    ['tabs around a line break', 'a\t\n\tb', 'a b'],
    ['three lines', 'one\ntwo\nthree', 'one two three'],
    ['line breaks at the ends', '\n a \n', 'a'],
    ['spaces at the ends', '  a b  ', 'a b'],
    ['spaces inside, with no line break', 'a  b', 'a  b'],
  ])('%s: %j becomes %j', (_name, message, want) => {
    expect(formatLogLine('info', message)).toBe(`hydraloop: info: ${want}\n`)
  })

  it.each(['', ' ', '   ', '\t', '\n', '\r\n', ' \n \n ', '\n\r\n\r'])(
    'the empty or blank message %j gives "hydraloop: <level>:" with no space',
    (message) => {
      for (const level of LEVELS) {
        expect(formatLogLine(level, message)).toBe(`hydraloop: ${level}:\n`)
      }
    },
  )

  it('every line holds exactly one line end, at the end', () => {
    for (const message of ['x', 'a\nb', '\r\r', 'a\r\n\r\nb\n', '']) {
      const line = formatLogLine('warn', message)
      expect(line.endsWith('\n')).toBe(true)
      expect(line.slice(0, -1)).not.toMatch(/[\r\n]/)
    }
  })

  it('the logger writes the same line as formatLogLine', () => {
    const { log, lines } = recording(true)
    log.debug('d\nd')
    log.info(' i ')
    log.warn('')
    log.error('e')
    expect(lines).toEqual([
      formatLogLine('debug', 'd\nd'),
      formatLogLine('info', ' i '),
      formatLogLine('warn', ''),
      formatLogLine('error', 'e'),
    ])
    expect(lines).toEqual([
      'hydraloop: debug: d d\n',
      'hydraloop: info: i\n',
      'hydraloop: warn:\n',
      'hydraloop: error: e\n',
    ])
  })

  it.each([
    ['a number', 42, 'hydraloop: info: 42\n'],
    ['zero', 0, 'hydraloop: info: 0\n'],
    ['a bigint', 10n, 'hydraloop: info: 10\n'],
    ['true', true, 'hydraloop: info: true\n'],
    ['null', null, 'hydraloop: info: null\n'],
    ['undefined', undefined, 'hydraloop: info: undefined\n'],
    ['a symbol', Symbol('tag'), 'hydraloop: info: Symbol(tag)\n'],
    ['a plain object', {}, 'hydraloop: info: [object Object]\n'],
    ['an array', ['a', 'b'], 'hydraloop: info: a,b\n'],
    ['an Error', new Error('bad thing'), 'hydraloop: info: Error: bad thing\n'],
    ['a String object', new String('boxed'), 'hydraloop: info: boxed\n'],
    ['a toString with two lines', { toString: () => 'one\ntwo' }, 'hydraloop: info: one two\n'],
    ['a toString that gives blank', { toString: () => '  ' }, 'hydraloop: info:\n'],
  ])('a non-string message, %s, is written as String(value)', (_name, value, want) => {
    const { log, lines } = recording()
    logLoose(log, 'info', value)
    expect(lines).toEqual([want])
  })

  it.each([
    [
      'a toString that throws',
      {
        toString: () => {
          throw new Error('no text')
        },
      },
    ],
    ['an object with no prototype', Object.create(null)],
    ['a toString that gives an object', { toString: () => ({}), valueOf: () => ({}) } as unknown],
  ])('a message whose String throws, %s, is "unknown message"', (_name, value) => {
    const { log, lines } = recording(true)
    for (const level of LEVELS) {
      expect(() => logLoose(log, level, value)).not.toThrow()
    }
    expect(lines).toEqual(LEVELS.map((level) => `hydraloop: ${level}: unknown message\n`))
  })
})

describe('item 4: the levels', () => {
  it('LOG_LEVELS lists the four levels, lowest first, and is frozen', () => {
    expect(LOG_LEVELS).toEqual(['debug', 'info', 'warn', 'error'])
    expect(Object.isFrozen(LOG_LEVELS)).toBe(true)
    expect(() => (LOG_LEVELS as unknown as string[]).push('trace')).toThrow(TypeError)
    expect(LOG_LEVELS).toHaveLength(4)
  })

  it.each([
    ['no options', 'none'],
    ['verbose false', false],
    ['verbose undefined', undefined],
    ['verbose "true"', 'true'],
    ['verbose 1', 1],
    ['verbose an object', {}],
  ] as const)('with %s, debug writes nothing and the rest write', (_name, verbose) => {
    const lines: string[] = []
    const write = (text: string): void => {
      lines.push(text)
    }
    const log =
      verbose === 'none'
        ? createLogger({ write })
        : createLogger({ verbose: verbose as unknown as boolean, write })
    expect(log.verbose).toBe(false)
    log.debug('d')
    expect(lines).toEqual([])
    log.info('i')
    log.warn('w')
    log.error('e')
    expect(lines).toEqual(['hydraloop: info: i\n', 'hydraloop: warn: w\n', 'hydraloop: error: e\n'])
  })

  it('with verbose true, every level writes', () => {
    const { log, lines } = recording(true)
    expect(log.verbose).toBe(true)
    log.debug('d')
    log.info('i')
    log.warn('w')
    log.error('e')
    expect(lines).toEqual([
      'hydraloop: debug: d\n',
      'hydraloop: info: i\n',
      'hydraloop: warn: w\n',
      'hydraloop: error: e\n',
    ])
  })

  it('calls write once per line, at the call, with only the line', () => {
    const calls: unknown[][] = []
    const write = (...args: unknown[]): void => {
      calls.push(args)
    }
    const log = createLogger({ verbose: true, write })
    expect(calls).toHaveLength(0)
    log.warn('first\nsecond\nthird')
    expect(calls).toEqual([['hydraloop: warn: first second third\n']])
    log.debug('')
    expect(calls).toHaveLength(2)
    expect(calls[1]).toEqual(['hydraloop: debug:\n'])
  })

  it.each(['info', 'warn', 'error'] as const)('a throw from write goes up from %s', (level) => {
    const broken = new Error('stream is broken')
    const log = createLogger({
      write: () => {
        throw broken
      },
    })
    let caught: unknown
    try {
      log[level]('x')
    } catch (error) {
      caught = error
    }
    expect(caught).toBe(broken)
  })

  it('a throw from write goes up from debug with verbose, and debug with no verbose never calls write', () => {
    const broken = new Error('stream is broken')
    let calls = 0
    const write = (): void => {
      calls += 1
      throw broken
    }
    expect(() => createLogger({ write }).debug('x')).not.toThrow()
    expect(calls).toBe(0)
    expect(() => createLogger({ verbose: true, write }).debug('x')).toThrow(broken)
    expect(calls).toBe(1)
  })
})

describe('item 4: the default write', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Spies on both streams. Made after the logger, so the logger must look up stderr at the call. */
  function spyStreams(): { err: () => unknown[]; out: () => number } {
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    return {
      err: () => err.mock.calls.map((call) => call[0]),
      out: () => out.mock.calls.length,
    }
  }

  it('writes to process.stderr at the call and never to process.stdout', () => {
    const log = createLogger()
    const spies = spyStreams()
    log.info('hi')
    log.warn('careful\nnow')
    log.error('')
    log.debug('hidden')
    const written = spies.err()
    const outCalls = spies.out()
    vi.restoreAllMocks()
    expect(written).toEqual([
      'hydraloop: info: hi\n',
      'hydraloop: warn: careful now\n',
      'hydraloop: error:\n',
    ])
    expect(outCalls).toBe(0)
  })

  it('writes debug to process.stderr with verbose true', () => {
    const log = createLogger({ verbose: true })
    const spies = spyStreams()
    log.debug('shown')
    const written = spies.err()
    const outCalls = spies.out()
    vi.restoreAllMocks()
    expect(written).toEqual(['hydraloop: debug: shown\n'])
    expect(outCalls).toBe(0)
  })

  it('a given write is used in place of process.stderr', () => {
    const lines: string[] = []
    const log = createLogger({
      write: (text) => {
        lines.push(text)
      },
    })
    const spies = spyStreams()
    log.info('to the function')
    const written = spies.err()
    const outCalls = spies.out()
    vi.restoreAllMocks()
    expect(lines).toEqual(['hydraloop: info: to the function\n'])
    expect(written).toEqual([])
    expect(outCalls).toBe(0)
  })

  it('a throw from process.stderr.write goes up', () => {
    const log = createLogger()
    const broken = new Error('stderr is closed')
    vi.spyOn(process.stderr, 'write').mockImplementation(() => {
      throw broken
    })
    let caught: unknown
    try {
      log.error('x')
    } catch (error) {
      caught = error
    }
    vi.restoreAllMocks()
    expect(caught).toBe(broken)
  })
})

describe('item 4: the logger object', () => {
  it('is frozen', () => {
    const { log } = recording(true)
    expect(Object.isFrozen(log)).toBe(true)
    const loose = log as unknown as Record<string, unknown>
    expect(() => {
      loose.info = () => {}
    }).toThrow(TypeError)
    expect(() => {
      loose.verbose = false
    }).toThrow(TypeError)
    expect(() => {
      loose.trace = () => {}
    }).toThrow(TypeError)
    expect(log.verbose).toBe(true)
  })

  it('has verbose and the four level functions', () => {
    const { log } = recording()
    expect(typeof log.verbose).toBe('boolean')
    for (const level of LEVELS) {
      expect(typeof log[level]).toBe('function')
    }
  })

  it('destructured functions work with no this', () => {
    const { log, lines } = recording(true)
    const { debug, info, warn, error } = log
    debug('d')
    info('i')
    warn('w')
    error('e')
    expect(lines).toEqual([
      'hydraloop: debug: d\n',
      'hydraloop: info: i\n',
      'hydraloop: warn: w\n',
      'hydraloop: error: e\n',
    ])
  })

  it('a function passed on, or called with another this, still works', () => {
    const { log, lines } = recording()
    const pass = (fn: (message: string) => void, message: string): void => {
      fn(message)
    }
    pass(log.info, 'passed')
    log.warn.call(undefined, 'no this')
    log.error.call({}, 'other this')
    expect(lines).toEqual([
      'hydraloop: info: passed\n',
      'hydraloop: warn: no this\n',
      'hydraloop: error: other this\n',
    ])
  })

  it('two loggers do not share state', () => {
    const a = recording(true)
    const b = recording(false)
    a.log.debug('a')
    b.log.debug('b')
    b.log.info('b')
    expect(a.lines).toEqual(['hydraloop: debug: a\n'])
    expect(b.lines).toEqual(['hydraloop: info: b\n'])
  })
})

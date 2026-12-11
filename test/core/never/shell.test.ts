// Acceptance tests for HL-214 item 14: splitCommands, the shell word splitter under checkCommand.
// The cases come from .hydraloop/specs/HL-214/spec.md.
//
// splitCommands gives a list of simple commands, each { assigns, words }: assigns is a Map of the
// leading NAME=value pairs, words the command and its arguments.
import { describe, expect, it } from 'vitest'
import { checkCommand } from '../../../src/core/never/check.js'
import { splitCommands } from '../../../src/core/never/shell.js'

const CTX = { repo: 'son-nguyen-301/HydraLoop' }

describe('item 14: splitCommands never throws on odd input', () => {
  it.each([
    ['an unterminated single quote', "echo 'abc"],
    ['an unterminated double quote', 'echo "abc'],
    ['a lone backslash', '\\'],
    ['a backslash at the end', 'echo \\'],
    ['an empty string', ''],
    ['only operators', '&& || ; | &'],
    ['only a semicolon', ';'],
    ['${ with no }', 'echo ${'],
    ['an unclosed $(', 'echo $(git push'],
    ['an unclosed backtick', 'echo `git push'],
    ['a heredoc with no end line', 'cat <<EOF\ngit push --force'],
  ])('%s', (_name, cmd) => {
    expect(() => splitCommands(cmd)).not.toThrow()
    expect(Array.isArray(splitCommands(cmd))).toBe(true)
    expect(() => checkCommand(cmd, CTX)).not.toThrow()
  })
})

describe('item 14: the fallback split after a stray ${', () => {
  const cmd = 'git push origin "main" ${'

  it('gives a command whose first four words are git push origin main', () => {
    const found = splitCommands(cmd).some(
      (command) =>
        command.words.length >= 4 &&
        command.words[0] === 'git' &&
        command.words[1] === 'push' &&
        command.words[2] === 'origin' &&
        command.words[3] === 'main',
    )
    expect(found).toBe(true)
  })

  it('checkCommand gives default-branch for it', () => {
    const result = checkCommand(cmd, CTX)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.rule).toBe('default-branch')
    }
  })
})

describe('item 14: a leading NAME=value is in assigns', () => {
  it('FOO=1 git push origin main gives assigns FOO=1 and the words without it', () => {
    const commands = splitCommands('FOO=1 git push origin main')
    expect(commands).toHaveLength(1)
    const [command] = commands
    expect(command.assigns).toBeInstanceOf(Map)
    expect(command.assigns.get('FOO')).toBe('1')
    expect(command.words).toEqual(['git', 'push', 'origin', 'main'])
  })

  it('two leading pairs are both in assigns, in order', () => {
    const [command] = splitCommands('A=1 B=two git status')
    expect([...command.assigns.entries()]).toEqual([
      ['A', '1'],
      ['B', 'two'],
    ])
    expect(command.words).toEqual(['git', 'status'])
  })

  it('a command with no pair has empty assigns', () => {
    const [command] = splitCommands('git status')
    expect(command.assigns.size).toBe(0)
    expect(command.words).toEqual(['git', 'status'])
  })
})

describe('item 14: each 200,000-character input is split in under 2 seconds', () => {
  const SIZE = 200_000

  /** A word of `size` letters between double quotes, after echo. */
  function longQuotedWord(size: number): string {
    return `echo "${'a'.repeat(size - 'echo ""'.length)}"`
  }

  it.each([
    ['a repeated short command', 'echo a; '.repeat(SIZE / 8)],
    ['one long quoted word', longQuotedWord(SIZE)],
    ['$( repeated', '$('.repeat(SIZE / 2)],
    ['a backtick repeated', '`'.repeat(SIZE)],
    ['a newline repeated', '\n'.repeat(SIZE)],
    ['a backslash and n repeated', '\\n'.repeat(SIZE / 2)],
  ])('%s', (_name, cmd) => {
    expect(cmd).toHaveLength(SIZE)
    const start = performance.now()
    expect(() => splitCommands(cmd)).not.toThrow()
    const took = performance.now() - start
    expect(took).toBeLessThan(2000)
  })
})

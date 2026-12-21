import { describe, expect, it } from 'vitest'
import { WebviewVersion } from '@/api/App'

describe('WebviewVersion.parse', () => {
  it('parses a standard four-segment version', () => {
    expect(WebviewVersion.parse('120.0.2210.144')).toEqual([120, 0, 2210, 144])
  })

  it('parses versions with an arbitrary number of segments', () => {
    expect(WebviewVersion.parse('120')).toEqual([120])
    expect(WebviewVersion.parse('120.0')).toEqual([120, 0])
    expect(WebviewVersion.parse('120.0.2210')).toEqual([120, 0, 2210])
  })

  it('trims leading and trailing whitespace', () => {
    expect(WebviewVersion.parse('  120.0.2210.144  ')).toEqual([120, 0, 2210, 144])
  })

  it('strips -beta / +build style suffixes', () => {
    expect(WebviewVersion.parse('120.0.2210.144-beta')).toEqual([120, 0, 2210, 144])
    expect(WebviewVersion.parse('120.0.2210.144+meta')).toEqual([120, 0, 2210, 144])
    expect(WebviewVersion.parse('120.0.2210.144-beta.1+build.2')).toEqual([120, 0, 2210, 144])
  })

  it('parses leading zeros as numeric values', () => {
    expect(WebviewVersion.parse('00120.000.0.01')).toEqual([120, 0, 0, 1])
  })

  it('returns null for invalid formats', () => {
    expect(WebviewVersion.parse('')).toBeNull()
    expect(WebviewVersion.parse('   ')).toBeNull()
    expect(WebviewVersion.parse('abc')).toBeNull()
    expect(WebviewVersion.parse('1.0.a')).toBeNull()
    expect(WebviewVersion.parse('1..0')).toBeNull()
    expect(WebviewVersion.parse('1.0.')).toBeNull()
    expect(WebviewVersion.parse('.1.0')).toBeNull()
    expect(WebviewVersion.parse('1,0,1')).toBeNull()
    expect(WebviewVersion.parse('-1.0')).toBeNull()
    expect(WebviewVersion.parse('1.0-alpha')).not.toBeNull() // suffix is stripped
  })

  it('returns null when a segment exceeds the safe integer range', () => {
    // greater than Number.MAX_SAFE_INTEGER
    expect(WebviewVersion.parse('99999999999999999999.0')).toBeNull()
  })

  it('returns null for NaN-producing segments', () => {
    // "1e3" does not match the regex, rejected by the format check
    expect(WebviewVersion.parse('1e3')).toBeNull()
    expect(WebviewVersion.parse('Infinity')).toBeNull()
  })
})

describe('WebviewVersion.compare', () => {
  it('returns 1 when the left side is greater', () => {
    expect(WebviewVersion.compare([120, 0, 2210, 144], [120, 0, 2210, 91])).toBe(1)
    expect(WebviewVersion.compare([120], [119])).toBe(1)
    expect(WebviewVersion.compare([120, 1], [120, 0, 9999])).toBe(1)
  })

  it('returns -1 when the left side is smaller', () => {
    expect(WebviewVersion.compare([119, 0], [120, 0])).toBe(-1)
    expect(WebviewVersion.compare([120, 0, 2210, 91], [120, 0, 2210, 144])).toBe(-1)
  })

  it('returns 0 when versions are equal', () => {
    expect(WebviewVersion.compare([120, 0, 2210, 144], [120, 0, 2210, 144])).toBe(0)
    expect(WebviewVersion.compare([], [])).toBe(0)
    expect(WebviewVersion.compare([], [0, 0, 0])).toBe(0)
  })

  it('treats missing segments as 0 when lengths differ', () => {
    expect(WebviewVersion.compare([120, 0], [120, 0, 0, 0])).toBe(0)
    expect(WebviewVersion.compare([120], [120, 0, 0, 1])).toBe(-1)
    expect(WebviewVersion.compare([120, 0, 0, 1], [120])).toBe(1)
  })

  it('compares numerically, not lexicographically', () => {
    // 144 > 91 numerically, even though "91" > "144" lexicographically
    expect(WebviewVersion.compare([120, 0, 2210, 144], [120, 0, 2210, 91])).toBe(1)
  })

  it('treats an invalid left side as smaller than a valid one', () => {
    expect(WebviewVersion.compare(null, [120, 0])).toBe(-1)
  })

  it('treats an invalid right side as greater than a valid one', () => {
    expect(WebviewVersion.compare([120, 0], null)).toBe(1)
  })

  it('treats two invalid inputs as equal', () => {
    expect(WebviewVersion.compare(null, null)).toBe(0)
  })

  it('is symmetric', () => {
    const a: [number[], number[]] = [[120, 0, 2210, 144], [120, 0, 2210, 91]]
    expect(WebviewVersion.compare(a[0], a[1])).toBe(-WebviewVersion.compare(a[1], a[0]))
  })
})

describe('WebviewVersion.compareStr', () => {
  it('compares valid version strings', () => {
    expect(WebviewVersion.compareStr('120.0.2210.144', '120.0.2210.91')).toBe(1)
    expect(WebviewVersion.compareStr('119.0', '120.0')).toBe(-1)
    expect(WebviewVersion.compareStr('120.0', '120.0.0.0')).toBe(0)
  })

  it('ignores suffixes', () => {
    expect(WebviewVersion.compareStr('120.0.2210.144-beta', '120.0.2210.144')).toBe(0)
  })

  it('treats a valid input as greater than an invalid one', () => {
    expect(WebviewVersion.compareStr('abc', '120.0')).toBe(-1)
    expect(WebviewVersion.compareStr('120.0', 'abc')).toBe(1)
  })

  it('returns 0 when both inputs are invalid', () => {
    expect(WebviewVersion.compareStr('abc', 'xyz')).toBe(0)
    expect(WebviewVersion.compareStr('', '')).toBe(0)
  })
})

describe('WebviewVersion.isAtLeast', () => {
  it('returns true when v > min', () => {
    expect(WebviewVersion.isAtLeast('120.0.2210.144', '120.0.2210.0')).toBe(true)
  })

  it('returns true when v == min', () => {
    expect(WebviewVersion.isAtLeast('120.0.2210.144', '120.0.2210.144')).toBe(true)
  })

  it('returns false when v < min', () => {
    expect(WebviewVersion.isAtLeast('119.0', '120.0')).toBe(false)
  })

  it('treats missing segments as 0: 120.0 == 120.0.0.0', () => {
    expect(WebviewVersion.isAtLeast('120.0', '120.0.0.0')).toBe(true)
    expect(WebviewVersion.isAtLeast('120.0.0.0', '120.0')).toBe(true)
  })

  it('ignores suffixes', () => {
    expect(WebviewVersion.isAtLeast('120.0.2210.144-beta', '120.0.2210.144')).toBe(true)
  })

  it('returns false when v is invalid', () => {
    expect(WebviewVersion.isAtLeast('abc', '120.0')).toBe(false)
    expect(WebviewVersion.isAtLeast('', '120.0')).toBe(false)
  })

  it('returns false when min is invalid (even if v is valid and "greater")', () => {
    // this is the key difference from a raw compare(v, min) >= 0
    expect(WebviewVersion.isAtLeast('120.0', 'abc')).toBe(false)
    expect(WebviewVersion.isAtLeast('120.0', '')).toBe(false)
  })

  it('returns false when both inputs are invalid', () => {
    expect(WebviewVersion.isAtLeast('abc', 'xyz')).toBe(false)
  })
})

describe('WebviewVersion.isLessThan', () => {
  it('returns true when v < max', () => {
    expect(WebviewVersion.isLessThan('119.0', '120.0')).toBe(true)
    expect(WebviewVersion.isLessThan('120.0.2210.91', '120.0.2210.144')).toBe(true)
  })

  it('returns false when v == max', () => {
    expect(WebviewVersion.isLessThan('120.0.2210.144', '120.0.2210.144')).toBe(false)
  })

  it('returns false when v > max', () => {
    expect(WebviewVersion.isLessThan('120.0.2210.144', '120.0.2210.0')).toBe(false)
  })

  it('treats missing segments as 0: 120.0 is not less than 120.0.0.0', () => {
    expect(WebviewVersion.isLessThan('120.0', '120.0.0.0')).toBe(false)
  })

  it('returns false when v is invalid', () => {
    expect(WebviewVersion.isLessThan('abc', '120.0')).toBe(false)
  })

  it('returns false when max is invalid (even if v is valid and "smaller")', () => {
    // compare('120.0', 'abc') === 1 → 1 < 0 is false, but the parse guard still rejects it
    expect(WebviewVersion.isLessThan('120.0', 'abc')).toBe(false)
    expect(WebviewVersion.isLessThan('119.0', '')).toBe(false)
  })

  it('returns false when both inputs are invalid', () => {
    expect(WebviewVersion.isLessThan('abc', 'xyz')).toBe(false)
  })

  it('composes into a [min, max) range check', () => {
    const inRange = (v: string, min: string, max: string) =>
      WebviewVersion.isAtLeast(v, min) && WebviewVersion.isLessThan(v, max)

    expect(inRange('120.0.0.0', '120.0.0.0', '121.0.0.0')).toBe(true)
    expect(inRange('120.5.0.0', '120.0.0.0', '121.0.0.0')).toBe(true)
    expect(inRange('121.0.0.0', '120.0.0.0', '121.0.0.0')).toBe(false) // upper bound exclusive
    expect(inRange('119.9.0.0', '120.0.0.0', '121.0.0.0')).toBe(false)
  })
})

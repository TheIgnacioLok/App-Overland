import type { LonLat } from './types'

const RAD = Math.PI / 180

export function haversine(a: LonLat, b: LonLat): number {
  const h =
    Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function lineKm(line: LonLat[]): number {
  let km = 0
  for (let i = 1; i < line.length; i++) km += haversine(line[i - 1], line[i])
  return km
}

/** Punto a una fracción (0 a 1) del largo de la línea. */
export function along(line: LonLat[], fraction: number): LonLat {
  let left = lineKm(line) * fraction
  for (let i = 1; i < line.length; i++) {
    const d = haversine(line[i - 1], line[i])
    if (d >= left && d > 0) {
      const f = left / d
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f]
    }
    left -= d
  }
  return line[line.length - 1]
}

/** Polilínea codificada con 6 decimales, el formato de Valhalla. */
export function decodePolyline(s: string): LonLat[] {
  const out: LonLat[] = []
  let i = 0
  let lat = 0
  let lon = 0
  const next = () => {
    let shift = 0
    let result = 0
    let b: number
    do {
      b = s.charCodeAt(i++) - 63
      result |= (b & 31) << shift
      shift += 5
    } while (b >= 32)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (i < s.length) {
    lat += next()
    lon += next()
    out.push([lon / 1e6, lat / 1e6])
  }
  return out
}

export function encodePolyline(line: LonLat[]): string {
  let out = ''
  let pLat = 0
  let pLon = 0
  const put = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1
    while (n >= 32) {
      out += String.fromCharCode((32 | (n & 31)) + 63)
      n >>= 5
    }
    out += String.fromCharCode(n + 63)
  }
  for (const [lon, lat] of line) {
    const a = Math.round(lat * 1e6)
    const o = Math.round(lon * 1e6)
    put(a - pLat)
    put(o - pLon)
    pLat = a
    pLon = o
  }
  return out
}

/** Douglas-Peucker. La tolerancia va en grados; 0,00004 son unos 4 metros. */
export function simplify(line: LonLat[], tolerance = 0.00004): LonLat[] {
  if (line.length < 3) return line
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const stack: [number, number][] = [[0, line.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = line[a]
    const dx = line[b][0] - ax
    const dy = line[b][1] - ay
    const len2 = dx * dx + dy * dy
    let max = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const px = line[i][0] - ax
      const py = line[i][1] - ay
      const f = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0
      const d = Math.hypot(px - f * dx, py - f * dy)
      if (d > max) {
        max = d
        at = i
      }
    }
    if (max > tolerance) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  return line.filter((_, i) => keep[i])
}

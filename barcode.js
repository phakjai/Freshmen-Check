// Code 128 barcode of a student id, drawn as SVG. Digits go in pairs (code set C);
// an odd last digit switches to set B. Staff phones read it with zxing, like the barcode on the student card.
// Checked against barcode128.py and decoded with zxing (see the commit that added this file).

const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ')

// Values of the symbols: start C, digit pairs, [code B + last digit], checksum, stop.
function code128Values(digits) {
  if (!/^\d+$/.test(digits)) throw new Error('digits only')
  const v = [105]
  let d = digits
  while (d.length >= 2) { v.push(Number(d.slice(0, 2))); d = d.slice(2) }
  if (d) v.push(100, d.charCodeAt(0) - 32)
  let sum = v[0]
  for (let i = 1; i < v.length; i++) sum += i * v[i]
  return v.concat(sum % 103, 106)
}

// Bar and space widths in modules, starting with a bar ("2122221...").
function code128Widths(digits) {
  return code128Values(digits).map(x => CODE128[x]).join('')
}

// Bars as [x, width] in modules, with a quiet zone on each side.
function code128Bars(digits, quiet = 10) {
  const w = code128Widths(digits)
  const bars = []
  let x = quiet
  for (let k = 0; k < w.length; k++) {
    const n = Number(w[k])
    if (k % 2 === 0) bars.push([x, n])
    x += n
  }
  return { bars, total: x + quiet }
}

function code128Svg(digits, height = 60, label = '') {
  const { bars, total } = code128Bars(digits)
  const rects = bars.map(([x, n]) => `<rect x="${x}" width="${n}" height="${height}"/>`).join('')
  return `<svg class="barcode" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${total}" height="${height}" fill="#fff"/><g fill="#141414">${rects}</g></svg>`
}

if (typeof module !== 'undefined') module.exports = { code128Values, code128Widths, code128Bars, code128Svg }

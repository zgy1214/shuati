// Decode the raw DEFLATE blocks produced by scripts/cfa/build.js without Node APIs.
const inflate = require('./inflate')
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function bytes(text) {
  if (typeof wx !== 'undefined' && wx.base64ToArrayBuffer) {
    return new Uint8Array(wx.base64ToArrayBuffer(text))
  }
  const result = new Uint8Array(Math.floor(text.length * 3 / 4))
  let bits = 0, n = 0, index = 0
  for (let i = 0; i < text.length && text[i] !== '='; i++) {
    bits = (bits << 6) | alphabet.indexOf(text[i])
    n += 6
    if (n >= 8) {
      n -= 8
      result[index++] = bits >> n
    }
  }
  return result.subarray(0, index)
}

module.exports = function unpack(text, length) {
  const raw = inflate(bytes(text), new Uint8Array(length))
  const parts = []
  let part = ''
  for (let i = 0; i < raw.length;) {
    let c = raw[i++]
    if (c >= 128) {
      let n = c < 224 ? 1 : c < 240 ? 2 : 3
      c &= 63 >> n
      while (n--) c = (c << 6) | (raw[i++] & 63)
      if (c > 65535) {
        c -= 65536
        part += String.fromCharCode(0xd800 + (c >> 10))
        c = 0xdc00 + (c & 1023)
      }
    }
    part += String.fromCharCode(c)
    if (part.length >= 4096) {
      parts.push(part)
      part = ''
    }
  }
  return JSON.parse(parts.join('') + part)
}

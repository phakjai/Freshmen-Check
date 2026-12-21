/**
 * เช็คสิทธิ์รับเสื้อ: ค้นทีละคน แล้วส่งกลับแค่แถวของคนนั้น
 *
 * GET ?faculty=<คีย์คณะ>&id=<รหัสนักศึกษา 13 หลัก>
 *   { ok: true, found: true, student: { id, firstName, lastName, size, branch, round, laterSize? } }
 *     round 1 = กรอกรอบแรก (เสื้อล็อตแรก แจก 22–23 ธ.ค.) · round 2 = กรอกครั้งแรกในรอบเก็บตก (เสื้อล็อตหลัง ยังไม่มา)
 *     laterSize = คนรอบแรกที่มากรอกอีกครั้งในรอบเก็บตกแล้วขอไซส์อื่น (รอบนี้ยังได้ไซส์รอบแรก)
 *     faculty = มีเมื่อข้อมูลรอบแรกอยู่คนละคณะกับที่เลือก (กรอกรอบแรกที่คณะหนึ่ง แล้วไปกรอกรอบเก็บตกที่อีกคณะ)
 *   { ok: true, found: false }
 *   { ok: false, error: 'invalid_faculty' | 'invalid_id' | 'server' }
 *
 * SPREADSHEETS (คีย์คณะ → ID ชีต) อยู่ในไฟล์ Config.gs ซึ่งไม่เก็บใน git
 */

const FRESH_TTL = 300   // วินาที: อ่านชีตใหม่ทุก 5 นาที (คนที่เพิ่งส่งฟอร์มจะเช็คเจอภายใน 5 นาที)
const KEEP_TTL = 21600  // วินาที: เก็บชุดล่าสุดไว้ตอบระหว่างกำลังอ่านชีตใหม่ (ค่าสูงสุดของ CacheService)
const BUCKETS = 10      // แบ่งดัชนีคณะละ 10 ก้อนตามเลขท้ายรหัส (CacheService รับได้ 100KB ต่อ key)
const CACHE = 'fc2'     // เปลี่ยนเมื่อรูปแบบดัชนีเปลี่ยน แคชชุดเก่าจะไม่ถูกใช้
// ฟอร์มเปิดรอบเก็บตก 17–30 ก.ย. 2569 หลังเงียบไปตั้งแต่ 9 ส.ค. คำตอบตั้งแต่วันนี้ = รอบเก็บตก (แอปสตาฟใช้วันเดียวกัน)
const LATER_ROUND_FROM = new Date(2026, 8, 1)
const COLUMNS = {
  id: 'รหัสนักศึกษา',
  firstName: 'ชื่อจริง',
  lastName: 'นามสกุล',
  size: 'ไซส์เสื้อ',
  branch: 'สาขา',
  time: 'Timestamp',
}
const FIELDS = ['firstName', 'lastName', 'size', 'branch']

function doGet(e) {
  const p = (e && e.parameter) || {}
  const faculty = String(p.faculty || '')
  const id = normalizeId(p.id)
  if (!Object.prototype.hasOwnProperty.call(SPREADSHEETS, faculty)) return json({ ok: false, error: 'invalid_faculty' })
  if (!/^\d{13}$/.test(id)) return json({ ok: false, error: 'invalid_id' })
  try {
    let row = getBucket(faculty, Number(id.slice(-1)))[id]
    if (!row) return json({ ok: true, found: false })
    let at = faculty
    if (row[4] === 2) { // คนรอบเก็บตกของคณะนี้ อาจเคยกรอกรอบแรกที่คณะอื่น: ใช้ข้อมูลรอบแรก (แอปสตาฟนำเข้าไว้ที่คณะนั้น)
      const first = firstRoundElsewhere(faculty, id)
      if (first) {
        row = first.row.slice(0, 5).concat(otherSize(first.row[2], row[2]) || first.row[5] || '')
        at = first.faculty
      }
    }
    const student = { id }
    FIELDS.forEach((f, i) => { student[f] = row[i] })
    student.round = row[4] || 1
    if (row[5]) student.laterSize = row[5]
    if (at !== faculty) student.faculty = at
    return json({ ok: true, found: true, student })
  } catch (err) {
    console.error(err)
    return json({ ok: false, error: 'server' })
  }
}

/**
 * คืนก้อนดัชนี { รหัส: [ชื่อ, นามสกุล, ไซส์, สาขา, รอบ, ไซส์ที่ขอในรอบเก็บตก] } ของเลขท้ายรหัส b
 * - ปกติอ่านจากแคช
 * - ครบ 5 นาที: request แรกที่ได้ล็อกอ่านชีตใหม่ คนอื่นได้ชุดเดิมไปก่อน ไม่ต้องรอ
 * - ไม่มีอะไรในแคชเลย (เพิ่ง deploy หรือแคชหลุด): รอคนที่กำลังอ่านอยู่ได้ไม่เกิน 10 วิ
 */
function getBucket(faculty, b) {
  const cache = CacheService.getScriptCache()
  const sheetId = SPREADSHEETS[faculty]
  const freshKey = `${CACHE}:fresh:${sheetId}`
  const dataKey = `${CACHE}:${sheetId}:${b}`

  const got = cache.getAll([freshKey, dataKey])
  if (got[dataKey] != null && got[freshKey] != null) return JSON.parse(got[dataKey])

  const stale = got[dataKey] != null ? JSON.parse(got[dataKey]) : null
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(stale ? 50 : 10000)) {
    if (stale) return stale
    return readFaculty(faculty).buckets[b] // รอนานเกิน: อ่านชีตตรง ๆ โดยไม่แคช
  }
  try {
    const again = cache.getAll([freshKey, dataKey])
    if (again[dataKey] != null && again[freshKey] != null) return JSON.parse(again[dataKey])

    const { buckets } = readFaculty(faculty)
    const out = {}
    buckets.forEach((m, i) => { out[`${CACHE}:${sheetId}:${i}`] = JSON.stringify(m) })
    try {
      cache.putAll(out, KEEP_TTL)
      cache.put(freshKey, '1', FRESH_TTL)
    } catch (err) {
      console.error(`แคช ${faculty} ไม่สำเร็จ: ${err.message}`) // ยังตอบได้ แค่ช้าลง
    }
    return buckets[b]
  } finally {
    lock.releaseLock()
  }
}

/** หาคำตอบรอบแรกของรหัสนี้ในคณะอื่น (ไม่เจอหรืออ่านไม่ได้ = null) */
function firstRoundElsewhere(faculty, id) {
  for (const f of Object.keys(SPREADSHEETS)) {
    if (f === faculty) continue
    try {
      const row = getBucket(f, Number(id.slice(-1)))[id]
      if (row && row[4] === 1) return { faculty: f, row }
    } catch (err) {
      console.error(err)
    }
  }
  return null
}

/**
 * อ่านชีตคำตอบฟอร์มของคณะ แล้วสร้างดัชนี
 * - รอบแรก: แถวหลังทับแถวก่อน (ส่งซ้ำในรอบแรก = ใช้คำตอบล่าสุดของรอบแรก)
 * - รอบเก็บตก: ถ้าเคยกรอกรอบแรกแล้ว ยังใช้ข้อมูลรอบแรก จดแค่ไซส์ที่ขอใหม่ (ถ้าต่าง) · ถ้าไม่เคย = คนรอบเก็บตก
 * - แถวเรียงตามเวลาที่ส่ง แถวที่ไม่มีเวลา (ผู้จัดพิมพ์เพิ่มเอง) นับเป็นรอบเดียวกับแถวข้างบน
 */
function readFaculty(faculty) {
  const rows = SpreadsheetApp.openById(SPREADSHEETS[faculty]).getSheets()[0].getDataRange().getValues()
  const head = (rows.shift() || []).map(h => String(h).trim())
  const col = {}
  const missing = []
  Object.keys(COLUMNS).forEach(k => {
    col[k] = head.indexOf(COLUMNS[k])
    if (col[k] < 0) missing.push(COLUMNS[k])
  })
  if (col.id < 0) throw new Error(`${faculty}: ไม่พบคอลัมน์ "${COLUMNS.id}"`)

  const buckets = Array.from({ length: BUCKETS }, () => ({}))
  let later = false
  rows.forEach(r => {
    const t = col.time < 0 ? '' : r[col.time]
    if (t instanceof Date && !isNaN(t)) later = t >= LATER_ROUND_FROM
    const id = normalizeId(r[col.id])
    if (!id) return
    const fields = FIELDS.map(f => (col[f] < 0 ? '' : String(r[col[f]]).trim()))
    const b = buckets[Number(id.slice(-1))]
    const prev = b[id]
    if (!later) b[id] = fields.concat(1, prev && prev[4] === 2 ? otherSize(fields[2], prev[2]) : '')
    else if (!prev || prev[4] === 2) b[id] = fields.concat(2, '')
    else prev[5] = otherSize(prev[2], fields[2])
  })
  return { buckets, rows: rows.length, missing }
}

/** ไซส์ที่ขอในรอบเก็บตก ถ้าต่างจากรอบแรก ("L : 42" กับ "L:42" ถือว่าเท่ากัน) */
function otherSize(first, asked) {
  const code = s => String(s).split(':')[0].replace(/\s+/g, '').toUpperCase()
  return code(first) === code(asked) ? '' : asked
}

/** เหลือแต่ตัวเลข และแปลงเลขไทยเป็นเลขอารบิก */
function normalizeId(v) {
  return String(v == null ? '' : v)
    .replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\D/g, '')
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}

/**
 * กด Run ฟังก์ชันนี้ใน editor หลังวางโค้ด: เช็คว่าทุกชีตมีคอลัมน์ครบ และขนาดก้อนไม่เกินเพดานแคช
 * พิมพ์แค่ตัวเลข ไม่พิมพ์ข้อมูลส่วนตัว
 */
function checkSetup() {
  Object.keys(SPREADSHEETS).forEach(faculty => {
    try {
      const { buckets, rows, missing } = readFaculty(faculty)
      const people = buckets.reduce((n, m) => n + Object.keys(m).length, 0)
      const all = buckets.reduce((a, m) => a.concat(Object.keys(m).map(k => m[k])), [])
      const late = all.filter(v => v[4] === 2).length
      const asked = all.filter(v => v[5]).length
      const maxKB = Math.max(...buckets.map(m => utf8Bytes(JSON.stringify(m)))) / 1024
      console.log(
        `${faculty}: ${rows} แถว · ${people} คน (ไม่นับซ้ำ) · รอบแรก ${people - late} · รอบเก็บตก ${late}` +
          ` · ขอเปลี่ยนไซส์ในรอบเก็บตก ${asked} · ก้อนใหญ่สุด ${maxKB.toFixed(1)} KB จาก 100 KB` +
          (missing.length ? ` · ไม่พบคอลัมน์: ${missing.join(', ')}` : ''),
      )
    } catch (err) {
      console.error(`${faculty}: ${err.message}`)
    }
  })
}

function utf8Bytes(s) {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
  }
  return n
}

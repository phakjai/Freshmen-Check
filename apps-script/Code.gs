/**
 * เช็คสิทธิ์รับเสื้อ: ค้นทีละคน แล้วส่งกลับแค่แถวของคนนั้น
 *
 * GET ?faculty=<คีย์คณะ>&id=<รหัสนักศึกษา 13 หลัก>
 *   { ok: true, found: true, student: { id, firstName, lastName, size, branch } }
 *   { ok: true, found: false }
 *   { ok: false, error: 'invalid_faculty' | 'invalid_id' | 'server' }
 *
 * SPREADSHEETS (คีย์คณะ → ID ชีต) อยู่ในไฟล์ Config.gs ซึ่งไม่เก็บใน git
 */

const FRESH_TTL = 300   // วินาที: อ่านชีตใหม่ทุก 5 นาที (คนที่เพิ่งส่งฟอร์มจะเช็คเจอภายใน 5 นาที)
const KEEP_TTL = 21600  // วินาที: เก็บชุดล่าสุดไว้ตอบระหว่างกำลังอ่านชีตใหม่ (ค่าสูงสุดของ CacheService)
const BUCKETS = 10      // แบ่งดัชนีคณะละ 10 ก้อนตามเลขท้ายรหัส (CacheService รับได้ 100KB ต่อ key)
const COLUMNS = {
  id: 'รหัสนักศึกษา',
  firstName: 'ชื่อจริง',
  lastName: 'นามสกุล',
  size: 'ไซส์เสื้อ',
  branch: 'สาขา',
}
const FIELDS = ['firstName', 'lastName', 'size', 'branch']

function doGet(e) {
  const p = (e && e.parameter) || {}
  const faculty = String(p.faculty || '')
  const id = normalizeId(p.id)
  if (!Object.prototype.hasOwnProperty.call(SPREADSHEETS, faculty)) return json({ ok: false, error: 'invalid_faculty' })
  if (!/^\d{13}$/.test(id)) return json({ ok: false, error: 'invalid_id' })
  try {
    const row = getBucket(faculty, Number(id.slice(-1)))[id]
    if (!row) return json({ ok: true, found: false })
    const student = { id }
    FIELDS.forEach((f, i) => { student[f] = row[i] })
    return json({ ok: true, found: true, student })
  } catch (err) {
    console.error(err)
    return json({ ok: false, error: 'server' })
  }
}

/**
 * คืนก้อนดัชนี { รหัส: [ชื่อ, นามสกุล, ไซส์, สาขา] } ของเลขท้ายรหัส b
 * - ปกติอ่านจากแคช
 * - ครบ 5 นาที: request แรกที่ได้ล็อกอ่านชีตใหม่ คนอื่นได้ชุดเดิมไปก่อน ไม่ต้องรอ
 * - ไม่มีอะไรในแคชเลย (เพิ่ง deploy หรือแคชหลุด): รอคนที่กำลังอ่านอยู่ได้ไม่เกิน 10 วิ
 */
function getBucket(faculty, b) {
  const cache = CacheService.getScriptCache()
  const sheetId = SPREADSHEETS[faculty]
  const freshKey = `fc1:fresh:${sheetId}`
  const dataKey = `fc1:${sheetId}:${b}`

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
    buckets.forEach((m, i) => { out[`fc1:${sheetId}:${i}`] = JSON.stringify(m) })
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

/** อ่านชีตคำตอบฟอร์มของคณะ แล้วสร้างดัชนี แถวหลังทับแถวก่อน (ส่งฟอร์มซ้ำ = ใช้คำตอบล่าสุด) */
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
  rows.forEach(r => {
    const id = normalizeId(r[col.id])
    if (!id) return
    buckets[Number(id.slice(-1))][id] = FIELDS.map(f => (col[f] < 0 ? '' : String(r[col[f]]).trim()))
  })
  return { buckets, rows: rows.length, missing }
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
      const maxKB = Math.max(...buckets.map(m => utf8Bytes(JSON.stringify(m)))) / 1024
      console.log(
        `${faculty}: ${rows} แถว · ${people} คน (ไม่นับซ้ำ) · ก้อนใหญ่สุด ${maxKB.toFixed(1)} KB จาก 100 KB` +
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

// Apps Script (apps-script/Code.gs): ค้นทีละคน ส่งกลับแค่แถวของคนนั้น
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwGXqRZyvBgP-XqvZR3Seh24-6qUtvsHnT9Ed5xbcraywmTXy6JDm_0ggorAzYkQgeo/exec'
const REQUEST_TIMEOUT = 10000
const RETRY_DELAYS = [600, 1500] // เน็ตหลุดหรือ server ไม่ว่าง: ลองใหม่อัตโนมัติ 2 ครั้ง

// วันและจุดรับเสื้อบนบัตร (แก้ที่นี่ที่เดียว ส่วนข้อความหน้าเว็บอยู่ใน index.html)
const PICKUP = { days: 'อังคาร–พุธ', date: '22–23 ธ.ค. 2569', place: 'อาคารบริหารเก่า', room: '(ตึกกองงาน)' }
// รอบที่ Apps Script บอกมา: 1 = กรอกรอบแรก รับเสื้อล็อตนี้ · 2 = กรอกรอบเก็บตก เสื้อยังไม่มา
const LATER_ROUND_DATES = '17–30 ก.ย.'
// "XL : 44" → "XL" (ตรงกับที่แอปสตาฟแสดง)
const sizeCode = v => String(v || '').split(':')[0].replace(/\s+/g, '').toUpperCase()

// value ต้องตรงกับชื่อคณะใน apps-script/Config.gs
const FACULTIES = [
  { value: 'เทคโน', label: 'คณะเทคโนโลยีและการจัดการอุตสาหกรรม' },
  { value: 'วิศวะ', label: 'คณะวิศวกรรมศาสตร์' },
  { value: 'อก.', label: 'คณะอุตสาหกรรมเกษตรดิจิทัล' },
  { value: 'บริหาร', label: 'คณะบริหารธุรกิจและอุตสาหกรรมบริการ' },
  { value: 'วิทยาศาสตร์ประยุกต์', label: 'คณะวิทยาศาสตร์ประยุกต์' },
]
const facultyLabel = v => (FACULTIES.find(f => f.value === v) || {}).label || v

const JAZZ = ['#ae1212', '#c9261a', '#e2451f', '#f36d2a', '#ffa14a']
const PINK = ['#d64545', '#ea8080', '#f7c2c2']

/* ---------- icons (24×24 line icons) ---------- */
const ICONS = {
  down: ['<path d="M6 9l6 6 6-6"/>', 2],
  arrow: ['<path d="M5 12h14M13 6l6 6-6 6"/>', 2],
  check: ['<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.4],
  alert: ['<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>', 2],
  info: ['<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.01"/>', 1.8],
  cal: ['<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>', 1.8],
  pin: ['<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>', 1.8],
  x: ['<path d="M6 6l12 12M18 6L6 18"/>', 2],
  search: ['<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8.8 8.8l4.4 4.4M13.2 8.8l-4.4 4.4"/>', 2],
  clock: ['<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 1.9],
  wifi: ['<path d="M2.5 8.5a15 15 0 0 1 19 0M5.5 12a10.5 10.5 0 0 1 13 0M8.6 15.4a5.5 5.5 0 0 1 6.8 0M12 19v.01M3 3l18 18"/>', 2],
  dl: ['<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', 2],
}
function icon(name) {
  const [paths, sw] = ICONS[name]
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}
function fillIcons(root = document) {
  root.querySelectorAll('.ic[data-ic]').forEach(el => { if (!el.firstChild) el.innerHTML = icon(el.dataset.ic) })
}

/* ---------- the stepped rings behind the hero and the ticket stub ---------- */
function ring(cx, cy, R, i, sq) {
  const pts = []
  for (let k = 0; k < 48; k++) {
    const a = (2 * Math.PI * k) / 48
    const rr = R * (1 + 0.06 * Math.sin(5 * a + i) + 0.04 * Math.cos(3 * a - i))
    pts.push([cx + rr * Math.cos(a), cy + rr * sq * Math.sin(a)])
  }
  return pts
}
function stepsSvg(w, h, cx, cy, cols, r0, dr, cls = '', fit = 'xMidYMid slice') {
  const paths = cols.map((c, i) => {
    const R = r0 - i * dr
    if (R <= 0) return ''
    const d = 'M' + ring(cx, cy, R, i, 0.92).map(p => p.map(Math.round).join(' ')).join(' L') + ' Z'
    return `<path d="${d}" fill="${c}" style="transform-origin:${cx}px ${cy}px;animation-delay:${-i * 1.7}s"/>`
  }).join('')
  return `<svg class="steps ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${fit}" aria-hidden="true">${paths}</svg>`
}
function drawHero() {
  document.getElementById('hero-bg').innerHTML =
    stepsSvg(350, 520, 260, 360, JAZZ, 400, 76, 'steps-narrow', 'xMinYMin meet') +
    stepsSvg(200, 200, 100, 100, PINK, 100, 26, 'pink-narrow') +
    stepsSvg(1400, 1400, 700, 700, JAZZ, 660, 121, 'steps-tab', 'xMidYMid meet') +
    stepsSvg(1200, 620, 672, 700, JAZZ, 640, 118, 'steps-wide', 'xMidYMax slice') +
    stepsSvg(260, 260, 130, 130, PINK, 130, 34, 'pink-wide')
}

/* ---------- small DOM helper: text always goes in as text, never as HTML ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'html') el.innerHTML = v // only for our own icons and barcode
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid)
  return el
}
const ic = name => h('span', { class: 'ic', html: icon(name) })

/* ---------- data ---------- */

// เว็บเวอร์ชันก่อนเก็บรายชื่อทั้งคณะไว้ในเครื่อง ล้างทิ้ง
function clearOldCache() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith('shirt_data')).forEach(k => localStorage.removeItem(k))
  } catch (_) {}
}

// เหลือแต่ตัวเลข และแปลงเลขไทยเป็นเลขอารบิก ("s6903…@email…", "69-03…" ก็ใช้ได้)
function normalizeId(v) {
  return String(v || '').replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0e50)).replace(/\D/g, '')
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function fetchJson(url) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

// คืน { found, student } ของคนเดียว
async function lookupStudent(faculty, id) {
  const url = `${APPS_SCRIPT_URL}?faculty=${encodeURIComponent(faculty)}&id=${encodeURIComponent(id)}`
  let lastError
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    if (attempt) await sleep(RETRY_DELAYS[attempt - 1])
    try {
      const data = await fetchJson(url)
      if (data && data.ok) return data
      lastError = new Error((data && data.error) || 'bad_response')
      if (data && data.error && data.error !== 'server') break // ข้อมูลที่ส่งไปผิด ลองซ้ำก็ไม่หาย
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

/* ---------- form ---------- */
const form = document.getElementById('check')
const sidEl = document.getElementById('sid')
const submitEl = document.getElementById('submit')
let checking = false

/* ---------- faculty picker: our own dropdown (select-only combobox, focus stays on the button) ---------- */
const facultyBtn = document.getElementById('faculty')
const facultyBox = document.getElementById('faculty-box')
const facultyList = document.getElementById('faculty-list')
const facultyValue = document.getElementById('faculty-value')
let faculty = ''
let active = -1
const options = () => [...facultyList.children]
const listOpen = () => !facultyList.hidden

function initFaculties() {
  FACULTIES.forEach((f, i) => facultyList.append(h('li', {
    id: `faculty-${i}`, role: 'option', 'aria-selected': 'false',
    onpointerdown: e => e.preventDefault(), // keep focus on the button
    onpointermove: () => setActive(i),
    onclick: () => { chooseFaculty(i); closeList() },
  }, h('span', null, f.label), h('span', { class: 'ic', html: icon('check') }))))

  facultyBtn.addEventListener('click', e => {
    if (e.detail === 0) return // a keyboard click: keydown below already handled it
    listOpen() ? closeList() : openList()
  })
  facultyBtn.addEventListener('keydown', onFacultyKey)
  facultyBtn.addEventListener('blur', () => closeList())
  document.addEventListener('pointerdown', e => { if (listOpen() && !facultyBox.contains(e.target)) closeList() })
}

function openList() {
  if (checking || listOpen()) return
  facultyList.hidden = false
  facultyBox.classList.add('open')
  facultyBtn.setAttribute('aria-expanded', 'true')
  setActive(Math.max(0, FACULTIES.findIndex(f => f.value === faculty)))
  // on a short phone screen, scroll just enough to show the whole list
  const r = facultyList.getBoundingClientRect()
  if (r.bottom > innerHeight - 8) scrollBy({ top: r.bottom - innerHeight + 16, behavior: 'smooth' })
}

function closeList() {
  if (!listOpen()) return
  facultyList.hidden = true
  facultyBox.classList.remove('open')
  facultyBtn.setAttribute('aria-expanded', 'false')
  facultyBtn.removeAttribute('aria-activedescendant')
}

function setActive(i) {
  active = i
  options().forEach((o, k) => o.classList.toggle('active', k === i))
  facultyBtn.setAttribute('aria-activedescendant', `faculty-${i}`)
  options()[i].scrollIntoView({ block: 'nearest' })
}

function chooseFaculty(i) {
  faculty = FACULTIES[i].value
  facultyValue.textContent = FACULTIES[i].label
  facultyValue.classList.remove('placeholder')
  options().forEach((o, k) => o.setAttribute('aria-selected', String(k === i)))
  setError('f-faculty', 'faculty-help', '')
}

function onFacultyKey(e) {
  const last = FACULTIES.length - 1
  if (!listOpen()) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList() }
    return
  }
  const go = {
    ArrowDown: () => setActive(Math.min(last, active + 1)),
    ArrowUp: () => setActive(Math.max(0, active - 1)),
    Home: () => setActive(0),
    End: () => setActive(last),
    Enter: () => { chooseFaculty(active); closeList() },
    ' ': () => { chooseFaculty(active); closeList() },
    Escape: () => closeList(),
  }[e.key]
  if (go) { e.preventDefault(); e.stopPropagation(); go() }
  else if (e.key === 'Tab') closeList()
}

function setError(fieldId, helpId, msg, normal = '') {
  const field = document.getElementById(fieldId)
  const help = document.getElementById(helpId)
  field.classList.remove('error')
  if (msg) {
    void field.offsetWidth // restart the shake
    field.classList.add('error')
  }
  help.textContent = msg || normal
  help.hidden = !(msg || normal)
}
const clearErrors = () => {
  setError('f-faculty', 'faculty-help', '')
  setError('f-sid', 'sid-help', '', 'รหัส 13 หลัก ไม่ต้องใส่ขีด')
}

function setBusy(busy) {
  checking = busy
  form.classList.toggle('busy', busy)
  facultyBtn.disabled = busy
  if (busy) closeList()
  sidEl.readOnly = busy
  submitEl.disabled = busy
  submitEl.replaceChildren(...(busy
    ? [h('span', { class: 'spin', 'aria-hidden': 'true' }), h('span', { class: 'btn-label' }, 'กำลังตรวจสอบ…')]
    : [h('span', { class: 'btn-label' }, 'ตรวจสอบสิทธิ์'), h('span', { class: 'ic', html: icon('arrow') })]))
}

async function check() {
  if (checking) return
  const id = normalizeId(sidEl.value)
  let bad = false
  if (!faculty) { setError('f-faculty', 'faculty-help', 'เลือกคณะก่อน'); bad = true } else setError('f-faculty', 'faculty-help', '')
  if (!id) { setError('f-sid', 'sid-help', 'ใส่รหัสนักศึกษา 13 หลัก'); bad = true }
  else if (id.length !== 13) { setError('f-sid', 'sid-help', `รหัสต้องมี 13 หลัก (ตอนนี้ ${id.length} หลัก)`); bad = true }
  else setError('f-sid', 'sid-help', '', 'รหัส 13 หลัก ไม่ต้องใส่ขีด')
  if (bad) { (!faculty ? facultyBtn : sidEl).focus(); return }

  setBusy(true)
  try {
    const data = await lookupStudent(faculty, id)
    if (!data.found) showNotFound(id, faculty)
    else if (data.student.round === 2) showLater(data.student, faculty)
    else showTicket(data.student, data.student.faculty || faculty) // faculty: ข้อมูลรอบแรกอยู่อีกคณะ
  } catch (err) {
    console.error(err)
    showNetError()
  } finally {
    setBusy(false)
  }
}

form.addEventListener('submit', e => { e.preventDefault(); check() })
sidEl.addEventListener('input', () => {
  if (document.getElementById('f-sid').classList.contains('error')) setError('f-sid', 'sid-help', '', 'รหัส 13 หลัก ไม่ต้องใส่ขีด')
})

/* ---------- overlays ---------- */
const layer = document.getElementById('layer')
let current = null // { backdrop, returnFocus }

function openOverlay(panel, { focus } = {}) {
  closeOverlay(true)
  const backdrop = h('div', { class: 'backdrop', onclick: e => { if (e.target === backdrop) closeOverlay() } }, panel)
  layer.append(backdrop)
  current = { backdrop, returnFocus: document.activeElement }
  document.body.style.overflow = 'hidden'
  ;(focus || panel.querySelector('button')).focus({ preventScroll: true })
}

function closeOverlay(instant) {
  if (!current) return
  const { backdrop, returnFocus } = current
  current = null
  document.body.style.overflow = ''
  if (instant) backdrop.remove()
  else {
    backdrop.classList.add('closing')
    setTimeout(() => backdrop.remove(), 200)
  }
  if (returnFocus && returnFocus.focus) returnFocus.focus({ preventScroll: true })
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && current) closeOverlay()
  if (e.key === 'Tab' && current) { // keep Tab inside the open panel
    const items = [...current.backdrop.querySelectorAll('button, [href]')].filter(el => !el.disabled)
    if (!items.length) return
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
})

const closeBtn = () => h('button', { type: 'button', class: 'x', 'aria-label': 'ปิด', onclick: () => closeOverlay() }, ic('x'))

function dialog(kind, title, body, actions, tone = '') {
  return h('div', { class: 'panel dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' },
    h('span', { class: 'handle' }),
    h('div', { class: 'panel-top' }, h('span', { class: `dialog-icon ${tone}` }, ic(kind)), h('span', { style: 'flex:1' }), closeBtn()),
    h('h2', { class: 'title', id: 'dlg-title' }, title),
    body,
    h('div', { class: 'actions stack' }, actions))
}

function showNotFound(id, faculty) {
  const edit = h('button', { type: 'button', class: 'btn primary', onclick: () => { closeOverlay(); setTimeout(() => { sidEl.focus(); sidEl.select() }, 50) } }, 'แก้ข้อมูล')
  openOverlay(dialog('search', 'ไม่พบข้อมูลของรหัสนี้', [
    h('div', { class: 'query' }, h('b', null, id), h('span', null, facultyLabel(faculty))),
    h('p', { class: 'text' }, 'ตรวจว่าเลือกคณะและพิมพ์รหัสถูกต้อง ถ้าถูกแล้วยังไม่พบ แปลว่าไม่มีชื่อในรายชื่อที่ส่งแบบฟอร์มสั่งเสื้อของคณะนี้'),
  ], [edit]), { focus: edit })
}

// "คณะ · สาขา": สาขาขึ้นบรรทัดใหม่ทั้งชื่อถ้าบรรทัดเดิมไม่พอ ไม่ตัดกลางชื่อ
const facultyBranch = (fac, branch) => (branch ? [fac + ' · ', h('span', { class: 'keep' }, branch)] : fac)

// กรอกฟอร์มครั้งแรกในรอบเก็บตก: มีชื่อ แต่เสื้อล็อตนั้นยังไม่มา ไม่มีบาร์โค้ด
function showLater(student, faculty) {
  const name = [student.firstName, student.lastName].filter(Boolean).join(' ').trim()
  const branch = String(student.branch || '').trim()
  const ok = h('button', { type: 'button', class: 'btn primary', onclick: () => closeOverlay() }, 'เข้าใจแล้ว')
  openOverlay(dialog('clock', 'รอบเก็บตก · เสื้อยังไม่มา', [
    h('div', { class: 'facts later' },
      h('div', { class: 'fact full' }, h('small', null, 'ชื่อ'), h('b', null, name || '—')),
      h('div', { class: 'fact full' }, h('small', null, 'คณะ · สาขา'), h('b', null, facultyBranch(facultyLabel(faculty), branch))),
      h('div', { class: 'fact' }, h('small', null, 'ไซส์ที่สั่ง'), h('b', null, sizeCode(student.size) || '—')),
      h('div', { class: 'fact' }, h('small', null, 'วันรับเสื้อ'), h('b', null, 'จะแจ้งอีกครั้ง'))),
    h('p', { class: 'text' }, 'ชื่อนี้อยู่ในรายชื่อรอบเก็บตก (กรอกฟอร์ม ', h('span', { class: 'nb' }, LATER_ROUND_DATES), ') เสื้อของรอบนี้ยังไม่มาถึง จึงยังรับวันที่ ', h('span', { class: 'nb' }, PICKUP.date), ' ไม่ได้ จะแจ้งวันรับอีกครั้ง'),
  ], [ok], 'wait'), { focus: ok })
}

function showNetError() {
  const retry = h('button', { type: 'button', class: 'btn primary', onclick: () => { closeOverlay(true); check() } }, 'ลองอีกครั้ง')
  openOverlay(dialog('wifi', 'เชื่อมต่อไม่สำเร็จ',
    h('p', { class: 'text' }, 'ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ข้อมูลที่กรอกไว้ยังอยู่ ไม่ต้องพิมพ์ใหม่'),
    [retry, h('button', { type: 'button', class: 'btn secondary', onclick: () => closeOverlay() }, 'ปิด')]), { focus: retry })
}

/* ---------- the pickup ticket ---------- */
const OK_TEXT = 'มีสิทธิ์รับเสื้อรอบแรก'
// กรอกรอบแรกแล้วมากรอกอีกครั้งในรอบเก็บตกเพื่อเปลี่ยนไซส์: รอบนี้ยังได้ไซส์รอบแรก
const SIZE_NOTE = ['ได้ไซส์ตามที่กรอกรอบแรก', v => `คำขอเปลี่ยนเป็น ${v} ในรอบเก็บตกไม่ทันเสื้อล็อตนี้`]
const KEEP = ['เสื้อล็อตนี้'] // ตัดบรรทัดกลางคำนี้ไม่ได้ (ตัวตัดคำไทยไม่รู้จัก "ล็อต")
const keepTogether = text => text.split(new RegExp(`(${KEEP.join('|')})`)).filter(Boolean).map(p => (KEEP.includes(p) ? h('span', { class: 'nb' }, p) : p))
const fmtId = id => `${id.slice(0, 2)} ${id.slice(2, 6)} ${id.slice(6)}`
const thaiDateTime = d => `${d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.`

function showTicket(student, faculty) {
  const s = {
    id: normalizeId(student.id),
    name: [student.firstName, student.lastName].filter(Boolean).join(' ').trim(),
    size: sizeCode(student.size),
    laterSize: sizeCode(student.laterSize),
    branch: String(student.branch || '').trim(),
    faculty: facultyLabel(faculty),
    checkedAt: new Date(),
  }
  const done = h('button', { type: 'button', class: 'btn primary', onclick: () => closeOverlay() }, 'เสร็จแล้ว')
  const save = h('button', { type: 'button', class: 'btn secondary', onclick: () => saveTicket(s, save) }, ic('dl'), h('span', null, 'บันทึกรูป'))

  const ticket = h('article', { class: 'ticket', 'aria-label': 'บัตรรับเสื้อ' },
    h('div', { class: 'stub', html: stepsSvg(350, 124, 300, 164, JAZZ, 240, 48, '', 'xMaxYMax slice') },
      h('p', { class: 'stub-brand' }, 'FRESHMEN 2569'),
      h('p', { class: 'stub-label' }, 'ไซส์เสื้อ'),
      h('p', { class: 'stub-size' }, s.size || '—'),
      h('img', { class: 'stub-shirt', src: 'assets/shirt-69.webp', alt: '' })),
    h('div', { class: 'tmain' },
      h('div', { class: 't-top' },
        h('span', { class: 'ok' }, ic('check'), OK_TEXT),
        h('img', { src: 'assets/so-logo.webp', alt: 'องค์การนักศึกษา' })),
      h('h3', { class: 't-name' }, s.name || '—'),
      h('div', { class: 'facts' },
        h('div', { class: 'fact full' }, h('small', null, 'คณะ · สาขา'), h('b', null, facultyBranch(s.faculty, s.branch))),
        h('div', { class: 'fact' }, h('small', null, 'วันที่รับ'), h('b', null, PICKUP.days + ' ', h('span', { class: 'nb' }, PICKUP.date))),
        h('div', { class: 'fact' }, h('small', null, 'จุดรับ'), h('b', null, PICKUP.place + ' ', h('span', { class: 'nb' }, PICKUP.room)))),
      s.laterSize ? h('p', { class: 'size-note' }, ic('info'), h('span', null, h('b', null, SIZE_NOTE[0]), ' ', keepTogether(SIZE_NOTE[1](s.laterSize)))) : null,
      h('div', { class: 'scan' },
        h('div', { class: 'bc', html: code128Svg(s.id, 60, `บาร์โค้ดรหัส ${s.id}`) }, h('span', { class: 'bc-id' }, fmtId(s.id))),
        h('p', { class: 'scan-note' },
          h('b', null, 'ให้สตาฟสแกนตอนรับเสื้อ'), h('span', { class: 'dot' }, ' · '),
          h('span', null, 'เพิ่มความสว่างจอก่อนสแกน'),
          h('span', { class: 'when' }, `ตรวจสอบเมื่อ ${thaiDateTime(s.checkedAt)}`)))),
    h('span', { class: 'perf' }))

  const panel = h('div', { class: 'panel wash', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tk-title' },
    h('span', { class: 'handle' }),
    h('div', { class: 'panel-top' },
      h('div', { style: 'flex:1' },
        h('h2', { id: 'tk-title' }, 'บัตรรับเสื้อ'),
        h('p', { class: 'sub' }, 'ตอนรับเสื้อ เปิดบัตรนี้ให้สตาฟสแกนบาร์โค้ด หรือยื่นบัตรนักศึกษาก็ได้')),
      closeBtn()),
    ticket,
    h('div', { class: 'actions ticket-actions' }, save, done))
  openOverlay(panel, { focus: done })
  celebrate(current.backdrop)
}

// confetti falls behind the ticket, never over the barcode
function celebrate(backdrop) {
  if (typeof confetti !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const canvas = h('canvas', { class: 'confetti', 'aria-hidden': 'true' })
  backdrop.prepend(canvas)
  const fire = confetti.create(canvas, { resize: true, disableForReducedMotion: true })
  const colors = [...JAZZ, '#ffffff', '#ffd36b']
  fire({ particleCount: 70, angle: 60, spread: 70, origin: { x: 0, y: 0.6 }, colors })
  fire({ particleCount: 70, angle: 120, spread: 70, origin: { x: 1, y: 0.6 }, colors })
  setTimeout(() => fire({ particleCount: 50, spread: 110, startVelocity: 32, origin: { x: 0.5, y: 0.2 }, colors }), 220)
}

/* ---------- "บันทึกรูป": draw the ticket on a canvas and share or download it ---------- */
const loadImage = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src })

// wrap Thai text by words (Intl.Segmenter), falling back to characters
function wrap(ctx, text, width) {
  const words = t => typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(t)].map(x => x.segment)
    : [...t]
  const parts = text.split(new RegExp(`(${KEEP.join('|')})`)).filter(Boolean).flatMap(p => (KEEP.includes(p) ? [p] : words(p)))
  const lines = []
  let line = ''
  for (const p of parts) {
    if (ctx.measureText(line + p).width <= width || !line) line += p
    else { lines.push(line.trimEnd()); line = p.trimStart() }
  }
  if (line) lines.push(line)
  return lines
}

function roundRect(ctx, x, y, w, h, r) {
  const [tl, tr, br, bl] = Array.isArray(r) ? r : [r, r, r, r]
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.arcTo(x + w, y, x + w, y + h, tr)
  ctx.arcTo(x + w, y + h, x, y + h, br)
  ctx.arcTo(x, y + h, x, y, bl)
  ctx.arcTo(x, y, x + w, y, tl)
  ctx.closePath()
}

async function drawTicket(s) {
  await Promise.all([
    document.fonts.load('600 72px Kanit', s.size + 'ไซส์'),
    document.fonts.load('600 22px Kanit', s.name || 'ก'),
    document.fonts.load('600 14px "IBM Plex Sans Thai"', OK_TEXT + s.faculty + s.branch + SIZE_NOTE[0]),
    document.fonts.load('400 13px "IBM Plex Sans Thai"', SIZE_NOTE[1](s.laterSize || 'XL')),
    document.fonts.load('400 12px "IBM Plex Sans Thai"', 'วันที่รับจุดรับ'),
    document.fonts.load('500 15px "IBM Plex Mono"', '0123456789'),
  ]).catch(() => {})
  const [shirt, logo] = await Promise.all([loadImage('assets/shirt-69.webp'), loadImage('assets/so-logo.webp')])

  const W = 390, X = 20, TW = 350, SH = 124, PAD = 16, IW = TW - PAD * 2, S = 3
  const measure = document.createElement('canvas').getContext('2d')
  const font = (w, px, fam) => `${w} ${px}px ${fam}`
  const BODY = '"IBM Plex Sans Thai", sans-serif', HEAD = 'Kanit, "IBM Plex Sans Thai", sans-serif', MONO = '"IBM Plex Mono", monospace'
  measure.font = font(600, 22, HEAD)
  const nameLines = wrap(measure, s.name || '—', IW)
  measure.font = font(600, 14, BODY)
  const facLines = wrap(measure, s.branch ? `${s.faculty} · ${s.branch}` : s.faculty, IW - 24)
  const halfW = (IW - 8) / 2
  const dateLines = [PICKUP.days, PICKUP.date] // same break as the page
  const placeLines = [PICKUP.place, PICKUP.room]
  const twoH = 8 + 17 + Math.max(dateLines.length, placeLines.length) * 20 + 8
  const facH = 8 + 17 + facLines.length * 20 + 8
  measure.font = font(400, 13, BODY)
  const noteLines = s.laterSize ? wrap(measure, SIZE_NOTE[1](s.laterSize), IW - 24) : []
  const noteH = noteLines.length ? 8 + 20 + noteLines.length * 19 + 8 + 10 : 0
  const bodyH = 18 + 32 + 10 + nameLines.length * 29 + 10 + facH + 10 + twoH + 10 + noteH + 104 + 10 + 18 + 16
  const H = 56 + SH + bodyH + 46

  const c = document.createElement('canvas')
  c.width = W * S; c.height = H * S
  const ctx = c.getContext('2d')
  ctx.scale(S, S)
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#f4f1ee'; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#141414'; ctx.font = font(600, 18, HEAD); ctx.fillText('บัตรรับเสื้อเฟรชชี่ 2569', X, 20)

  // stub
  const Y = 56
  ctx.save()
  roundRect(ctx, X, Y, TW, SH, [20, 20, 0, 0]); ctx.clip()
  ctx.fillStyle = JAZZ[0]; ctx.fillRect(X, Y, TW, SH)
  JAZZ.forEach((col, i) => {
    const R = 240 - i * 48
    if (R <= 0) return
    ctx.beginPath()
    ring(X + TW * 0.85, Y + SH + 40, R, i, 0.92).forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
    ctx.closePath(); ctx.fillStyle = col; ctx.fill()
  })
  const shH = 132, shW = shH * shirt.naturalWidth / shirt.naturalHeight
  ctx.drawImage(shirt, X + TW - 20 - shW, Y + 16, shW, shH)
  ctx.fillStyle = '#fff'; ctx.font = font(500, 14, BODY); ctx.fillText('ไซส์เสื้อ', X + 20, Y + 16)
  ctx.font = font(600, 72, HEAD); ctx.fillText(s.size || '—', X + 18, Y + 40)
  ctx.restore()

  // body
  let y = Y + SH
  roundRect(ctx, X, y, TW, bodyH, [0, 0, 20, 20]); ctx.fillStyle = '#fff'; ctx.fill()
  ctx.fillStyle = '#f4f1ee'
  for (const nx of [X, X + TW]) { ctx.beginPath(); ctx.arc(nx, y, 14, 0, Math.PI * 2); ctx.fill() }
  ctx.strokeStyle = '#d9d2cd'; ctx.lineWidth = 2; ctx.setLineDash([7, 6])
  ctx.beginPath(); ctx.moveTo(X + 20, y + 1); ctx.lineTo(X + TW - 20, y + 1); ctx.stroke(); ctx.setLineDash([])

  const x0 = X + PAD
  y += 18
  ctx.font = font(600, 14, BODY)
  const chipW = 12 + 16 + 6 + ctx.measureText(OK_TEXT).width + 12
  roundRect(ctx, x0, y, chipW, 32, 16); ctx.fillStyle = '#e3f4ea'; ctx.fill()
  ctx.strokeStyle = '#0f7a43'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(x0 + 13.5, y + 16.5); ctx.lineTo(x0 + 16.5, y + 19.5); ctx.lineTo(x0 + 22.5, y + 12.5); ctx.stroke()
  ctx.fillStyle = '#0f7a43'; ctx.fillText(OK_TEXT, x0 + 34, y + 6)
  ctx.save(); ctx.beginPath(); ctx.arc(X + TW - PAD - 15, y + 16, 15, 0, Math.PI * 2); ctx.clip()
  ctx.drawImage(logo, X + TW - PAD - 30, y + 1, 30, 30); ctx.restore()
  y += 42

  ctx.fillStyle = '#141414'; ctx.font = font(600, 22, HEAD)
  nameLines.forEach((l, i) => ctx.fillText(l, x0, y + i * 29))
  y += nameLines.length * 29 + 10

  const factBox = (fx, fy, fw, fh, label, lines) => {
    roundRect(ctx, fx, fy, fw, fh, 12); ctx.fillStyle = '#f6f6f6'; ctx.fill()
    ctx.fillStyle = '#9a928d'; ctx.font = font(400, 12, BODY); ctx.fillText(label, fx + 12, fy + 8)
    ctx.fillStyle = '#141414'; ctx.font = font(600, 14, BODY)
    lines.forEach((l, i) => ctx.fillText(l, fx + 12, fy + 25 + i * 20))
  }
  factBox(x0, y, IW, facH, 'คณะ · สาขา', facLines); y += facH + 10
  factBox(x0, y, halfW, twoH, 'วันที่รับ', dateLines)
  factBox(x0 + halfW + 8, y, halfW, twoH, 'จุดรับ', placeLines); y += twoH + 10
  if (noteLines.length) {
    roundRect(ctx, x0, y, IW, noteH - 10, 12); ctx.fillStyle = '#fff3e0'; ctx.fill()
    ctx.fillStyle = '#8a4b00'; ctx.font = font(600, 14, BODY); ctx.fillText(SIZE_NOTE[0], x0 + 12, y + 8)
    ctx.font = font(400, 13, BODY); noteLines.forEach((l, i) => ctx.fillText(l, x0 + 12, y + 28 + i * 19))
    y += noteH
  }

  // barcode: whole pixels per module so every bar stays sharp
  roundRect(ctx, x0, y, IW, 104, 12); ctx.fillStyle = '#fff'; ctx.fill()
  ctx.strokeStyle = '#e6e1dd'; ctx.lineWidth = 1; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([])
  const { bars, total } = code128Bars(s.id)
  const m = Math.floor(((IW - 24) * S) / total) / S
  const bx = x0 + (IW - total * m) / 2
  ctx.fillStyle = '#141414'
  bars.forEach(([bxm, n]) => ctx.fillRect(bx + bxm * m, y + 10, n * m, 62))
  ctx.font = font(500, 15, MONO); ctx.textAlign = 'center'
  ctx.fillText(fmtId(s.id).split('').join(String.fromCharCode(8202)), x0 + IW / 2, y + 79)
  y += 114
  ctx.fillStyle = '#6b6460'; ctx.font = font(400, 12, BODY)
  ctx.fillText('ให้สตาฟสแกนตอนรับเสื้อ · เพิ่มความสว่างจอก่อนสแกน', x0 + IW / 2, y)
  ctx.fillStyle = '#9a928d'
  ctx.fillText(`ตรวจสอบเมื่อ ${thaiDateTime(s.checkedAt)} · องค์การนักศึกษา มจพ. ปราจีนบุรี`, W / 2, Y + SH + bodyH + 16)
  ctx.textAlign = 'left'
  return c
}

async function saveTicket(s, btn) {
  if (btn.disabled) return
  const label = btn.querySelector('span:last-child')
  btn.disabled = true
  label.textContent = 'กำลังสร้างรูป…'
  try {
    const canvas = await drawTicket(s)
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'))
    const file = new File([blob], `บัตรรับเสื้อ-${s.id}.png`, { type: 'image/png' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'บัตรรับเสื้อเฟรชชี่ 2569' }) } catch (e) { if (e.name !== 'AbortError') throw e }
    } else {
      const url = URL.createObjectURL(blob)
      const a = h('a', { href: url, download: file.name })
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    }
    label.textContent = 'บันทึกแล้ว'
  } catch (err) {
    console.error(err)
    label.textContent = 'บันทึกไม่ได้ แคปหน้าจอแทน'
  } finally {
    setTimeout(() => { btn.disabled = false; label.textContent = 'บันทึกรูป' }, 2500)
  }
}

/* ---------- start ---------- */
clearOldCache()
fillIcons()
drawHero()
initFaculties()
clearErrors()

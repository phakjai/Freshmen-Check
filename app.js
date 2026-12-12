// Apps Script (apps-script/Code.gs): ค้นทีละคน ส่งกลับแค่แถวของคนนั้น
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwGXqRZyvBgP-XqvZR3Seh24-6qUtvsHnT9Ed5xbcraywmTXy6JDm_0ggorAzYkQgeo/exec'
const REQUEST_TIMEOUT = 10000
const RETRY_DELAYS = [600, 1500] // เน็ตหลุดหรือ server ไม่ว่าง: ลองใหม่อัตโนมัติ 2 ครั้ง

const PICKUP_DATE = 'อังคาร–พุธ 22–23 ธันวาคม 2569'

// TODO: ใส่ชื่อคณะที่ต้องการ
const FACULTIES = [
  { value: 'เทคโน',   label: 'คณะเทคโนโลยีและการจัดการอุตสาหกรรม',  formUrl: 'https://forms.gle/cZ2PPbQxmLKEW2yK9' },
  { value: 'วิศวะ',   label: 'คณะวิศวกรรมศาสตร์',                    formUrl: 'https://forms.gle/aRB1ubfdzwAnya8h8' },
  { value: 'อก.',     label: 'คณะอุตสาหกรรมเกษตรดิจิทัล',            formUrl: 'https://forms.gle/PMT9Xwn6psKjrsHw9' },
  { value: 'บริหาร',  label: 'คณะบริหารธุรกิจและอุตสาหกรรมบริการ',   formUrl: 'https://forms.gle/k6gcqZY5pbbVYgeA8' },
  { value: 'วิทยาศาสตร์ประยุกต์',  label: 'คณะวิทยาศาสตร์ประยุกต์',   formUrl: 'https://forms.gle/G2nuCRDZGBGbMGAn6' },
]

let checking = false

// --- Dropdown ---

function initFaculties() {
  const menu = document.getElementById('dropdown-menu')
  FACULTIES.forEach(f => {
    const item = document.createElement('button')
    item.type = 'button'
    item.textContent = f.label
    item.className = 'w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-primary-50 hover:text-primary-700 transition-colors truncate'
    item.onclick = () => selectFaculty(f.value, f.label)
    menu.appendChild(item)
  })
}

function toggleDropdown() {
  const menu = document.getElementById('dropdown-menu')
  const arrow = document.getElementById('dropdown-arrow')
  const isOpen = !menu.classList.contains('hidden')
  if (isOpen) {
    menu.classList.add('hidden')
    arrow.style.transform = ''
  } else {
    menu.classList.remove('hidden')
    arrow.style.transform = 'rotate(180deg)'
  }
}

function selectFaculty(value, label) {
  document.getElementById('faculty').value = value
  const el = document.getElementById('dropdown-label')
  el.textContent = label
  el.classList.remove('text-gray-400')
  el.classList.add('text-gray-700')
  document.getElementById('dropdown-menu').classList.add('hidden')
  document.getElementById('dropdown-arrow').style.transform = ''
}

document.addEventListener('click', (e) => {
  if (!document.getElementById('dropdown-wrap').contains(e.target)) {
    document.getElementById('dropdown-menu').classList.add('hidden')
    document.getElementById('dropdown-arrow').style.transform = ''
  }
})

// --- Data ---

// เว็บเวอร์ชันก่อนเก็บรายชื่อทั้งคณะไว้ในเครื่อง ล้างทิ้ง
function clearOldCache() {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('shirt_data'))
      .forEach(k => localStorage.removeItem(k))
  } catch (_) {}
}

// เหลือแต่ตัวเลข และแปลงเลขไทยเป็นเลขอารบิก
function normalizeId(v) {
  return String(v || '')
    .replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\D/g, '')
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

// --- Check ---

async function checkEligibility() {
  const faculty = document.getElementById('faculty').value.trim()
  const studentId = normalizeId(document.getElementById('student-id').value)

  if (!faculty || !studentId) {
    showError('กรุณากรอกข้อมูลให้ครบทุกช่อง')
    return
  }
  if (!/^\d{13}$/.test(studentId)) {
    showError('รหัสนักศึกษาต้องเป็นตัวเลข 13 หลัก')
    return
  }
  if (checking) return
  checking = true

  const loading = document.getElementById('loading')
  loading.classList.remove('hidden')
  document.getElementById('result').classList.add('hidden')

  try {
    const data = await lookupStudent(faculty, studentId)
    loading.classList.add('hidden')
    if (data.found) showSuccess(data.student)
    else showNotFound()
  } catch (err) {
    console.error(err)
    loading.classList.add('hidden')
    showError('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
  } finally {
    checking = false
  }
}

// --- Result UI ---

function openModal() {
  const backdrop = document.getElementById('modal-backdrop')
  const modal = document.getElementById('modal')
  backdrop.classList.remove('hidden')
  setTimeout(() => modal.classList.remove('hidden'), 10)
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modal-backdrop')) return
  const backdrop = document.getElementById('modal-backdrop')
  const modal = document.getElementById('modal')
  modal.classList.add('hidden')
  backdrop.classList.add('hidden')
}

// ข้อมูลมาจากคำตอบฟอร์มที่ใครพิมพ์อะไรก็ได้ ต้อง escape ก่อนใส่ innerHTML
function escapeHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

function showSuccess(student) {
  const name = escapeHtml(student.firstName)
  const surname = escapeHtml(student.lastName)
  const studentId = escapeHtml(student.id)
  const size = escapeHtml(student.size)
  const branch = escapeHtml(student.branch)

  const el = document.getElementById('result')
  el.className = 'result-card'
  el.innerHTML = `
    <div class="bg-white overflow-hidden">
      <div class="px-5 pt-6 pb-5 text-center relative overflow-hidden" style="background: url('shirt.svg') center/cover no-repeat; background-color: #9B1C1C;">
        <div class="absolute inset-0 bg-primary-600/75"></div>
        <div class="relative z-10">
        <div class="w-16 h-16 rounded-full mx-auto mb-3 overflow-hidden">
          <img src="logo.svg" class="w-full h-full object-cover" />
        </div>
        <p class="text-white font-semibold text-xl leading-snug">${name} ${surname}</p>
        <p class="text-white/60 text-sm mt-1">${studentId}</p>
        <div class="mt-3 inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1">
          <svg class="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg>
          <p class="text-white text-xs font-medium">มีสิทธิ์รับเสื้อ</p>
        </div>
        </div>
      </div>
      <div class="bg-white px-5 py-4 flex flex-col gap-3">
        ${size ? `
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center">
              <svg class="w-4 h-4 text-primary-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.57a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.57a2 2 0 0 0-1.34-2.23z"/></svg>
            </div>
            <span class="text-sm text-gray-500">ไซส์เสื้อ</span>
          </div>
          <span class="text-sm font-semibold text-gray-800 bg-gray-100 px-3 py-1 rounded-lg">${size}</span>
        </div>` : ''}
        ${branch ? `
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center">
              <svg class="w-4 h-4 text-primary-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            </div>
            <span class="text-sm text-gray-500">สาขา</span>
          </div>
          <span class="text-sm font-semibold text-gray-800">${branch}</span>
        </div>` : ''}
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center">
              <svg class="w-4 h-4 text-primary-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            </div>
            <span class="text-sm text-gray-500">จุดรับเสื้อ</span>
          </div>
          <span class="text-sm font-semibold text-gray-800">อาคารบริหารเก่า (ตึกกองงาน)</span>
        </div>
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center">
              <svg class="w-4 h-4 text-primary-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </div>
            <span class="text-sm text-gray-500">วันที่รับเสื้อ</span>
          </div>
          <span class="text-sm font-semibold text-gray-800">${PICKUP_DATE}</span>
        </div>
      </div>
    </div>
  `
  openModal()
  fireConfetti()
}

function fireConfetti() {
  const colors = ['#9B1C1C', '#D94F4F', '#F4BABA', '#ffffff', '#FAE0E0']
  confetti({ particleCount: 60, angle: 120, spread: 70, origin: { x: 0, y: 0.85 }, colors })
  confetti({ particleCount: 60, angle: 60,  spread: 70, origin: { x: 1, y: 0.85 }, colors })
  setTimeout(() => {
    confetti({ particleCount: 40, angle: 90, spread: 60, origin: { x: 0.5, y: 1 }, colors })
  }, 200)
}

function showNotFound() {
  const el = document.getElementById('result')
  el.className = ''
  el.innerHTML = `
    <div class="bg-white px-5 pt-6 pb-4 text-center">
      <div class="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
        <svg class="w-6 h-6 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
      </div>
      <p class="text-base font-semibold text-gray-700">ไม่พบข้อมูลในระบบ</p>
      <p class="text-xs text-gray-400 mt-1">กรุณาตรวจสอบคณะและรหัสที่กรอก<br/>ถ้าเพิ่งส่งแบบฟอร์ม รอประมาณ 5 นาทีแล้วลองใหม่</p>
    </div>
  `
  openModal()
}

function showError(msg) {
  const el = document.getElementById('inline-error')
  if (!el) return
  el.textContent = msg
  el.classList.remove('hidden')
  setTimeout(() => el.classList.add('hidden'), 3000)
}

// --- Tabs ---

function switchTab(tab) {
  const isCheck = tab === 'check'
  document.getElementById('panel-check').classList.toggle('hidden', !isCheck)
  document.getElementById('panel-form').classList.toggle('hidden', isCheck)
  document.getElementById('tab-check').className = `flex-1 py-3.5 text-sm font-medium transition-colors border-b-2 ${isCheck ? 'text-primary-600 border-primary-600' : 'text-gray-400 border-transparent hover:text-gray-600'}`
  document.getElementById('tab-form').className = `flex-1 py-3.5 text-sm font-medium transition-colors border-b-2 ${!isCheck ? 'text-primary-600 border-primary-600' : 'text-gray-400 border-transparent hover:text-gray-600'}`
}

function initFormLinks() {
  const container = document.getElementById('form-links')
  FACULTIES.forEach(f => {
    const btn = document.createElement('a')
    btn.href = f.formUrl || '#'
    btn.target = '_blank'
    btn.rel = 'noopener noreferrer'
    btn.className = `flex items-center justify-between px-4 py-3 rounded-xl border text-sm transition-all ${f.formUrl ? 'border-gray-200 text-gray-700 hover:border-primary-400 hover:text-primary-600' : 'border-gray-100 text-gray-300 cursor-not-allowed'}`
    btn.innerHTML = `<span>${f.label}</span><svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`
    if (!f.formUrl) btn.onclick = e => e.preventDefault()
    container.appendChild(btn)
  })
}

// --- Init ---

clearOldCache()
initFaculties()
initFormLinks()


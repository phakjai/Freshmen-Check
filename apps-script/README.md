# Apps Script: เช็คสิทธิ์รับเสื้อ

ค้นทีละคน แล้วส่งกลับแค่ชื่อ นามสกุล รหัส ไซส์ และสาขาของคนนั้น
แคชไว้ฝั่ง server (`CacheService`) และอ่านชีตใหม่ทุก 5 นาที

- `Code.gs`: โค้ดหลัก
- `Config.example.gs`: แม่แบบ ID ชีตของแต่ละคณะ (`Config.gs` ตัวจริงไม่เก็บใน git)

## อัปเดตโดยใช้ URL เดิม

1. เปิดโปรเจกต์ Apps Script ตัวเดิม
2. กด **+** แล้วเลือก **Script** ตั้งชื่อ `Config` แล้ววางก้อน `SPREADSHEETS` ลงไป (ย้ายมาจาก Code.gs เดิม)
3. แทนที่เนื้อหา `Code.gs` ทั้งไฟล์ด้วย `apps-script/Code.gs`
4. เลือกฟังก์ชัน `checkSetup` แล้วกด **Run** จากนั้นดู Execution log
   - ทุกคณะต้องไม่มีข้อความ "ไม่พบคอลัมน์"
   - "ก้อนใหญ่สุด" ต้องต่ำกว่า 100 KB
   - log นี้พิมพ์แค่ตัวเลข ไม่พิมพ์ข้อมูลส่วนตัว
5. ไปที่ **Deploy → Manage deployments** กด ✏️ (Edit) ตั้ง **Version: New version** แล้วกด **Deploy**
   - ห้ามกด New deployment เพราะ URL จะเปลี่ยน และ URL เดิมจะยังส่งรายชื่อทั้งคณะอยู่
   - ถ้ามี deployment อื่นที่ยังใช้โค้ดเก่า ให้กด Archive
6. เปิด `<URL>?faculty=เทคโน` ในเบราว์เซอร์ ต้องได้ `{"ok":false,"error":"invalid_id"}` ไม่ใช่รายชื่อ
7. push `app.js` และ `index.html` ขึ้น GitHub Pages ทันที
   - ช่วงที่ทั้งสองฝั่งยังไม่ตรงกัน (ราว 1–2 นาที) หน้าเว็บจะขึ้นว่า "เชื่อมต่อไม่สำเร็จ"

## API

`GET ?faculty=<คีย์คณะ>&id=<รหัส 13 หลัก>`

| ผล | ตอบกลับ |
|---|---|
| เจอ | `{ ok: true, found: true, student: { id, firstName, lastName, size, branch } }` |
| ไม่เจอ | `{ ok: true, found: false }` |
| ข้อมูลที่ส่งมาผิด | `{ ok: false, error: 'invalid_faculty' \| 'invalid_id' }` |
| ชีตพังหรือ server มีปัญหา | `{ ok: false, error: 'server' }` (หน้าเว็บจะลองใหม่อัตโนมัติ 2 ครั้ง) |

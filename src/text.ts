import { lang } from './shared/i18n';

const en = {
  title: 'Facility', dashboard: 'Dashboard', work: 'My work', sites: 'Sites', equipment: 'Equipment', plans: 'Maintenance plans', jobs: 'Jobs',
  kpiOverdue: 'Jobs past due', kpiCheck: 'Jobs to check', kpiOpen: 'Open jobs', kpiDue7: 'Maintenance due in 7 days', kpiEquip: 'Equipment',
  toCheck: 'Finished, waiting for your check', overdueJobs: 'Past due', unassignedJobs: 'Not assigned yet', allClear: 'Nothing is waiting for you.',
  noEquip: 'No equipment yet. Add it in the Assets platform under "Building and facility assets", with its site.', openAssets: 'Open Assets',
  site: 'Site', allSites: 'All sites', type: 'Type', status: 'Status', nextDue: 'Next maintenance', lastDone: 'Last maintenance', never: 'Not yet',
  equipCount: 'equipment', openJobs: 'open jobs', overdue: 'past due', plansN: 'plans', search: 'Search', noSite: 'No site',
  jobFor: 'Job for this equipment', planFor: 'Maintenance plan for this', results: 'Checklist results', notDone: 'Not answered',
  verifyOk: 'Close the job', verifyBack: 'Send back', verifyNote: 'What needs redoing?', verified: 'Job closed.', sentBack: 'Sent back to the technician.',
  assignTo: 'Assign to', saved: 'Saved', mfa: 'Closing, assigning and changing plans need two-step sign-in.',
  doneBy: 'Done by', checkedBy: 'Checked by', created: 'Created', back: 'Back', photosN: 'photos', loading: 'Loading…',
  movedHelp: 'Maintenance plans, checklists and jobs are managed here now. The field app still does the jobs, and eGRC still gets each site\'s last maintenance date.',
  noPeople: 'Nobody has the field app yet. Give people field access in Admin.', equipAt: 'Equipment at this site', plansAt: 'Plans at this site',
  jobsAt: 'Jobs at this site', recentAt: 'Closed recently', inUse: 'In use', outOfService: 'Out of service', criticality: 'Criticality',
  everyN: 'every', planCode: 'Plan code', planName: 'Plan name',
};
type Dict = typeof en;
const th: Dict = {
  title: 'อาคารสถานที่', dashboard: 'แดชบอร์ด', work: 'งานของฉัน', sites: 'สถานที่', equipment: 'อุปกรณ์', plans: 'แผนบำรุงรักษา', jobs: 'งาน',
  kpiOverdue: 'งานที่เลยกำหนด', kpiCheck: 'งานที่รอตรวจรับ', kpiOpen: 'งานที่เปิดอยู่', kpiDue7: 'บำรุงรักษาที่ถึงกำหนดใน 7 วัน', kpiEquip: 'อุปกรณ์',
  toCheck: 'เสร็จแล้ว รอคุณตรวจรับ', overdueJobs: 'เลยกำหนด', unassignedJobs: 'ยังไม่ได้มอบหมาย', allClear: 'ไม่มีงานรอคุณ',
  noEquip: 'ยังไม่มีอุปกรณ์ เพิ่มได้ในระบบทรัพย์สิน กลุ่ม "Building and facility assets" พร้อมระบุสถานที่', openAssets: 'เปิดระบบทรัพย์สิน',
  site: 'สถานที่', allSites: 'ทุกสถานที่', type: 'ประเภท', status: 'สถานะ', nextDue: 'บำรุงรักษาครั้งถัดไป', lastDone: 'บำรุงรักษาล่าสุด', never: 'ยังไม่มี',
  equipCount: 'อุปกรณ์', openJobs: 'งานเปิด', overdue: 'เลยกำหนด', plansN: 'แผน', search: 'ค้นหา', noSite: 'ไม่ระบุสถานที่',
  jobFor: 'สร้างงานสำหรับอุปกรณ์นี้', planFor: 'สร้างแผนบำรุงรักษา', results: 'ผลการตรวจ', notDone: 'ยังไม่ได้ตอบ',
  verifyOk: 'ปิดงาน', verifyBack: 'ส่งกลับแก้ไข', verifyNote: 'ต้องแก้ไขอะไร', verified: 'ปิดงานแล้ว', sentBack: 'ส่งกลับให้ช่างแล้ว',
  assignTo: 'มอบหมายให้', saved: 'บันทึกแล้ว', mfa: 'การปิดงาน มอบหมายงาน และแก้ไขแผนต้องยืนยันตัวตนสองขั้นตอน',
  doneBy: 'ทำโดย', checkedBy: 'ตรวจรับโดย', created: 'สร้างเมื่อ', back: 'กลับ', photosN: 'รูป', loading: 'กำลังโหลด…',
  movedHelp: 'แผนบำรุงรักษา รายการตรวจ และงาน จัดการที่นี่แล้ว แอปภาคสนามยังใช้ทำงานเหมือนเดิม และ eGRC ยังได้รับวันบำรุงรักษาล่าสุดของแต่ละสถานที่',
  noPeople: 'ยังไม่มีใครใช้แอปภาคสนาม ให้สิทธิ์ภาคสนามได้ในหน้าผู้ดูแลระบบ', equipAt: 'อุปกรณ์ที่สถานที่นี้', plansAt: 'แผนที่สถานที่นี้',
  jobsAt: 'งานที่สถานที่นี้', recentAt: 'ปิดล่าสุด', inUse: 'ใช้งาน', outOfService: 'ใช้งานไม่ได้', criticality: 'ความสำคัญ',
  everyN: 'ทุก', planCode: 'รหัสแผน', planName: 'ชื่อแผน',
};
export type TKey = keyof Dict;
export const tx = (k: TKey) => (lang === 'th' ? th : en)[k];

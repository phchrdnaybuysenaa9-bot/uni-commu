export const reportReasons = [
  { value: 'spam', label: 'สแปมหรือโฆษณารบกวน' },
  { value: 'harassment', label: 'การคุกคามหรือกลั่นแกล้ง' },
  { value: 'adult_content', label: 'เนื้อหา 18+' },
  { value: 'personal_information', label: 'เปิดเผยข้อมูลส่วนตัว' },
  { value: 'other', label: 'อื่น ๆ' },
] as const;

export type ReportReason = typeof reportReasons[number]['value'];

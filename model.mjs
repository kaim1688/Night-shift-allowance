export const NIGHT_AMOUNT = 400;
export const NIGHT_START = '18:50';
export const NIGHT_END = '06:50';
export const FORM_WORK_TYPES = ['三班制（2輪1例隔週休班制）','夜班制','電務輪勤制','工務夜間現場實際工作','乘務隨車制','車勤服務制'];
export const FORM_NOTES = [
  '依排定班表，於 22:00～06:00 間實際執行工作者，每次發給 250 元；如於 00:00～04:00 有實際工作事實者，再加發 150 元。每人每晚最高發給 400 元。',
  '於 22:00～06:00 間有請假情形者，不予發給。',
  '依其他規定支領與夜點費同性質給與者，僅得擇一支領（同時段只能擇一領取）。',
  '各單位對所屬夜間工作，應確實督導考核。如有審核不實或虛報情事，除追繳已領之夜點費，失職人員視情節輕重依章議處。',
];
export const NIGHT_TIMES = {
  regular: {start: NIGHT_START, end: NIGHT_END},
  ticket: {start: '18:40', end: '06:40'},
  deputy: {start: '18:56', end: '06:56'},
};
export const NIGHT_LABELS = {regular:'一般夜班', ticket:'售票領班夜班', deputy:'副站長夜班'};

export function classifyShift(raw) {
  const shift = String(raw).replace(/\s/g, '').replace(/^[*$＄＊]+/, '');
  if (shift === '夜' || shift === '夜大') return 'night';
  if (shift.includes('夜') || shift.includes('公式無有效結果')) return 'review';
  return 'other';
}

// Match the roster identity locally without publishing a name or employee number.
// This is a comparison value, not a secret. Keep the input roster unchanged.
const outsideStation='a7846b9126a615950a74c51df8baa3761b0e69e1c3fea600e614a62f675833b5';
export async function applyStationRules(roster) {
  const encoder=new TextEncoder();
  return Promise.all(roster.map(async employee=>{
    const name=employee.name.normalize('NFKC').replace(/\s/g,'');
    const data=encoder.encode(`night-allowance/station/v1/${employee.code}/${name}`);
    const digest=await crypto.subtle.digest('SHA-256',data);
    const key=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    return {...employee,outsideStation:key===outsideStation};
  }));
}

// Only rows matched to a roster deputy can be added. Keep source shifts intact.
export function prepareDeputies(base, sheets, employees) {
  const matches=sheets.filter(s=>s.year===base.year && s.month===base.month);
  if (!matches.length) throw new Error(`找不到 ${base.year-1911} 年 ${base.month} 月的副站長班表。`);
  if (matches.length!==1) throw new Error('同月有多張工作表，請只保留要合併的那一張再匯入。');
  const extra=matches[0];
  const existing=new Set(buildReports(base,employees).filter(p=>p.present).map(p=>p.name));
  const deputies=buildReports(extra,employees).filter(p=>p.present && p.status!=='outside' && p.title==='副站長');
  if (!deputies.length) throw new Error('這份班表沒有符合本站編制的副站長，請核對姓名及職稱。');
  const conflict=deputies.find(p=>p.nameConflict);
  if (conflict) throw new Error(conflict.nameConflict);
  const skipped=deputies.filter(p=>existing.has(p.name)).map(p=>p.name);
  const people=deputies.filter(p=>!existing.has(p.name)).map(p=>{
    const source=extra.people.find(row=>row.name===(p.sourceName??p.name));
    return {...source,rosterName:p.name,days:source.days.map(d=>({...d}))};
  });
  if (!people.length) throw new Error('副站長都已在原班表中，沒有重複加入。');
  return {people,skipped,ignored:extra.people.length-deputies.length,sheet:extra.sheet};
}

export function withDeputies(base, extra) {
  if (!extra) return base;
  const warnings=[...base.warnings];
  if (extra.skipped.length) warnings.push(`兩表重複，沿用原班表：${extra.skipped.join('、')}。`);
  for (const p of extra.people) {
    const omitted=p.days.filter(d=>d.claim===false).map(d=>d.day);
    if (omitted.length) warnings.push(`${p.rosterName} 不申領：${omitted.join('、')} 日。`);
  }
  return {...base,people:[...base.people,...extra.people],warnings};
}

function dayStatus(item) {
  if (item.claim===false) return 'other';

  return classifyShift(item.shift);
}

export function buildReports(schedule, employees) {
  const source = new Map(schedule.people.map(person => [person.name, person]));
  const known = new Set(employees.map(person => person.name));
  const matchedAliases = new Set();
  const reports = employees.map(employee => {
    const exact = source.get(employee.name);
    const aliasName = employee.scheduleAlias;
    const alias = aliasName && !known.has(aliasName) ? source.get(aliasName) : undefined;
    if (alias) matchedAliases.add(aliasName);
    if (employee.outsideStation) return {...employee,nights:[],issues:[],present:!!(exact||alias),total:0,status:'outside'};
    if (exact && alias) return {...employee, nights:[], issues:[], present:true, total:0, status:'review',
      nameConflict: `班表同時列出「${employee.name}」與「${aliasName}」，請核對後保留一列再匯入。`};
    const person = exact ?? alias;
    const role = employee.title === '副站長' ? 'deputy' : Object.hasOwn(NIGHT_TIMES, employee.nightRole) ? employee.nightRole : 'regular';
    const nights = person?.days.filter(item => dayStatus(item) === 'night')
      .map(item => ({...item, role})) ?? [];
    const issues = person?.days.filter(item => dayStatus(item) === 'review') ?? [];
    return {...employee, ...(alias ? {sourceName:aliasName} : {}), nights, issues, present: !!person, total: nights.length * NIGHT_AMOUNT,
      status: !person ? 'missing' : issues.length ? 'review' : nights.length ? 'ready' : 'none'};
  });
  for (const person of schedule.people) {
    if (!known.has(person.name) && !matchedAliases.has(person.name)) {
      reports.push({name: person.name, title: '', code: '', nights: person.days.filter(item => classifyShift(item.shift) === 'night'),
        issues: [], present: true, total: 0, status: 'unknown'});
    }
  }
  return reports;
}

export function pageChunks(nights) {
  const pages = [];
  for (let i = 0; i < nights.length; i += 19) pages.push(nights.slice(i, i + 19));
  return pages;
}


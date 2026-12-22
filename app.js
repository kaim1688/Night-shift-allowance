import {station, greet} from './station.js?v=2.0.0-mobile';
import {applyStationRules, buildReports, classifyShift, prepareDeputies, withDeputies, pageChunks, NIGHT_AMOUNT, NIGHT_TIMES, NIGHT_LABELS, FORM_WORK_TYPES, FORM_NOTES} from './model.mjs?v=2.1.1';
import {readSchedules, readEmployees, validateEmployees, createExportWorkbook, serializeExportWorkbook} from './spreadsheet.mjs?v=2.1.1';
import {monthlyRegister, registerWidths, registerWorkbook} from './claim-export.mjs?v=2.1.1';

const $ = id => document.getElementById(id);
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const money = value => value.toLocaleString('zh-TW');
const statusLabel = {ready:'可列印', none:'無夜班', missing:'無班表資料', outside:'非本站編制', review:'待核對', unknown:'未建檔'};
let importedSchedules = [], importedFileName = '';
let baseSchedule=null, deputy=null, deputyVersion=0;
let employees = [], schedule = null, reports = [], selected = new Set(), activeName = '', importVersion = 0;


const pickRoster = () => $('roster-file').click();
const pickSchedule = () => $('schedule-file').click();
for (const id of ['choose-roster','swap-roster','desk-roster']) $(id).addEventListener('click', pickRoster);
for (const id of ['choose-schedule','desk-schedule']) $(id).addEventListener('click', pickSchedule);
$('desk-blank').addEventListener('click', () => $('print-blank').click());
$('resume').addEventListener('click', openDesk);
$('home').addEventListener('click', () => openStation());

function openDesk() {
  $('empty').hidden = true;
  $('desk').hidden = false;
  document.querySelector('.skip-link').hidden = true;
  station(false);
  window.scrollTo(0,0);
  $('desk-title').focus({preventScroll:true});
  if (schedule) sizePreview();
}

function openStation(error = '') {
  const wasWorking = !$('desk').hidden;
  $('desk').hidden = true;
  $('empty').hidden = false;
  document.querySelector('.skip-link').hidden = false;
  const hasRoster = employees.length > 0;
  const resume = importedSchedules.length > 0;
  $('resume').hidden = !resume;
  $('choose-roster').hidden = hasRoster;
  $('choose-roster').disabled = false;
  $('swap-roster').hidden = !hasRoster || resume;
  $('choose-schedule').hidden = !hasRoster || resume;
  $('schedule-file').disabled = $('choose-schedule').disabled = !hasRoster;
  $('format').textContent = resume
    ? (schedule ? `${schedule.year-1911} 年 ${schedule.month} 月 · 已勾選 ${selected.size} 人` : '已讀取班表，請選擇月份')
    : hasRoster ? '可拖放 Excel .xlsx　·　上限 10 MB' : '可拖放 .xlsx 或 .json　·　上限 10 MB';
  $('roster-state').textContent = (hasRoster ? `已載入 ${employees.length} 人名冊　·　` : '') + '資料僅在本機處理';
  $('error').hidden = !error;
  $('error').textContent = error;
  station(true);
  greet(error ? 'confused' : '', error ? '喵，請再確認一下檔案。' : '');
  if (wasWorking) {
    window.scrollTo(0,0);
    document.querySelector('.ticket:not([hidden])').focus({preventScroll:true});
  }
}

function reset() {
  clearDeputies();
  baseSchedule=null;
  $('register-dialog').close();
  importedSchedules = [];
  importedFileName = '';
  $('schedule-month').replaceChildren();
  $('month-list').replaceChildren();
  $('schedule-month-control').hidden = $('months').hidden = true;
  schedule = null; reports = []; selected.clear(); activeName = '';
  $('workspace').hidden = true;
  $('print-area').replaceChildren(); $('preview').replaceChildren();
  $('print-button').disabled = true; $('print-person').disabled = true;
  $('export-button').disabled = true; $('export-status').textContent = '';
}

function formHtml(report, days, page, pageCount) {
  const blank = report === null;
  const {year, month} = schedule ?? {};
  report ??= {title: '', code: ''};
  const rows = Array.from({length:19}, (_, index) => {
    const night = days[index];
    return `<tr>${index === 0 ? `<td class="work-type" rowspan="19">${FORM_WORK_TYPES.map((label,i) => `<span class="work-option">${!blank && i === 0 ? '■' : '□'} ${label}</span>`).join('')}</td>` : ''}<td>${night ? `${month}月${night.day}日` : '月　日'}</td><td class="time">${night ? NIGHT_TIMES[night.role].start : ''}</td><td class="time end-time">次日<span class="end-clock">${night ? NIGHT_TIMES[night.role].end : ''}</span></td><td>${night ? '1' : ''}</td><td>${night ? '1' : ''}</td><td>${night ? '400' : ''}</td><td></td></tr>`;
  }).join('');
  return `<article class="sheet" aria-label="個人夜點費請領表"><h2 class="form-title">${blank ? '____' : year-1911} 年 ${blank ? '____' : month} 月個人夜點費請領表</h2><div class="form-unit">單位：<span class="unit-value">竹南站</span></div><div class="form-identity"><span>姓名：<span class="signature"></span></span><span>（請簽名及蓋章）</span><span>職稱：<span class="title-value">${escape(report.title)}</span></span><span>員工代號：<span class="form-code">${escape(report.code)}</span></span></div><table class="claim-table"><colgroup><col style="width:30mm"><col style="width:22mm"><col style="width:16mm"><col style="width:22mm"><col style="width:23mm"><col style="width:25mm"><col style="width:18mm"><col style="width:34mm"></colgroup><thead><tr><th scope="col">夜間工作別</th><th scope="col">日期</th><th scope="col">開始<br>時間</th><th scope="col">結束<br>時間</th><th scope="col">基本時段<br>250 元<small>（22時至次日6時）</small></th><th scope="col">加發時段<br>加發150元<small>（24時至次日4時）</small></th><th scope="col">每晚<br>金額</th><th scope="col">直接主管<br>審核簽章</th></tr></thead><tbody>${rows}<tr class="total-row"><td></td><td class="total-label" colspan="3">${pageCount > 1 ? '本頁合計' : '合計'}</td><td>${blank ? '' : days.length + ' 次'}</td><td>${blank ? '' : days.length + ' 次'}</td><td>${blank ? '' : money(days.length*NIGHT_AMOUNT) + '元'}</td><td></td></tr></tbody></table><div class="form-notes"><p>註：</p><ol>${FORM_NOTES.map(note => `<li>${escape(note)}</li>`).join('')}</ol></div>${pageCount > 1 ? `<div class="continuation">第 ${page+1}／${pageCount} 頁 · 全月 ${report.nights.length} 次，共 ${money(report.total)} 元</div>` : ''}</article>`;
}

function sizePreview() {
  const width = $('paper-viewport').clientWidth - (matchMedia('(max-width:760px)').matches ? 16 : 36);
  const scale = Math.min(1, Math.max(.1, width / (210 * 96 / 25.4)));
  for (const box of $('preview').children) {
    box.style.height = `${297 * 96 / 25.4 * scale}px`;
    const sheet = box.querySelector('.sheet');
    if (sheet) sheet.style.transform = `scale(${scale})`;
  }
}

function showPerson(name) {
  activeName = name;
  const person = reports.find(report => report.name === name);
  if (!person) return;
  $('preview-name').textContent = `${person.name}的請領表`;
  $('preview-note').textContent = person.status === 'ready' ? `${person.nights.length} 次夜班 · ${money(person.total)} 元 · 姓名簽章欄留白` : statusLabel[person.status];
  if (person.sourceName) $('preview-note').textContent += ` · 班表原名：${person.sourceName}`;
  $('print-person').disabled = person.status !== 'ready';
  $('person-message').hidden = person.status === 'ready';
  const messages = {outside:'非本站編制，不列入本站請領。', none:'這位人員在本月班表沒有夜班，不產生請領表。', missing:'本月班表未列出這位人員，無法判斷夜班，不會產生請領表。', unknown:'名冊沒有這位人員的職稱與代號。請更新人員名冊，再重新匯入名冊與班表。', review:'以下內容無法確定實際夜間出勤，請修正來源班表後重新匯入：'};
  $('person-message').innerHTML = escape(person.nameConflict ?? messages[person.status] ?? '') + (person.issues.length ? `<ul class="issue-list">${person.issues.map(item => `<li>${schedule.month}月${item.day}日：${escape(item.shift)}</li>`).join('')}</ul>` : '');
  $('paper-viewport').hidden = person.status !== 'ready';
  $('preview').innerHTML = person.status === 'ready' ? pageChunks(person.nights).map((days,index,array) => `<div class="preview-sheet-box">${formHtml(person,days,index,array.length)}</div>`).join('') : '';
  renderNightEditor(person);
  sizePreview();
  for (const row of document.querySelectorAll('.person-row')) row.classList.toggle('active', row.dataset.name === name);
}

function updateSelection() {
  $('print-button').disabled = !selected.size;
  $('print-button').textContent = `列印已勾選 ${selected.size} 人`;
  $('export-button').disabled = !selected.size;
  $('register-open').disabled = !selected.size;
  $('export-button').textContent = `匯出 Excel（已勾選 ${selected.size} 人）`;
  $('export-status').textContent = '';
  const picked = reports.filter(person => selected.has(person.name) && person.status === 'ready');
  const nights = picked.reduce((sum,person) => sum+person.nights.length,0);
  $('selection-summary').textContent = `已勾選 ${picked.length} 人 · ${nights} 次夜班 · ${money(nights*NIGHT_AMOUNT)} 元`;
}

function renderNightEditor(person) {
  $('night-editor').hidden = person.status !== 'ready';
  $('night-roles').innerHTML = person.status === 'ready' ? person.nights.map(night =>
    `<label>${schedule.month}月${night.day}日<select data-day="${night.day}">${Object.entries(NIGHT_TIMES).map(([role,time]) => `<option value="${role}" ${night.role===role?'selected':''}>${NIGHT_LABELS[role]} ${time.start}～${time.end}</option>`).join('')}</select></label>`).join('') : '';
}
$('night-roles').addEventListener('change', event => {
  const select = event.target;
  if (!select.matches('select') || !Object.hasOwn(NIGHT_TIMES, select.value)) return;
  const person = reports.find(person => person.name === activeName);
  const night = person?.nights.find(night => night.day === Number(select.dataset.day));
  if (!night) return;
  night.role = select.value;
  $('export-status').textContent = '';
  $('preview').innerHTML = pageChunks(person.nights).map((days,index,array) => `<div class="preview-sheet-box">${formHtml(person,days,index,array.length)}</div>`).join('');
  sizePreview();
});

function renderPeople() {
  const query = $('search').value.trim();
  const isExcluded = person => ['none','missing','outside'].includes(person.status);
  const visible = reports.filter(person => !isExcluded(person) && (person.name.includes(query) || person.code.includes(query)));
  const excluded = reports.filter(isExcluded);
  $('excluded-summary').textContent = `未列入請領的人員（${excluded.length} 人）`;
  $('excluded-people').hidden = !excluded.length;
  $('excluded-list').innerHTML = excluded.map(person => `<p>${escape(person.name)}<span>${statusLabel[person.status]}</span></p>`).join('');
  $('people-list').innerHTML = visible.length ? visible.map(person => `<div class="person-row${person.name===activeName?' active':''}" data-name="${escape(person.name)}"><input type="checkbox" aria-label="選取${escape(person.name)}" ${selected.has(person.name)?'checked':''} ${person.status!=='ready'?'disabled':''}><button type="button" class="person-open"><strong>${escape(person.name)}</strong><small>${escape(person.title || '職稱待補')} · ${escape(person.code || '代號待補')}</small></button><span class="person-right">${person.status==='ready'?`<b>${person.nights.length} 次</b>${money(person.total)} 元`:`<span class="${['review','unknown'].includes(person.status)?'pending':''}">${statusLabel[person.status]}</span>`}</span></div>`).join('') : '<p class="no-results">找不到相符的人員。</p>';
  for (const row of $('people-list').querySelectorAll('.person-row')) {
    row.querySelector('input').addEventListener('change', event => {
      event.target.checked ? selected.add(row.dataset.name) : selected.delete(row.dataset.name);
      updateSelection();
    });
    row.querySelector('button').addEventListener('click', () => showPerson(row.dataset.name));
  }
  updateSelection();
}

function printReports(names) {
  if (!schedule) return;
  const printable = reports.filter(person => names.has(person.name) && person.status === 'ready');
  if (!printable.length) return;
  $('print-area').innerHTML = printable.map(person => pageChunks(person.nights).map((days,index,array) => formHtml(person,days,index,array.length)).join('')).join('');
  document.title = `${schedule.year-1911}年${schedule.month}月夜點費請領表`;
  window.print();
}

function clearDeputies() {
  deputyVersion++;
  deputy=null;
  $('deputy-days').replaceChildren();
  $('deputy-check').open=false;
  $('deputy-status').textContent='';
  $('deputy-add').disabled=false;
}

function showSchedule(data) {
  clearDeputies();
  baseSchedule=data;
  $('search').value='';
  refreshReports(false);
  renderDeputies();
}

function refreshReports(preserve=true) {
  $('print-area').replaceChildren();
  const previous=new Map(preserve ? reports.map(p=>[p.name,p]) : []);
  schedule = withDeputies(baseSchedule,deputy);
  reports = buildReports(schedule, employees);
  const next=new Set();
  for (const p of reports) {
    if (p.status!=='ready') continue;
    const old=previous.get(p.name);
    if (old?.status!=='ready' || selected.has(p.name)) next.add(p.name);
    if (old) for (const night of p.nights) {
      const prior=old.nights.find(d=>d.day===night.day);
      if (prior) night.role=prior.role;
    }
  }
  selected=next;
  $('months').hidden = true; $('workspace').hidden = false;
  $('period-title').textContent = `${schedule.year-1911} 年 ${schedule.month} 月夜點費`;
  const ready = reports.filter(person => person.status === 'ready');
  const nights = ready.reduce((sum,person) => sum+person.nights.length,0);
  const incomplete = reports.filter(person => ['review','unknown'].includes(person.status));
  $('summary').textContent = `${schedule.people.length} 人排班 · ${ready.length} 人可列印 · ${nights} 次夜班 · ${money(nights*NIGHT_AMOUNT)} 元${incomplete.length?'（另有待核對資料）':''}`;
  const warnings = [...schedule.warnings];

  if (incomplete.length) warnings.unshift(`待核對／未建檔：${incomplete.map(person => person.name).join('、')}。這些人員尚未納入金額及列印。`);
  $('warnings').hidden = !warnings.length;
  $('warnings').textContent = warnings.join(' ');
  $('file-state').textContent = `${importedFileName} · ${schedule.year-1911}年${schedule.month}月 · 已匯入`;
  $('excluded-people').open = false;
  $('night-editor').open = false;
  renderPeople();
  const current=preserve ? reports.find(p=>p.name===activeName && p.present) : null;
  showPerson((current ?? ready[0] ?? incomplete[0] ?? reports.find(p=>p.status!=='outside') ?? reports[0]).name);
  $('people-list').scrollTop = 0;
  if (!$('empty').hidden) openDesk();
}

function renderDeputies() {
  $('deputy-add').textContent=deputy?'更換副站長班表':'加入副站長班表';
  $('deputy-remove').hidden=$('deputy-check').hidden=!deputy;
  $('deputy-info').textContent=deputy
    ? `${deputy.file}（${deputy.sheet}）· 已合併 ${deputy.people.length} 人，另有 ${deputy.ignored} 列未列入本站副站長名單。`
    : `可加入 ${schedule.year-1911} 年 ${schedule.month} 月的 Excel，只採用本站編制的副站長。切換月份會解除合併。`;
  if (!deputy) return;
  $('deputy-days').innerHTML=deputy.people.map((p,i)=>{
    const dates=p.days.filter(d=>classifyShift(d.shift)==='night');
    return `<fieldset><legend>${escape(p.rosterName)} · <span>${dates.length}</span> 次</legend>${dates.map(d=>
      `<label><input type="checkbox" checked data-row="${i}" data-day="${d.day}">${d.day} 日 ${escape(d.shift)}</label>`).join('') || '沒有可請領的夜班'}</fieldset>`;
  }).join('');
}

$('deputy-days').addEventListener('change',event=>{
  const box=event.target;
  const person=deputy.people[box.dataset.row];
  const item=person.days.find(d=>d.day===Number(box.dataset.day));
  item.claim=box.checked;
  const group=box.closest('fieldset');
  group.querySelector('span').textContent=group.querySelectorAll('input:checked').length;
  refreshReports();
});
$('deputy-add').addEventListener('click',()=>$('deputy-file').click());
$('deputy-remove').addEventListener('click',()=>{
  clearDeputies();
  refreshReports();
  renderDeputies();
});
$('deputy-file').addEventListener('change',async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if (!file || !baseSchedule) return;
  const version=++deputyVersion;
  $('deputy-add').disabled=true;
  $('deputy-status').textContent='正在核對年月與副站長名冊…';
  try {
    if (!/\.xlsx$/i.test(file.name) || file.size>10*1024*1024) throw new Error('請選擇 10 MB 以內的 .xlsx 檔案。');
    const bytes=await file.arrayBuffer();
    if (version!==deputyVersion) return;
    const extra=prepareDeputies(baseSchedule,readSchedules(bytes),employees);
    $('register-dialog').close();
    deputy={...extra,file:file.name};
    $('deputy-status').textContent='';
    $('deputy-check').open=true;
    refreshReports();
    renderDeputies();
  } catch (error) {
    if (version===deputyVersion) $('deputy-status').textContent=error.message+' 原有結算已保留。';
  } finally {
    if (version===deputyVersion) $('deputy-add').disabled=false;
  }
});

$('schedule-month').addEventListener('change', event => {
  const data = importedSchedules[event.target.value];
  if (data) showSchedule(data);
});

function chooseMonth(schedules) {
  const picker = $('schedule-month');
  const prompt = new Option('請選擇要處理的月份', '');
  prompt.disabled = true;
  picker.add(prompt);
  schedules.forEach(({year,month,sheet},index) => {
    const label = `${year-1911} 年 ${month} 月`;
    picker.add(new Option(`${label}（${sheet}）`, String(index)));
    const button = document.createElement('button');
    const detail = document.createElement('small');
    button.textContent = label;
    if (sheet !== month+'月' && sheet !== month+'月份') {
      detail.textContent = sheet;
      button.append(detail);
    }
    button.addEventListener('click', () => {
      picker.value = String(index);
      picker.focus();
      showSchedule(schedules[index]);
    });
    $('month-list').append(button);
  });
  picker.value = '';
  $('schedule-month-control').hidden = $('months').hidden = false;
  $('file-state').textContent = `${importedFileName} · 找到 ${schedules.length} 張班表`;
  openDesk();
}

// Read a replacement first. A bad file must not erase the last usable report.
async function importFile(file, roster) {
  if (!file) return;
  const version = ++importVersion;
  $('print-area').replaceChildren();
  const kind = roster ? '名冊' : '班表';
  const status = $('desk').hidden ? $('format') : $('file-state');
  const previous = status.textContent;
  status.textContent = `正在讀取${kind}…`;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error(`${kind}超過 10 MB，請選擇較小的檔案。`);
    const json = roster && /\.json$/i.test(file.name);
    if (!json && !/\.xlsx$/i.test(file.name)) throw new Error(roster ? '請使用 .json 或 .xlsx 名冊。' : '請使用 .xlsx 班表，舊版 .xls 請先另存新檔。');
    if (!roster && !employees.length) throw new Error('請先載入名冊。');
    const bytes = json ? await file.text() : await file.arrayBuffer();
    if (version !== importVersion) return;
    const data = roster ? await applyStationRules(json ? validateEmployees(JSON.parse(bytes)) : readEmployees(bytes)) : readSchedules(bytes);
    if (version !== importVersion) return;
    reset();
    $('error').hidden = true;
    if (roster) {
      employees = data;
      openStation();
      $('choose-schedule').focus({preventScroll:true});
    } else {
      importedSchedules = data;
      importedFileName = file.name;
      if (data.length === 1) showSchedule(data[0]);
      else chooseMonth(data);
    }
  } catch (error) {
    if (version !== importVersion) return;
    status.textContent = previous;
    const message = error instanceof SyntaxError ? '名冊格式不正確，請選擇正確的 .json 或 .xlsx 名冊。' : error.message;
    openStation(message + (roster && employees.length ? ' 原名冊仍保留。' : '') + (importedSchedules.length ? ' 原班表仍保留在工作台。' : ''));
  }
}
for (const id of ['schedule-file','roster-file']) {
  $(id).addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    importFile(file,id === 'roster-file');
  });
}

// Drop on the home screen only. The desk requires an explicit replacement.
window.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (!$('desk').hidden || document.querySelector('dialog[open]') || importedSchedules.length) {
    event.dataTransfer.dropEffect = 'none';
    return;
  }
  $('drop-hint').hidden = false;
  $('drop-hint').textContent = employees.length ? '放開以匯入班表' : '放開以匯入人員名冊';
});
window.addEventListener('dragleave', event => { if (!event.relatedTarget) $('drop-hint').hidden = true; });
window.addEventListener('drop', event => {
  event.preventDefault();
  $('drop-hint').hidden = true;
  if (!$('desk').hidden || document.querySelector('dialog[open]') || importedSchedules.length) return;
  const files = event.dataTransfer.files;
  if (files.length !== 1) return openStation('請一次放入一個檔案。');
  importFile(files[0], !employees.length);
});

$('search').addEventListener('input', renderPeople);
$('select-all').addEventListener('click', () => {selected = new Set(reports.filter(person => person.status==='ready').map(person => person.name)); renderPeople();});
$('clear-all').addEventListener('click', () => {selected.clear();renderPeople();});
$('print-button').addEventListener('click', () => printReports(selected));
$('print-person').addEventListener('click', () => printReports(new Set([activeName])));
function downloadWorkbook(workbook,filename) {
    const url=URL.createObjectURL(new Blob([serializeExportWorkbook(workbook)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');
    link.href=url;link.download=filename;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}

let registerPages=[];
const registerDialog=$('register-dialog');
function previewRegister() {
  registerPages=monthlyRegister(schedule,reports,selected,$('short-codes').checked);
  const columns=registerWidths.map(w=>`<col style="width:${w}mm">`).join('');
  $('register-pages').innerHTML=registerPages.map((rows,index)=>{
    const body=rows.map(({height,cells})=>`<tr style="height:${height}pt">${cells.map(({style,span,down,value,title})=>{
      const content=title ? title.map((part,i)=>i%2?escape(part):`<u>${escape(part)}</u>`).join('') : escape(value);
      return `<td class="${style}" colspan="${span}" rowspan="${down}">${content}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="preview-sheet-box"><article class="sheet register-sheet" aria-label="第 ${index+1} 頁"><table><colgroup>${columns}</colgroup>${body}</table></article></div>`;
  }).join('');
  $('register-title').textContent=`${schedule.year-1911} 年 ${schedule.month} 月夜點費請領清冊`;
  $('register-summary').textContent=`${$('selection-summary').textContent} · A4 直向 ${registerPages.length} 頁`;
  const missing=reports.filter(p=>p.status==='missing').length;
  const unchecked=reports.filter(p=>p.status==='ready' && !selected.has(p.name)).length;
  $('register-warning').textContent=[unchecked && `${unchecked} 人未勾選。`,missing && `${missing} 人無班表資料。`,$('warnings').textContent].filter(Boolean).join(' ');
  $('register-status').textContent='';
  sizeRegister();
}
function sizeRegister() {
  const scale=Math.min(1,$('register-pages').clientWidth/(210*96/25.4));
  for (const box of $('register-pages').children) {
    box.style.height=`${297*96/25.4*scale}px`;
    box.firstElementChild.style.transform=`scale(${scale})`;
  }
}
new ResizeObserver(sizeRegister).observe($('register-pages'));
$('register-open').addEventListener('click',()=>{
  registerDialog.showModal();
  previewRegister();
  $('register-scroll').scrollTop=0;
});
$('short-codes').addEventListener('change',previewRegister);
$('register-close').addEventListener('click',()=>registerDialog.close());
registerDialog.addEventListener('close',()=>{
  registerPages=[];
  $('register-pages').replaceChildren();
  $('register-warning').textContent='';
});
$('register-save').addEventListener('click',()=>{
  try {
    downloadWorkbook(registerWorkbook(registerPages),`${schedule.year-1911}年${schedule.month}月竹南站夜點費請領清冊_${selected.size}人.xlsx`);
    $('register-status').textContent='清冊已送出下載。請在 Excel 直接列印使用中的工作表。';
  } catch {
    $('register-status').textContent='匯出未完成，請再試一次，或按「列印清冊」另存 PDF。';
  }
});
function prepareRegisterPrint() {
  $('print-area').replaceChildren(...Array.from($('register-pages').querySelectorAll('.sheet'),sheet=>sheet.cloneNode(true)));
  registerDialog.close();
  document.title=$('register-title').textContent;
}
window.addEventListener('beforeprint',()=>{
  if (registerDialog.open) prepareRegisterPrint();
});
$('register-print').addEventListener('click',()=>{
  prepareRegisterPrint();
  window.print();
});

$('export-button').addEventListener('click', () => {
  if (!schedule || !selected.size) return;
  try {
    const workbook = createExportWorkbook(schedule, reports, selected);
    downloadWorkbook(workbook,`${schedule.year-1911}年${schedule.month}月夜點費_已勾選${selected.size}人.xlsx`);
    $('export-status').textContent = `已匯出 ${selected.size} 人的請領表、彙總與逐日明細（含目前替班設定）。`;
  } catch {
    $('export-status').textContent = '匯出未完成，請再試一次，或使用列印另存 PDF。';
  }
});
$('print-blank').addEventListener('click', () => {
  $('print-area').innerHTML = formHtml(null, [], 0, 1);
  document.title = '夜點費空白請領表';
  window.print();
});

window.addEventListener('afterprint', () => {$('print-area').replaceChildren();document.title='夜點費填表器';});
new ResizeObserver(sizePreview).observe($('paper-viewport'));

station(true);
try {
  const response = await fetch('./employees.json', {cache:'no-store'});
  if (!response.ok) throw new Error();
  const data = await response.json();
  const roster = Array.isArray(data) && !data.length ? [] : await applyStationRules(validateEmployees(data));
  if (!importVersion) {
    employees = roster;
    openStation();
  }
} catch {
  if (!importVersion) openStation('無法讀取內建名冊，請選擇 .json 或 .xlsx 名冊。');
}

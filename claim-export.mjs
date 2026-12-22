import {pageChunks, NIGHT_AMOUNT, NIGHT_TIMES, FORM_NOTES, FORM_WORK_TYPES} from './model.mjs?v=2.1.1';

// Millimetre boundaries shared by the table and the 42mm signature / 32mm title fields.
const EDGES = [0,12,30,40,52,54,68,90,102,113,134,138,156,160,190];
const TABLE_COLS = [[0,1],[2,3],[4,5],[6,6],[7,8],[9,10],[11,11],[12,13]];

export function appendClaimSheet(workbook, schedule, person) {
  const sheet = {'!merges':[], '!rows':[], '!cols':EDGES.slice(1).map((end,i)=>({width:(end-EDGES[i])*96/25.4/7})),
    '!margins':{left:10/25.4,right:10/25.4,top:10/25.4,bottom:10/25.4,header:0,footer:0}, '!claimStyles':{}};
  const pages = pageChunks(person.nights);
  function box(row, first, last, text, style, bottom=row) {
    for (let r=row; r<=bottom; r++) for (let c=first; c<=last; c++) {
      const address=XLSX.utils.encode_cell({r,c});
      sheet[address]={t:typeof text==='number' && r===row && c===first?'n':'s',v:r===row && c===first?text:''};
      sheet['!claimStyles'][address]=style;
    }
    if (first!==last || row!==bottom) sheet['!merges'].push({s:{r:row,c:first},e:{r:bottom,c:last}});
  }
  pages.forEach((days,index)=>{
    const start=index*34;
    const heights=[25,7,20,5,22,6,62,...Array(19).fill(22),25,6,14,32,18,28,36,14];
    heights.forEach((hpt,row)=>sheet['!rows'][start+row]={hpt});
    const line=(row,first,last,text,style,bottom=row)=>box(start+row,first,last,text,style,start+bottom);
    line(0,0,13,`${schedule.year-1911} 年 ${schedule.month} 月個人夜點費請領表`,'title');
    line(2,0,0,'單位：','unitLabel');line(2,1,2,'竹南站','unitValue');
    line(4,0,0,'姓名：','identity');line(4,1,4,'','signature');
    line(4,5,6,'（請簽名及蓋章）','identity');line(4,7,7,'職稱：','identity');
    line(4,8,9,person.title,'identityValue');line(4,10,12,'員工代號：','identity');line(4,13,13,person.code,'code');
    const headers=['夜間工作別','日期','開始\n時間','結束\n時間','基本時段\n250 元\n（22時至次日6時）','加發時段\n加發150元\n（24時至次日4時）','每晚\n金額','直接主管\n審核簽章'];
    headers.forEach((text,col)=>line(6,...TABLE_COLS[col],text,col===4||col===5?'smallHeader':'header'));
    const labels=FORM_WORK_TYPES.map((label,i)=>(i===0?'■ ':'□ ')+(i===0?'三班制（2\n　輪1例隔週\n　休班制）':i===3?'工務夜間現\n　場實際工作':label));
    line(7,0,1,labels.join('\n'),'workType',25);
    for (let row=0; row<19; row++) {
      const night=days[row], time=night?NIGHT_TIMES[night.role]:null;
      const values=[night?`${schedule.month}月${night.day}日`:'月　日',time?.start??'',`次日${time?' '+time.end:''}`,night?1:'',night?1:'',night?NIGHT_AMOUNT:'',''];
      values.forEach((text,col)=>line(7+row,...TABLE_COLS[col+1],text,col===2?'endTime':col===1?'time':'cell'));
    }
    line(26,0,1,'','cell');line(26,2,6,pages.length>1?'本頁合計':'合計','totalLabel');
    line(26,7,8,`${days.length} 次`,'cell');line(26,9,10,`${days.length} 次`,'cell');
    line(26,11,11,days.length*NIGHT_AMOUNT,'totalMoney');line(26,12,13,'','cell');
    line(28,0,13,'註：','notes');
    FORM_NOTES.forEach((text,i)=>line(29+i,0,13,`${i+1}. ${text}`,'notes'));
    if (pages.length>1) line(33,0,13,`第 ${index+1}／${pages.length} 頁 · 全月 ${person.nights.length} 次，共 ${person.total.toLocaleString('zh-TW')} 元`,'continuation');
  });
  sheet['!ref']=`A1:N${pages.length*34}`;
  sheet['!claimPages']=pages.length;
  const base=person.name.replace(/[\\/:?*\[\]]/g,'_').replace(/^'+|'+$/g,'').slice(0,31)||'請領表';
  let name=base, suffix=1;
  while (name.toLowerCase()==='history' || workbook.SheetNames.some(n=>n.toLowerCase()===name.toLowerCase())) {
    const tail=` (${suffix++})`;name=base.slice(0,31-tail.length)+tail;
  }
  XLSX.utils.book_append_sheet(workbook,sheet,name);
  workbook.Workbook??={};workbook.Workbook.Names??=[];
  workbook.Workbook.Names.push({Name:'_xlnm.Print_Area',Sheet:workbook.SheetNames.length-1,Ref:`'${name.replace(/'/g,"''")}'!$A$1:$N$${pages.length*34}`});
}

// Monthly register. The preview and Excel use the same rows, spans and dimensions.
export const registerWidths = [17,27,22,22,14.5,14.5,14.5,14.5,14.5,29.5];
export function monthlyRegister(schedule, reports, selected, shortCodes=false) {
  const people=reports.filter(p=>p.status==='ready' && selected.has(p.name))
    .sort((a,b)=>a.code.localeCompare(b.code));
  if (!people.length) throw new Error('請先勾選可列印的人員。');
  const pages=[];
  let page;
  function startPage() {
    page=[];
    pages.push(page);
  }
  const cell=(col,value,style='registerCell',span=1,down=1)=>({col,value,style,span,down});
  const row=(height,...cells)=>page.push({height,cells});
  startPage();
  const title=[`　${schedule.year-1911}　`,'年',`　${schedule.month}　`,'月','　竹南站　　 （單位）','夜點費請領清冊'];
  row(32,{...cell(0,title.join(''),'registerTitle',10),title});
  row(50,...['夜間工\n作班別\n(請填寫\n代號)','職稱','員工代號','姓名'].map((v,i)=>cell(i,v,'registerHead',1,2)),
    cell(4,'基本時段\n(22時至次日6時)\n250 元','registerRate',2),
    cell(6,'加發時段\n(24時至次日4時)\n加發150元','registerRate',2),
    cell(8,'合計\n金額','registerHead',1,2),cell(9,'請領者蓋章','registerHead',1,2));
  row(27,...['＿次','＿元','＿次','＿元'].map((v,i)=>cell(i+4,v,'registerHead')));
  let count=0;
  for (const person of people) {
    if (count===(pages.length===1?22:26)) {
      startPage();
      count=0;
    }
    const n=person.nights.length;
    const code=shortCodes ? person.code.replace(/^0/,'') : person.code;
    row(28.25,...[1,person.title,code,person.name,n,n*250,n,n*(NIGHT_AMOUNT-250),person.total,'']
      .map((v,i)=>cell(i,v)));
    count++;
  }
  // Keep all five sign-offs and all four notes together on the final page.
  if (count>(pages.length===1?13:17)) startPage();
  row(20,cell(0,'工作班別代號：1','registerText',10));
  row(21,cell(0,FORM_WORK_TYPES.map((s,i)=>`${i+1}. ${s}`).join(' '),'registerTypes',10));
  row(36,cell(0,'　經辦：','registerText',3),cell(3,'直接主管：','registerText',7));
  row(35,cell(0,'　人事人員：','registerText',3),cell(3,'總務人員：','registerText',4),cell(7,'單位主管：','registerText',3));
  row(12,cell(0,'','registerText',10));
  row(154,cell(0,'註：\n'+FORM_NOTES.map((s,i)=>`${i+1}. ${s}`).join('\n\n'),'registerNotes',10));
  return pages;
}

export function registerWorkbook(pages) {
  const sheet={'!merges':[],'!rows':[],'!claimStyles':{},'!registerBreaks':[],
    // Calibrated against Excel A4 output, including the 98% print scale.
    '!cols':registerWidths.map(mm=>({width:mm*96/25.4/7.4})),
    '!registerTitle':pages[0][0].cells[0].title,
    '!margins':{left:8/25.4,right:8/25.4,top:17/25.4,bottom:12/25.4,header:0,footer:0}};
  let r=0;
  for (const page of pages) {
    if (r) sheet['!registerBreaks'].push(r);
    for (const {height,cells} of page) {
      sheet['!rows'][r]={hpt:height};
      for (const {col,value,span,down,style} of cells) {
        const address=XLSX.utils.encode_cell({r,c:col});
        sheet[address]={t:typeof value==='number'?'n':'s',v:value};
        sheet['!claimStyles'][address]=style;
        if (span>1 || down>1) {
          sheet['!merges'].push({s:{r,c:col},e:{r:r+down-1,c:col+span-1}});
          for (let y=r;y<r+down;y++) for (let x=col;x<col+span;x++) {
            const key=XLSX.utils.encode_cell({r:y,c:x});
            sheet[key]??={t:'s',v:''};
            sheet['!claimStyles'][key]=style;
          }
        }
      }
      r++;
    }
  }
  sheet['!ref']=`A1:J${r}`;
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,sheet,'夜點費請領清冊');
  workbook.Workbook={Names:[{Name:'_xlnm.Print_Area',Sheet:0,Ref:`'夜點費請領清冊'!$A$1:$J$${r}`}]};
  return workbook;
}

// SheetJS CE builds the workbook; its bundled ZIP API adds the native Excel form styles and page setup.
// See https://github.com/SheetJS/js-cfb for the supported ZIP read/write interface.
export function serializeExportWorkbook(workbook) {
  const bookSST=!!workbook.Sheets[workbook.SheetNames[0]]['!registerTitle'];
  const zip=XLSX.CFB.read(new Uint8Array(XLSX.write(workbook,{bookType:'xlsx',type:'array',bookSST})),{type:'buffer'});
  const read=path=>new TextDecoder().decode(XLSX.CFB.find(zip,path).content);
  const write=(path,content)=>XLSX.CFB.utils.cfb_add(zip,path,new TextEncoder().encode(content));
  let styles=read('/xl/styles.xml');
  // Fix the workbook's Normal font so column widths do not inherit the user's Excel default.
  styles=styles.replace(/(<fonts[^>]*>)<font>[\s\S]*?<\/font>/,'$1<font><sz val="11"/><name val="Calibri"/><family val="2"/><charset val="0"/></font>')
    .replace(/(<cellStyleXfs[^>]*>)<xf[^>]*\/>/,'$1<xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyFont="1"/>');
  function extend(tag,items) {
    const match=styles.match(new RegExp(`<${tag} count="(\\d+)"[^>]*>([\\s\\S]*?)</${tag}>`));
    if (!match) throw new Error('無法建立Excel請領表樣式。');
    const first=Number(match[1]);
    styles=styles.replace(match[0],`<${tag} count="${first+items.length}">${match[2]}${items.join('')}</${tag}>`);
    return first;
  }
  const font=extend('fonts',[10,11,12,17,9.5].map(size=>`<font><sz val="${size}"/><name val="標楷體"/><family val="3"/><charset val="136"/></font>`).concat('<font><sz val="10"/><name val="Microsoft JhengHei"/><family val="2"/></font>'));
  const edge='<color rgb="FF000000"/>';
  const border=extend('borders',[
    `<border><left style="thin">${edge}</left><right style="thin">${edge}</right><top style="thin">${edge}</top><bottom style="thin">${edge}</bottom><diagonal/></border>`,
    `<border><left/><right/><top/><bottom style="thin">${edge}</bottom><diagonal/></border>`,
  ]);
  const numFormats=styles.match(/<numFmts count="(\d+)"[^>]*>([\s\S]*?)<\/numFmts>/);
  const moneyFormat=Math.max(164,...[...styles.matchAll(/numFmtId="(\d+)"/g)].map(m=>Number(m[1])))+1;
  const format=`<numFmt numFmtId="${moneyFormat}" formatCode="#,##0&quot;元&quot;"/>`;
  if (numFormats) styles=styles.replace(numFormats[0],`<numFmts count="${Number(numFormats[1])+1}">${numFormats[2]}${format}</numFmts>`);
  else styles=styles.replace('<fonts',`<numFmts count="1">${format}</numFmts><fonts`);
  const definitions={
    registerTitle:[3,0,'center','center'],registerHead:[1,1,'center','center'],
    registerRate:[4,1,'center','center'],registerCell:[2,1,'center','center'],
    registerText:[1,0,'left','center'],
    registerTypes:[4,0,'left','center'],registerNotes:[1,1,'left','center'],
    title:[3,0,'center','center'],unitLabel:[1,0,'left','center'],unitValue:[2,2,'center','center'],
    identity:[1,0,'left','center'],signature:[1,2,'left','center'],identityValue:[1,2,'center','center'],code:[5,2,'center','center'],
    header:[1,1,'center','center'],smallHeader:[0,1,'center','center'],cell:[1,1,'center','center'],
    time:[5,1,'center','center'],endTime:[5,1,'left','center'],workType:[0,1,'left','top'],
    totalLabel:[1,1,'right','center'],totalMoney:[1,1,'right','center',true],notes:[0,0,'left','top'],continuation:[0,0,'right','center']};
  const names=Object.keys(definitions);
  const firstStyle=extend('cellXfs',Object.values(definitions).map(([f,b,h,v,money])=>
    `<xf numFmtId="${money?moneyFormat:0}" fontId="${font+f}" fillId="0" borderId="${b?border+b-1:0}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${h}" vertical="${v}" wrapText="1"/></xf>`));
  write('/xl/styles.xml',styles);
  workbook.SheetNames.forEach((name,index)=>{
    const sheet=workbook.Sheets[name];
    if (!sheet['!claimStyles']) return;
    const path=`/xl/worksheets/sheet${index+1}.xml`;
    let xml=read(path).replace(/<c r="([^"]+)"([^>]*)>/g,(tag,address,attributes)=>{
      const style=sheet['!claimStyles'][address];
      return style?`<c r="${address}"${attributes.replace(/ s="\d+"/,'')} s="${firstStyle+names.indexOf(style)}">`:tag;
    });
    if (sheet['!registerBreaks']) {
      // Excel ignores manual breaks in Fit To mode. Use a fixed scale for the register.
      const rows=sheet['!registerBreaks'];
      const breaks=rows.map(id=>`<brk id="${id}" min="0" max="16383" man="1"/>`).join('');
      const runs=sheet['!registerTitle'].map((part,i)=>
        `<r><rPr><rFont val="標楷體"/><sz val="17"/><u val="${i%2?'none':'single'}"/></rPr><t xml:space="preserve">${part}</t></r>`).join('');
      const strings='/xl/sharedStrings.xml';
      write(strings,read(strings).replace(/<si><t[^>]*>[^<]*<\/t><\/si>/,`<si>${runs}</si>`));
      xml=xml.replace(/<sheetView /,'<sheetView showGridLines="0" ')
        .replace(/(<pageMargins[^>]*\/>)/,`<printOptions horizontalCentered="1"/>$1<pageSetup paperSize="9" orientation="portrait" scale="98"/>`+
          (rows.length?`<rowBreaks count="${rows.length}" manualBreakCount="${rows.length}">${breaks}</rowBreaks>`:''));
      write(path,xml);
      return;
    }
    xml=xml.replace(/(<worksheet[^>]*>)/,'$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
      .replace(/<sheetView /,'<sheetView showGridLines="0" ');
    const breaks=Array.from({length:sheet['!claimPages']-1},(_,i)=>`<brk id="${(i+1)*34}" min="0" max="16383" man="1"/>`).join('');
    const setup='<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>'+(breaks?`<rowBreaks count="${sheet['!claimPages']-1}" manualBreakCount="${sheet['!claimPages']-1}">${breaks}</rowBreaks>`:'');
    xml=xml.replace(/(<pageMargins[^>]*\/>)/,`$1${setup}`);
    write(path,xml);
  });
  return new Uint8Array(XLSX.CFB.write(zip,{fileType:'zip',compression:true}));
}

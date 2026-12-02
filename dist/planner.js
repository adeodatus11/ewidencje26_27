export const collator = new Intl.Collator('pl', { numeric: true, sensitivity: 'variant' });
export const sortCodes = (a, b) => collator.compare(a.code, b.code);
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const teacherLabel = teacher => teacher.name.trim() || `Nauczyciel ${teacher.code} (nazwisko do uzupełnienia)`;
export const safeCode = code => typeof code==='string' && !!code.trim() && code.length<=80 && !['__proto__','prototype','constructor'].includes(code) && !Object.hasOwn(Object.prototype,code);
export const minutes = value => /^\d{2}:\d{2}$/.test(value) && +value.slice(0, 2) < 24 && +value.slice(3) < 60 ? +value.slice(0, 2) * 60 + +value.slice(3) : NaN;
export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
export function validTime(event) {
  return validDate(event.date) && Number.isFinite(minutes(event.start)) && minutes(event.start) < minutes(event.end);
}
export const overlaps = (a, b) => validTime(a) && validTime(b) && a.date === b.date && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);
export function formatDate(date) {
  return validDate(date) ? new Intl.DateTimeFormat('pl-PL', {day:'numeric', month:'long', year:'numeric', weekday:'long', timeZone:'Europe/Warsaw'}).format(new Date(`${date}T12:00:00Z`)) : 'Wybierz datę';
}

const roomFloor = code => {
  if (code === '09') return 'Piwnica';
  if (['2','3','4','5','6'].includes(code)) return 'Parter';
  if (['17','18','19','22','23'].includes(code)) return 'I piętro';
  if (['26','27','28','29','30','31','32','33','34'].includes(code)) return 'II piętro';
  if (['37','38','40','41','42','43','44'].includes(code)) return 'III piętro';
  return 'Pozostałe sale';
};
export const FLOORS = ['Piwnica', 'Parter', 'I piętro', 'II piętro', 'III piętro', 'Pracownie zewnętrzne', 'Pozostałe sale'];
export function initialState(data) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Warsaw', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
  return {
    version: 1,
    event: { school:'Szkoła Mistrzów', title:'KONSULTACJE dla rodziców i uczniów', date:today, start:'16:30', end:'17:30', note:'', maxPerRoom:2 },
    teachers: data.teachers.map(t => ({code:t.code, name:t.full_name || '', subjects:t.subjects, active:true, roomUsage:t.room_usage || {}, classes:t.classes, homeroom:t.homeroom_classes})),
    rooms: data.rooms.map(r => ({code:r.code, floor:roomFloor(r.code), description:'', active:true})),
    pins: {}, meetings: [],
  };
}

// Hungarian assignment: minimalny łączny koszt, jeden nauczyciel na jedno miejsce.
export function hungarian(cost) {
  const n = cost.length, m = cost[0]?.length ?? 0;
  if (!n) return [];
  if (m < n) throw new Error('Zbyt mało miejsc do przydziału.');
  const u = Array(n+1).fill(0), v = Array(m+1).fill(0), p = Array(m+1).fill(0), way = Array(m+1).fill(0);
  for (let i=1; i<=n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = Array(m+1).fill(Infinity), used = Array(m+1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j=1; j<=m; j++) if (!used[j]) {
        const cur = cost[i0-1][j-1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j=0; j<=m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const result = Array(n).fill(-1);
  for (let j=1; j<=m; j++) if (p[j]) result[p[j]-1] = j-1;
  return result;
}

export function plan(state) {
  const errors = [], warnings = [], assignments = Object.create(null), active = state.teachers.filter(t => t.active);
  if (!validTime(state.event)) errors.push('Ustaw poprawną datę oraz godziny konsultacji: koniec musi być później niż początek.');
  const activeCodes = new Set(active.map(t => t.code));
  const roomCodes = new Set(state.rooms.map(r => r.code));
  const knownTeachers = new Set(state.teachers.map(t => t.code));
  const meetings = state.meetings.map(m => ({...m, teachers:m.teachers.filter(c => activeCodes.has(c))}));
  for (const [i, meeting] of meetings.entries()) {
    const label = `Zebranie ${i+1}`;
    if (!validTime(meeting)) errors.push(`${label}: sprawdź datę i godziny.`);
    if (!roomCodes.has(meeting.room) || !state.rooms.find(r => r.code === meeting.room)?.active) errors.push(`${label}: wybierz dostępną salę.`);
    if (!meeting.teachers.length) errors.push(`${label}: wybierz co najmniej jednego obecnego nauczyciela.`);
    if (!meeting.classes.length) errors.push(`${label}: podaj przynajmniej jedną klasę.`);
    if (state.meetings[i].teachers.some(c => !knownTeachers.has(c))) errors.push(`${label}: nieznany nauczyciel.`);
    const absent = state.meetings[i].teachers.filter(c => !activeCodes.has(c) && knownTeachers.has(c));
    if (absent.length) warnings.push(`${label}: pominięto nieobecnych nauczycieli (${absent.join(', ')}).`);
  }
  for (let i=0; i<meetings.length; i++) for (let j=i+1; j<meetings.length; j++) {
    const a=meetings[i], b=meetings[j];
    if (overlaps(a,b) && (a.room===b.room || a.teachers.some(c=>b.teachers.includes(c)) || a.classes.some(c=>b.classes.includes(c)))) errors.push(`Zebrania ${i+1} i ${j+1} kolidują: wspólna sala, nauczyciel lub klasa w tym samym czasie.`);
  }
  const concurrent = meetings.filter(m=>overlaps(m,state.event));
  const reservedRooms = new Set(concurrent.map(m=>m.room));
  const reservedTeachers = new Set(concurrent.flatMap(m=>m.teachers));
  const eligible = active.filter(t=>!reservedTeachers.has(t.code)).sort(sortCodes);
  const rooms = state.rooms.filter(r=>r.active && !reservedRooms.has(r.code)).sort(sortCodes);
  const roomMap = new Map(rooms.map(r=>[r.code,r]));
  const capacity = Math.max(1, Math.min(6, +state.event.maxPerRoom || 2));
  const occupancy = Object.fromEntries(rooms.map(r=>[r.code,0]));
  const unpinned = [];
  for (const teacher of eligible) {
    const pin = state.pins[teacher.code];
    if (!pin) { unpinned.push(teacher); continue; }
    if (!roomMap.has(pin)) { errors.push(`${teacherLabel(teacher)}: przypisana ręcznie sala ${pin} jest wyłączona lub zajęta przez zebranie.`); unpinned.push(teacher); continue; }
    assignments[teacher.code] = pin;
    occupancy[pin]++;
  }
  for (const [code,count] of Object.entries(occupancy)) if (count>capacity) errors.push(`Sala ${code}: ręczne przydziały przekraczają limit ${capacity} nauczycieli.`);
  const slots = rooms.flatMap(r=>Array.from({length:Math.max(0,capacity-occupancy[r.code])}, (_,i)=>({room:r.code, level:occupancy[r.code]+i})));
  // Każdy kolejny poziom współdzielenia kosztuje więcej niż wszystkie preferencje razem.
  const maxUsage = Math.max(1,...eligible.flatMap(t=>Object.values(t.roomUsage)));
  const spreadPenalty = maxUsage * (eligible.length+1) + 1;
  const realSlots = slots.length;
  while (slots.length<unpinned.length) slots.push({room:null,level:capacity+2});
  if (unpinned.length) {
    const cost = unpinned.map(t=>slots.map(s=>s.level*spreadPenalty-(s.room ? t.roomUsage[s.room]||0 : 0)));
    const result = hungarian(cost);
    result.forEach((slot,i)=> { if (slot<realSlots) assignments[unpinned[i].code]=slots[slot].room; });
  }
  const unassigned = eligible.filter(t=>!assignments[t.code]);
  if (unassigned.length) errors.push(`Brakuje miejsc dla ${unassigned.length} nauczycieli. Włącz więcej sal lub zwiększ limit osób w sali.`);
  if (!eligible.length && !meetings.length) errors.push('Wybierz co najmniej jednego nauczyciela lub dodaj zebranie.');
  const missingNames = active.filter(t=>!t.name.trim()).length;
  if (missingNames) warnings.push(`${missingNames} obecnych nauczycieli nie ma pełnego nazwiska. W piśmie pojawią się ich kody z informacją „nazwisko do uzupełnienia”.`);
  const groups = rooms.map(room=>({...room, teachers:eligible.filter(t=>assignments[t.code]===room.code)})).filter(r=>r.teachers.length);
  return {assignments, groups, eligible, unassigned, meetings, reservedRooms, reservedTeachers, errors:[...new Set(errors)], warnings, activeCount:active.length};
}

export function documentHtml(state, result=plan(state)) {
  const e=escapeHtml;
  const teachers = new Map(state.teachers.map(t=>[t.code,t]));
  const rows = [...result.groups.map(r=>({...r, content:r.teachers.map(t=>e(teacherLabel(t))).join('<br>')})),
    ...result.meetings.filter(m=>overlaps(m,state.event)).map(m=>{
      const room=state.rooms.find(r=>r.code===m.room);
      return {...room,code:m.room,content:`<strong>Zebranie z rodzicami: ${m.classes.map(e).join(', ')}</strong><br>${m.teachers.map(c=>e(teacherLabel(teachers.get(c)))).join(', ')}<br>${e(m.start)}–${e(m.end)}`};
    })];
  const floors=[...FLOORS,...new Set(rows.map(r=>r.floor).filter(f=>!FLOORS.includes(f)))];
  const table = floors.map(floor=>{
    const group = rows.filter(r=>r.floor===floor).sort(sortCodes);
    return group.length ? `<tbody><tr class="floor-row"><th colspan="2">${e(floor)}</th></tr>${group.map(r=>`<tr><td class="room-cell">${e(r.code)}${r.description?`<small>${e(r.description)}</small>`:''}</td><td>${r.content}</td></tr>`).join('')}</tbody>` : '';
  }).join('');
  const meetings = [...result.meetings].sort((a,b)=>collator.compare(`${a.date} ${a.start}`,`${b.date} ${b.start}`));
  return `<div class="paper-heading">${e(state.event.school)}</div><h1>${e(state.event.title)}</h1><p class="paper-date">${e(formatDate(state.event.date))}<br>${e(state.event.start)}–${e(state.event.end)}</p>${state.event.note?`<p class="paper-note">${e(state.event.note)}</p>`:''}${table?`<table class="document-table"><thead><tr><th>Numer sali</th><th>Nauczyciel / nauczyciele</th></tr></thead>${table}</table>`:'<p class="empty-paper">Brak przydziałów konsultacji.</p>'}${meetings.length?`<section class="paper-meetings"><h2>ZEBRANIA Z RODZICAMI</h2>${meetings.map(m=>`<div class="paper-meeting"><strong>${e(formatDate(m.date))}, ${e(m.start)}–${e(m.end)}</strong><p>Klasa ${m.classes.map(e).join(', ')} · ${m.teachers.map(c=>e(teacherLabel(teachers.get(c)))).join(', ')}<br>Sala ${e(m.room)}${state.rooms.find(r=>r.code===m.room)?.floor?` (${e(state.rooms.find(r=>r.code===m.room).floor)})`:''}${m.note?`<br>${e(m.note)}`:''}</p></div>`).join('')}</section>`:''}`;
}

export const printCss = `@page{size:A4 portrait;margin:14mm 12mm}*{box-sizing:border-box}body{margin:0;color:#111;background:#fff;font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.35}.paper{font-size:11pt!important;line-height:1.35}.paper-heading{text-align:center;font-size:10pt;margin-bottom:12pt}h1,.paper h1{text-align:center;font-size:15pt;margin:0 0 10pt}.paper-date{text-align:center;font-weight:bold;margin:0 0 14pt}.paper-note{white-space:pre-wrap;text-align:center}.document-table{border-collapse:collapse;width:100%;table-layout:fixed}.document-table th,.document-table td{border:1px solid #222;padding:5pt 7pt;text-align:center;overflow-wrap:anywhere}.document-table th:first-child:not([colspan]){width:24%}.document-table thead{display:table-header-group}.document-table tr{break-inside:avoid}.document-table .floor-row{break-after:avoid}.document-table .floor-row th{text-transform:uppercase;background:#f0f0f0}.room-cell small{display:block;font-size:9pt}.paper-meetings h2{text-align:center;font-size:14pt;margin:22pt 0 10pt;break-after:avoid}.paper-meeting{break-inside:avoid;text-align:center;margin:10pt 0}.paper-meeting p{margin:4pt 0}.empty-paper{text-align:center}`;
export function printableFile(state,result) {
  return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(state.event.title)}</title><style>${printCss}</style><body>${documentHtml(state,result)}</body></html>`;
}

export function validateState(input) {
  const fail=()=>{throw new Error('Plik nie jest poprawną kopią planera w wersji 1.');};
  const str=(s,max=500)=>typeof s==='string' && s.length<=max;
  const stringList=a=>Array.isArray(a) && a.length<=500 && a.every(s=>str(s,300));
  if (!input || input.version!==1 || !input.event || !Array.isArray(input.teachers) || !input.teachers.length || input.teachers.length>500 || !Array.isArray(input.rooms) || input.rooms.length>300 || !Array.isArray(input.meetings) || input.meetings.length>200 || !input.pins || typeof input.pins!=='object' || Array.isArray(input.pins)) fail();
  const ev=input.event;
  for (const key of ['school','title','date','start','end','note']) if (!str(ev[key],key==='note'?3000:300)) fail();
  if (!Number.isInteger(ev.maxPerRoom) || ev.maxPerRoom<1 || ev.maxPerRoom>6) fail();
  for (const t of input.teachers) {
    if (!safeCode(t.code) || !str(t.name,300) || typeof t.active!=='boolean' || !stringList(t.subjects) || !stringList(t.classes) || !stringList(t.homeroom) || !t.roomUsage || typeof t.roomUsage!=='object' || Array.isArray(t.roomUsage)) fail();
    if (Object.entries(t.roomUsage).some(([k,v])=>!str(k,80)||!Number.isInteger(v)||v<0||v>1000)) fail();
  }
  for (const r of input.rooms) if (!safeCode(r.code)||!str(r.floor,100)||!str(r.description,300)||typeof r.active!=='boolean') fail();
  if (new Set(input.rooms.map(r=>r.code)).size!==input.rooms.length || new Set(input.teachers.map(t=>t.code)).size!==input.teachers.length) fail();
  const teacherCodes=new Set(input.teachers.map(t=>t.code)), roomCodes=new Set(input.rooms.map(r=>r.code));
  if (Object.entries(input.pins).some(([k,v])=>!teacherCodes.has(k)||!roomCodes.has(v))) fail();
  const ids=new Set();
  for (const m of input.meetings) {
    if (!str(m.id,100)||ids.has(m.id)||!str(m.date,20)||!str(m.start,10)||!str(m.end,10)||!str(m.room,80)||!str(m.note,1000)||!stringList(m.teachers)||!stringList(m.classes)||m.teachers.some(c=>!teacherCodes.has(c))||(m.room&&!roomCodes.has(m.room))) fail();
    ids.add(m.id);
  }
  return structuredClone(input);
}

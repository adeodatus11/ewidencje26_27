import {initialState,plan,documentHtml,printableFile,printCss,escapeHtml as e,teacherLabel,validateState,FLOORS,sortCodes,safeCode} from './planner.js';

const $ = selector => document.querySelector(selector);
const STORE='szkola-mistrzow-planer-v1';
let state, result, tab='event', teacherQuery='', roomQuery='', toastTimer, data;
let storageAvailable=true;
const option=(value,label,selected)=>`<option value="${e(value)}" ${value===selected?'selected':''}>${e(label)}</option>`;
const roomsOptions=(selected,includeAuto=false)=>`${includeAuto?option('','Automatyczny przydział',selected):option('','Wybierz salę',selected)}${[...state.rooms].sort(sortCodes).map(r=>option(r.code,`${r.code} · ${r.floor}${!r.active?' (wyłączona)':''}`,selected)).join('')}`;

function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,5500);}
function save(){
  try{localStorage.setItem(STORE,JSON.stringify(state));storageAvailable=true;$('#save-status').textContent='Zapisano w tej przeglądarce';}
  catch{storageAvailable=false;$('#save-status').textContent='Brak zapisu — pobierz kopię';}
}
function update(){save();renderResults();}
function renderResults(){
  result=plan(state);
  const shared=result.groups.filter(r=>r.teachers.length>1).length;
  $('#stats').innerHTML=[
    [result.activeCount,'obecnych nauczycieli',`z ${state.teachers.length} w ewidencji`],
    [result.groups.length,'sal na konsultacje',`${state.rooms.filter(r=>r.active).length} włączonych sal`],
    [shared,'sal współdzielonych',`limit: ${state.event.maxPerRoom} os. w sali`],
    [state.meetings.length,'zebrań z rodzicami','w osobnej części pisma'],
  ].map(([n,title,caption])=>`<div class="stat"><strong>${n}</strong><span><b>${title}</b>${caption}</span></div>`).join('');
  $('#meeting-count').textContent=state.meetings.length;
  $('#document').innerHTML=documentHtml(state,result);
  $('#alerts').innerHTML=`${result.errors.length?`<div class="alert error"><strong>Przed wydrukiem popraw:</strong><ul>${result.errors.map(v=>`<li>${e(v)}</li>`).join('')}</ul></div>`:''}${result.warnings.length?`<div class="alert"><strong>Do sprawdzenia</strong><ul>${result.warnings.map(v=>`<li>${e(v)}</li>`).join('')}</ul></div>`:''}${!storageAvailable?'<div class="alert error">Przeglądarka nie zapisuje zmian. Użyj „Zapisz kopię” przed zamknięciem strony.</div>':''}`;
  for(const id of ['print','download-document'])document.getElementById(id).disabled=!!result.errors.length;
  document.querySelectorAll('[data-allocation]').forEach(node=>{
    const code=node.dataset.allocation;
    node.className=`chip ${!state.teachers.find(t=>t.code===code).active?'muted':result.reservedTeachers.has(code)?'warn':''}`;
    node.textContent=!state.teachers.find(t=>t.code===code).active?'Nieobecny':result.reservedTeachers.has(code)?'Zebranie':result.assignments[code]?`Sala ${result.assignments[code]}${state.pins[code]?' · ręcznie':''}`:'Bez sali';
  });
}

function eventPanel(){const v=state.event;return `<div class="panel-body">
  <div class="panel-heading"><div><h2>Szczegóły konsultacji</h2><p class="hint">Uzupełnij nagłówek i termin pisma.</p></div></div>
  <label class="field">Szkoła / organizator<input data-event="school" maxlength="300" value="${e(v.school)}"></label>
  <label class="field">Tytuł pisma<input data-event="title" maxlength="300" value="${e(v.title)}"></label>
  <div class="field-row three field"><label>Data<input type="date" data-event="date" value="${e(v.date)}"></label><label>Od godziny<input type="time" data-event="start" value="${e(v.start)}"></label><label>Do godziny<input type="time" data-event="end" value="${e(v.end)}"></label></div>
  <label class="field">Dodatkowa informacja <span class="hint">(opcjonalnie)</span><textarea data-event="note" maxlength="3000" placeholder="Np. Prosimy o wcześniejsze umówienie spotkania.">${e(v.note)}</textarea></label>
  <div class="section-title">Automatyczny przydział</div>
  <label class="field">Maksymalnie nauczycieli w jednej sali<select data-event="maxPerRoom">${[1,2,3,4,5,6].map(n=>option(n,`${n} ${n===1?'nauczyciel':n<5?'nauczycieli':'nauczycieli'}`,v.maxPerRoom)).join('')}</select></label>
  <div class="info-box"><strong>Najpierw osobne sale</strong><p>Planer rozdziela nauczycieli możliwie równomiernie. Preferuje sale, w których mają najwięcej lekcji w tygodniu. Gdy zabraknie pomieszczeń, tworzy grupy do wybranego limitu.</p></div>
  <p class="hint" style="margin-top:14px">W zakładce „Nauczyciele” możesz odznaczyć nieobecnych i ustawić salę ręcznie. Zebranie w tym samym czasie rezerwuje salę i prowadzących na całe konsultacje.</p>
  <div class="toolbar"><span class="hint">Ręczne przydziały: ${Object.keys(state.pins).length}</span><button class="button link" data-action="clear-pins">Przywróć automat</button></div>
  <div class="section-title">Pliki i kopie</div>
  <p class="hint">Plan zapisuje się na tym urządzeniu. „Zapisz kopię” pobiera plik JSON z obecnością, nazwiskami, salami i zebraniami. „Pobierz pismo” zapisuje samodzielny dokument HTML do otwarcia i wydruku.</p>
  <button class="button small" data-action="csv" style="margin-top:12px">Pobierz przydziały CSV</button>
</div>`;}

function teachersPanel(){return `<div class="panel-body"><div class="panel-heading"><div><h2>Obecność i przydziały</h2><p class="hint">Odznaczeni nauczyciele nie pojawią się w piśmie.</p></div></div><input class="search" id="teacher-search" aria-label="Szukaj nauczyciela" placeholder="Szukaj po nazwisku, kodzie lub przedmiocie…" value="${e(teacherQuery)}"><div class="toolbar"><span class="hint" id="teacher-found"></span><div><button class="button small" data-action="select-all">Zaznacz wszystkich</button> <button class="button small" data-action="select-none">Odznacz</button></div></div><div class="list" id="teacher-list"></div><details class="add-box"><summary>Dodaj nauczyciela do ewidencji</summary><form id="add-teacher"><label>Kod<input name="code" required maxlength="80" placeholder="Np. DYREKTOR"></label><label>Imię i nazwisko<input name="name" required maxlength="300"></label><button class="button" type="submit">Dodaj nauczyciela</button></form></details><p class="hint" style="margin-top:16px">19 nazwisk nie było podanych w planie. Możesz je uzupełnić, rozwijając „Nazwisko i sala”. Podobne kody pozostają osobnymi wpisami — sprawdź je przed wydrukiem.</p></div>`;}
function renderTeacherList(){
  const query=teacherQuery.toLocaleLowerCase('pl');
  const filtered=state.teachers.filter(t=>`${t.name} ${t.code} ${t.subjects.join(' ')}`.toLocaleLowerCase('pl').includes(query)).sort(sortCodes);
  $('#teacher-found').textContent=`Wyniki: ${filtered.length} / ${state.teachers.length}`;
  $('#teacher-list').innerHTML=filtered.length?filtered.map(t=>{
    const favourite=Object.entries(t.roomUsage).sort((a,b)=>b[1]-a[1]).slice(0,3);
    return `<article class="person ${!t.active?'inactive':''}"><div class="person-head"><input type="checkbox" data-active="${e(t.code)}" ${t.active?'checked':''} aria-label="Obecność: ${e(teacherLabel(t))}"><div class="person-main"><div class="person-name">${e(t.name||'Nazwisko do uzupełnienia')} <small>${e(t.code)}</small></div><div class="person-meta">${e(t.homeroom.length?'Wychowawstwo: '+t.homeroom.join(', '):t.subjects.slice(0,2).join(' · ')||'Dodany ręcznie')}</div></div><span class="chip" data-allocation="${e(t.code)}"></span></div><details><summary>Nazwisko i sala</summary><div class="person-details"><label>Imię i nazwisko<input data-teacher-name="${e(t.code)}" maxlength="300" value="${e(t.name)}" placeholder="Wpisz pełne imię i nazwisko"></label><label>Przydział sali<select data-pin="${e(t.code)}">${roomsOptions(state.pins[t.code]||'',true)}</select></label><p class="hint">${favourite.length?'Najczęstsze sale: '+favourite.map(([room,n])=>`${e(room)} (${n} lekcji/tydz.)`).join(', '):'Brak preferencji sal w planie poza WF. Automat wybierze dostępną salę.'}</p></div></details></article>`;
  }).join(''):'<p class="empty-state">Nie znaleziono nauczyciela.</p>';
}
function roomsPanel(){return `<div class="panel-body"><div class="panel-heading"><div><h2>Dostępne sale</h2><p class="hint">Wyłącz zajęte pomieszczenia. Opis sali pojawi się w piśmie.</p></div></div><div class="info-box warning-box"><strong>Sprawdź oznaczenia i piętra</strong><p>Oznaczenia 05 i 5 pozostawiono osobno, zgodnie z planem. Jeśli to ta sama sala, wyłącz jeden wpis. Piętra znanych numerów wpisano ze wzoru z 2022 r.; potwierdź je. Pozostałe oznaczenia wymagają uzupełnienia.</p></div><input class="search" id="room-search" aria-label="Szukaj sali" placeholder="Szukaj sali lub piętra…" value="${e(roomQuery)}" style="margin:16px 0"><div class="list" id="room-list"></div><details class="add-box"><summary>Dodaj salę / gabinet</summary><form id="add-room"><label>Numer lub nazwa<input name="code" required maxlength="80" placeholder="Np. biblioteka"></label><label>Piętro<select name="floor">${FLOORS.map(f=>option(f,f,'Pozostałe sale')).join('')}</select></label><button class="button" type="submit">Dodaj salę</button></form></details></div>`;}
function renderRoomList(){
  const query=roomQuery.toLocaleLowerCase('pl');
  const filtered=state.rooms.filter(r=>`${r.code} ${r.floor} ${r.description}`.toLocaleLowerCase('pl').includes(query)).sort(sortCodes);
  $('#room-list').innerHTML=filtered.length?filtered.map(r=>`<article class="room-card ${!r.active?'inactive':''}"><div class="room-top"><input type="checkbox" data-room-active="${e(r.code)}" ${r.active?'checked':''} aria-label="Dostępność sali ${e(r.code)}"><strong>Sala ${e(r.code)}</strong>${result.reservedRooms.has(r.code)?'<span class="chip warn">Zebranie</span>':''}</div><div class="field-row"><label>Piętro<select data-room-field="floor" data-code="${e(r.code)}">${[...new Set([...FLOORS,r.floor])].map(f=>option(f,f,r.floor)).join('')}</select></label><label>Opis / lokalizacja<input data-room-field="description" data-code="${e(r.code)}" maxlength="300" value="${e(r.description)}" placeholder="Np. wejście przy portierni"></label></div></article>`).join(''):'<p class="empty-state">Nie znaleziono sali.</p>';
}

function meetingsPanel(){return `<div class="panel-body"><div class="panel-heading"><div><h2>Zebrania z rodzicami</h2><p class="hint">Osobna data, godziny, sala, klasy i prowadzący.</p></div><button class="button small" data-action="add-meeting">Dodaj zebranie</button></div>${state.meetings.length?state.meetings.map((m,i)=>`<article class="meeting-card" data-meeting-card="${e(m.id)}"><div class="meeting-top"><h3>Zebranie ${i+1}</h3><button class="button small danger" data-remove-meeting="${e(m.id)}" aria-label="Usuń zebranie ${i+1}">Usuń</button></div><div class="field-row three field"><label>Data<input type="date" data-meeting="${e(m.id)}" data-field="date" value="${e(m.date)}"></label><label>Od<input type="time" data-meeting="${e(m.id)}" data-field="start" value="${e(m.start)}"></label><label>Do<input type="time" data-meeting="${e(m.id)}" data-field="end" value="${e(m.end)}"></label></div><div class="field-row field"><label>Klasy<input data-meeting="${e(m.id)}" data-field="classes" maxlength="1000" value="${e(m.classes.join(', '))}" placeholder="Np. 1TFA, 1TFB" list="class-codes"></label><label>Sala<select data-meeting="${e(m.id)}" data-field="room">${roomsOptions(m.room)}</select></label></div><div class="toolbar"><label>Prowadzący</label><button class="button link" data-homeroom="${e(m.id)}">Dobierz wychowawców klas</button></div><div class="teacher-checks" role="group" aria-label="Prowadzący zebranie ${i+1}">${[...state.teachers].sort((a,b)=>teacherLabel(a).localeCompare(teacherLabel(b),'pl')).map(t=>`<label><input type="checkbox" data-meeting-teacher="${e(m.id)}" data-code="${e(t.code)}" ${m.teachers.includes(t.code)?'checked':''}>${e(t.name||t.code)}${!t.active?' (nieobecny — pominięty)':''}</label>`).join('')}</div><label style="margin-top:14px">Informacja dodatkowa<textarea data-meeting="${e(m.id)}" data-field="note" maxlength="1000" placeholder="Opcjonalnie">${e(m.note)}</textarea></label></article>`).join(''):'<div class="empty-state"><strong>Dodaj pierwsze zebranie</strong>Wybierz klasy, nauczycieli i salę. Zebrania pojawią się pod tabelą konsultacji, jak w dostarczonym wzorze.</div>'}<datalist id="class-codes">${[...new Set(state.teachers.flatMap(t=>t.classes))].sort().map(c=>`<option value="${e(c)}"></option>`).join('')}</datalist><p class="hint" style="margin-top:16px">Jeśli zebranie nakłada się na konsultacje, jego sala i prowadzący są rezerwowani na cały czas konsultacji. Zebrania w innych godzinach mogą korzystać z tych samych sal.</p></div>`;}

function renderPanel(){
  $('#editor-panel').innerHTML=({event:eventPanel,teachers:teachersPanel,rooms:roomsPanel,meetings:meetingsPanel})[tab]();
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('selected',b.dataset.tab===tab);b.setAttribute('aria-selected',b.dataset.tab===tab?'true':'false');});
  if(tab==='teachers')renderTeacherList();
  if(tab==='rooms')renderRoomList();
  renderResults();
}
function download(name,contents,type){
  const url=URL.createObjectURL(new Blob([contents],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function csv(){
  if(result.errors.length){toast('Najpierw popraw błędy wskazane nad podglądem.');return;}
  const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const rows=[['typ','data','od','do','sala','nauczyciel','kod','klasy']];
  for(const [code,room] of Object.entries(result.assignments)) rows.push(['Konsultacje',state.event.date,state.event.start,state.event.end,room,teacherLabel(state.teachers.find(t=>t.code===code)),code,'']);
  for(const m of result.meetings) for(const code of m.teachers) rows.push(['Zebranie',m.date,m.start,m.end,m.room,teacherLabel(state.teachers.find(t=>t.code===code)),code,m.classes.join(', ')]);
  download(`przydzialy-${state.event.date}.csv`,'\uFEFF'+rows.map(row=>row.map(quote).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}

document.addEventListener('input',event=>{
  const target=event.target;
  if(target.id==='teacher-search'){teacherQuery=target.value;renderTeacherList();renderResults();return;}
  if(target.id==='room-search'){roomQuery=target.value;renderRoomList();return;}
  if(target.dataset.event){state.event[target.dataset.event]=target.dataset.event==='maxPerRoom'?Number(target.value):target.value;update();}
  if(target.dataset.teacherName){state.teachers.find(t=>t.code===target.dataset.teacherName).name=target.value;const card=target.closest('.person');card.querySelector('.person-name').innerHTML=`${e(target.value||'Nazwisko do uzupełnienia')} <small>${e(target.dataset.teacherName)}</small>`;update();}
  if(target.dataset.roomField){state.rooms.find(r=>r.code===target.dataset.code)[target.dataset.roomField]=target.value;update();}
  if(target.dataset.meeting){const meeting=state.meetings.find(m=>m.id===target.dataset.meeting);meeting[target.dataset.field]=target.dataset.field==='classes'?[...new Set(target.value.split(/[,;]+/).map(s=>s.trim().toUpperCase()).filter(Boolean))]:target.value;update();}
});
document.addEventListener('change',event=>{
  const target=event.target;
  if(target.dataset.active){state.teachers.find(t=>t.code===target.dataset.active).active=target.checked;target.closest('.person').classList.toggle('inactive',!target.checked);update();}
  if(target.dataset.pin){if(target.value)state.pins[target.dataset.pin]=target.value;else delete state.pins[target.dataset.pin];update();}
  if(target.dataset.roomActive){state.rooms.find(r=>r.code===target.dataset.roomActive).active=target.checked;target.closest('.room-card').classList.toggle('inactive',!target.checked);update();}
  if(target.dataset.meetingTeacher){const m=state.meetings.find(m=>m.id===target.dataset.meetingTeacher);m.teachers=target.checked?[...new Set([...m.teachers,target.dataset.code])]:m.teachers.filter(c=>c!==target.dataset.code);update();}
});
document.addEventListener('click',event=>{
  const target=event.target.closest('button');if(!target||!state)return;
  if(target.dataset.tab){tab=target.dataset.tab;renderPanel();return;}
  if(target.dataset.removeMeeting){state.meetings=state.meetings.filter(m=>m.id!==target.dataset.removeMeeting);update();renderPanel();return;}
  if(target.dataset.homeroom){const m=state.meetings.find(m=>m.id===target.dataset.homeroom);const codes=state.teachers.filter(t=>t.active&&t.homeroom.some(c=>m.classes.includes(c))).map(t=>t.code);if(!codes.length){toast('Nie znaleziono obecnych wychowawców podanych klas. Wybierz prowadzących ręcznie.');return;}m.teachers=[...new Set([...m.teachers,...codes])];update();renderPanel();return;}
  if(target.dataset.action==='add-meeting'){state.meetings.push({id:crypto.randomUUID(),date:state.event.date,start:state.event.start,end:state.event.end,room:'',classes:[],teachers:[],note:''});update();renderPanel();return;}
  if(target.dataset.action==='clear-pins'){state.pins={};update();renderPanel();toast('Przywrócono automatyczne przydziały.');}
  if(['select-all','select-none'].includes(target.dataset.action)){state.teachers.forEach(t=>t.active=target.dataset.action==='select-all');update();renderPanel();}
  if(target.dataset.action==='csv')csv();
  if(target.id==='backup')download(`planer-${state.event.date}.json`,JSON.stringify(state,null,2),'application/json');
  if(target.id==='restore')$('#backup-file').click();
  if(target.id==='download-document'&&!result.errors.length)download(`konsultacje-${state.event.date}.html`,printableFile(state,result),'text/html;charset=utf-8');
  if(target.id==='print'&&!result.errors.length)window.print();
});
document.addEventListener('submit',event=>{
  if(!['add-teacher','add-room'].includes(event.target.id))return;
  event.preventDefault();const values=new FormData(event.target),code=String(values.get('code')).trim();
  if(!safeCode(code)){toast('Podaj poprawne oznaczenie (do 80 znaków, bez zastrzeżonych nazw).');return;}
  if(event.target.id==='add-teacher'){
    if(state.teachers.some(t=>t.code===code)){toast('Ten kod nauczyciela już istnieje.');return;}
    const name=String(values.get('name')).trim();if(!name){toast('Podaj imię i nazwisko.');return;}
    state.teachers.push({code,name,subjects:[],active:true,roomUsage:{},classes:[],homeroom:[]});teacherQuery='';
  }else{
    if(state.rooms.some(r=>r.code===code)){toast('Takie oznaczenie sali już istnieje.');return;}
    state.rooms.push({code,floor:String(values.get('floor')),description:'',active:true});roomQuery='';
  }
  update();renderPanel();toast('Dodano wpis do ewidencji.');
});
$('#backup-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{
    if(file.size>5*1024*1024)throw new Error('Plik jest zbyt duży (maks. 5 MB).');
    const imported=validateState(JSON.parse(await file.text()));
    // Zachowaj automatyczną kopię bieżącego planu przed zastąpieniem.
    download(`plan-przed-importem-${state.event.date}.json`,JSON.stringify(state,null,2),'application/json');
    state=imported;teacherQuery='';roomQuery='';update();renderPanel();toast('Wczytano kopię. Pobrano też poprzedni plan na wypadek pomyłki.');
  }catch(error){toast(error.message||'Nie udało się wczytać pliku.');}
  event.target.value='';
});

async function start(){
  const printStyle=document.createElement('style');printStyle.media='print';printStyle.textContent=printCss;document.head.append(printStyle);
  try{
    const response=await fetch('./ewidencja.json');if(!response.ok)throw new Error('Nie udało się pobrać ewidencji.');data=await response.json();
    state=initialState(data);
    try{const saved=localStorage.getItem(STORE);if(saved)state=validateState(JSON.parse(saved));}catch{toast('Nie udało się odczytać zapisu. Wczytano ewidencję początkową.');}
    renderResults();renderPanel();save();
  }catch(error){$('#document').textContent=error.message+' Odśwież stronę lub sprawdź połączenie.';$('#save-status').textContent='Błąd wczytywania';for(const id of ['print','download-document','backup','restore'])document.getElementById(id).disabled=true;}
}
start();

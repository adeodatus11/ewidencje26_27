import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialState,plan,hungarian,documentHtml,printableFile,validateState,overlaps,validTime,safeCode} from '../dist/planner.js';

const source=JSON.parse(readFileSync(new URL('../dist/ewidencja.json',import.meta.url)));
const teacher=(code,roomUsage={})=>({code,name:`Osoba ${code}`,subjects:[],active:true,roomUsage,classes:[],homeroom:[]});
function fixture(){return {version:1,event:{school:'Szkoła',title:'Konsultacje',date:'2026-12-08',start:'16:30',end:'17:30',note:'',maxPerRoom:2},teachers:[teacher('A',{'17':10,'18':9}),teacher('B',{'17':9})],rooms:[{code:'17',floor:'I piętro',description:'',active:true},{code:'18',floor:'I piętro',description:'',active:true}],pins:{},meetings:[]};}
const meeting=(changes={})=>({id:'m1',date:'2026-12-08',start:'16:30',end:'17:00',room:'17',teachers:['A'],classes:['1A'],note:'',...changes});

test('real inventory: everyone once, every room used before sharing, capacity respected',()=>{
  const state=initialState(source),result=plan(state);
  assert.equal(result.errors.length,0);
  assert.equal(Object.keys(result.assignments).length,58);
  assert.equal(result.groups.length,31);
  assert.equal(result.groups.filter(r=>r.teachers.length===2).length,27);
  assert.equal(new Set(result.groups.flatMap(r=>r.teachers.map(t=>t.code))).size,58);
  assert.ok(result.groups.every(r=>r.teachers.length<=2));
});

test('global preference optimization gives a contested room to the teacher who needs it',()=>{
  const r=plan(fixture());
  assert.equal(r.assignments.A,'18');
  assert.equal(r.assignments.B,'17');
});

test('absence removes a teacher from consultations and all printed meetings',()=>{
  const s=fixture();s.teachers[0].active=false;s.meetings=[meeting({teachers:['A','B'],start:'18:00',end:'19:00'})];
  const r=plan(s),output=documentHtml(s,r);
  assert.equal(r.assignments.A,undefined);
  assert.deepEqual(r.meetings[0].teachers,['B']);
  assert.ok(!output.includes('Osoba A'));
  assert.ok(output.includes('Osoba B'));
  assert.equal(r.errors.length,0);
});

test('sharing is balanced and manual locks survive reallocation',()=>{
  const s=fixture();s.teachers.push(teacher('C',{'17':4}),teacher('D',{'17':5}),teacher('E',{'17':7}));s.event.maxPerRoom=3;s.pins.B='18';
  const r=plan(s);
  assert.equal(r.assignments.B,'18');
  assert.deepEqual(r.groups.map(g=>g.teachers.length).sort(),[2,3]);
  assert.equal(r.errors.length,0);
});

test('insufficient capacity and conflicting manual locks are explicit errors',()=>{
  const s=fixture();s.event.maxPerRoom=1;s.teachers.push(teacher('C'));
  assert.equal(plan(s).unassigned.length,1);
  assert.ok(plan(s).errors.length>0);
  s.pins={A:'17',B:'17'};
  assert.ok(plan(s).errors.some(e=>e.includes('ręczne przydziały')));
  s.rooms[0].active=false;
  assert.ok(plan(s).errors.some(e=>e.includes('wyłączona lub zajęta')));
});

test('concurrent meeting reserves its room and teachers, later meeting does not',()=>{
  const s=fixture();s.meetings=[meeting()];let r=plan(s);
  assert.equal(r.assignments.A,undefined);
  assert.equal(r.assignments.B,'18');
  assert.ok(r.reservedRooms.has('17'));
  assert.equal(r.errors.length,0);
  s.meetings[0].start='17:30';s.meetings[0].end='18:00';r=plan(s);
  assert.equal(r.reservedRooms.size,0);
  assert.equal(Object.keys(r.assignments).length,2);
});

test('two overlapping meetings cannot share teacher, room, or class',()=>{
  for(const other of [{id:'m2',room:'17',teachers:['B'],classes:['1B']},{id:'m2',room:'18',teachers:['A'],classes:['1B']},{id:'m2',room:'18',teachers:['B'],classes:['1A']}]){
    const s=fixture();s.meetings=[meeting(),meeting(other)];assert.ok(plan(s).errors.some(e=>e.includes('kolidują')));
  }
});

test('empty rooms and empty presence produce errors without crashing',()=>{
  const s=fixture();s.rooms.forEach(r=>r.active=false);assert.equal(plan(s).unassigned.length,2);
  s.teachers.forEach(t=>t.active=false);assert.ok(plan(s).errors.some(e=>e.includes('Wybierz co najmniej')));
});

test('output escapes user text, omits absent names, has standalone print styles',()=>{
  const s=fixture();s.event.note='<script>alert(1)</script>';s.teachers[0].name='<img src=x onerror=alert(1)>';
  const html=printableFile(s,plan(s));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img src=x'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('@page{size:A4'));
});

test('backup validation rejects malformed or unsafe IDs and retains a valid round trip',()=>{
  const s=fixture();assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))),s);
  assert.throws(()=>validateState({version:1}));
  s.teachers[0].code='__proto__';assert.throws(()=>validateState(s));
  assert.equal(safeCode('constructor'),false);
});

test('calendar, time and boundary validation',()=>{
  assert.equal(validTime({date:'2026-02-30',start:'16:00',end:'17:00'}),false);
  assert.equal(validTime({date:'2026-12-08',start:'17:00',end:'16:00'}),false);
  assert.equal(validTime({date:'2026-12-08',start:'24:00',end:'25:00'}),false);
  assert.equal(overlaps(meeting(),meeting({start:'17:00',end:'17:30'})),false);
  assert.equal(overlaps(meeting(),meeting({date:'2026-12-09'})),false);
});

test('Hungarian optimizer matches brute-force minima on small rectangular matrices',()=>{
  let seed=73;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed%31-15;};
  for(let trial=0;trial<30;trial++){
    const cost=Array.from({length:3},()=>Array.from({length:5},random));let best=Infinity;
    for(let a=0;a<5;a++)for(let b=0;b<5;b++)for(let c=0;c<5;c++)if(a!==b&&a!==c&&b!==c)best=Math.min(best,cost[0][a]+cost[1][b]+cost[2][c]);
    const assignment=hungarian(cost);assert.equal(assignment.reduce((n,j,i)=>n+cost[i][j],0),best);
  }
});

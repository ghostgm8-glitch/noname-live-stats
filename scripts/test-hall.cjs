const assert=require('node:assert/strict');
const h=require(require('node:fs').existsSync(__dirname+'/../hall.js')?'../hall':'../src/lib/hall');
const row=(id,goals,pos='def',saves=null)=>({id,pos,v:{goals,saves,assists:0,ga:goals}});
const game=(season,...rows)=>({m:{season_id:season},rows});
const r=h.calculate([game('a',row('1',2),row('2',2)),game('b',row('1',0,'gk',7),row('2',null,'def',8))],true);
assert.equal(r.partial,true);
assert.equal(r.awards[0].winners.length,2);
assert.equal(r.players[0].saves,7);
assert.equal(r.players[0].games,2);
assert.equal(r.players[0].goalRun,1);
assert.equal(r.players[1].goalRun,undefined);
assert.equal(r.players[1].saves,undefined);
assert.equal(h.calculate([game('x',row('3',1))],false).players[0].goalRun,undefined);
assert.equal(h.calculate([game('a',row('1',1)),game('a',row('2',2)),game('b',row('1',1))],true).players[0].goalRun,1);
assert.equal(h.calculate([game('a',row('1',1)),game('b',row('1',1))],true).players[0].goalRun,2);
(async()=>{
 const items=Array.from({length:1030},(_,i)=>i);
 assert.deepEqual(await h.pages(()=>({range:(i,j)=>({data:items.slice(i,j+1)})})),items);
 await assert.rejects(h.pages(()=>({range:i=>i?{error:true}:{data:items.slice(0,200)}})));
 console.log('Hall: ties, scope boundaries, goalkeeper, missing data, chronology, pagination and errors passed');
})()

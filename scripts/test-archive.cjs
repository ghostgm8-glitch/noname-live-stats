const assert=require('node:assert/strict');
const archive=require('../archive.js');
const d=require(require('node:path').resolve(process.argv[2]));
const db={from(t){let a=d[t];return {select(){return this},eq(k,v){a=a.filter(r=>r[k]===v);return this},order(){return this},in(k,v){return {data:a.filter(r=>v.includes(r[k]))}},get data(){return a}}}};
(async()=>{
const all=(await Promise.all(d.seasons.map(s=>archive.read(db,s)))).flat();
const autumn=archive.period(all,'autumn_2025'),spring=archive.period(all,'spring_2026');
assert.equal(archive.period(all,'25').length,20);
assert.equal(archive.period([...all,{m:{season_id:'winter_cup_2026'}}],'26').length,0);
assert.equal(archive.period(all,'custom',['spring_2026']).length,10);
assert.equal(all.flatMap(g=>g.rows).length,227);
assert.equal(all.flatMap(g=>g.rows).filter(r=>r.pending).length,0);
assert.equal(new Set(all.flatMap(g=>g.rows.map(r=>r.id))).size,20);
assert.equal(archive.series(all,'p1795098866211','gk').length,3);
assert.equal(archive.series(all,'p1795098866211','mid').length,14);
assert.equal(archive.metric(archive.series(autumn),'passRate').value,138300/1811);
assert.equal(archive.metric(archive.series(all),'points').n,20);
assert.equal(archive.metric(archive.series(all),'errors').value,null);
assert.equal(archive.metric(archive.series(all),'keeperErrors').value,16);
assert.equal(archive.metric(archive.series(all),'saves').value,144);
assert.equal(archive.metric(archive.series(all),'goals').value,92);
assert.equal(archive.metric(archive.series(all),'passes').value,3863);
assert.equal(archive.metric(archive.series(all),'assists').n,20);
assert.equal(archive.compare(archive.series(autumn),archive.series(spring),'assists','sum').delta,-7);
assert.equal(archive.compare(archive.series(autumn),archive.series(spring),'against','sum').good,true);
assert.equal(archive.compare([{v:{errors:0}}],[{v:{errors:2}}],'errors','sum').change,null);
assert.equal(archive.compare([{v:{errors:null}}],[{v:{errors:0}}],'errors','sum').delta,null);
assert.equal(spring.find(g=>g.m.source_match_no===4).v.points,3);
assert.equal(autumn[0].protocol.events.filter(e=>e[4]).length,1);
assert.equal(all.filter(g=>!g.protocol.goalsComplete).length,0);
assert.ok(all.every(g=>g.rows.filter(r=>r.pos!=='gk').every(r=>r.v.errors===null)));
const game=code=>all.find(g=>g.protocol.code===code);
assert.equal(all.flatMap(g=>g.rows).filter(r=>r.bench).length,2);
assert.equal(all.flatMap(g=>g.rows).filter(r=>!r.bench&&!r.pending).length,225);
for(const [code,pid] of [[15818,'p5'],[15828,'p1795098893944']]){
 assert.equal(archive.series([game(code)],pid).length,0);
 assert.equal(game(code).rows.find(r=>r.id===pid).bench,true);
}
assert.deepEqual(game(15532).protocol.events.filter(e=>e[0]===35).map(e=>e.slice(2,4)),[['goal','Джахонгир Назаров'],['missed_penalty','Роман Кожухов']]);
assert.equal(game(15532).protocol.events.filter(e=>e[1]===1&&e[2]==='goal').length,8);
assert.deepEqual(game(15509).protocol.events.filter(e=>e[1]===0&&e[0]===50).map(e=>e[2]),['ycard','ycard','rcard']);
const player=archive.series([game(15509)],'p8')[0];
assert.equal(player.v.yellow,2);assert.equal(player.v.red,1);
assert.equal(archive.series([game(15552)],'p2').length,1);
assert.equal(archive.series([game(15795)],'p1795098804547')[0].v.assists,0);
assert.equal(archive.metric(archive.series(all),'assists').value,67);
for(const id of new Set(all.flatMap(g=>g.rows.map(r=>r.id))))for(const mode of ['sum','avg','pct']){
const s=archive.screen(all,d.seasons,'autumn_2025','players',{profile:'compare',player:id,mode,a:'25',b:'spring_2026'});
assert.ok(!/NaN|Infinity|undefined/.test(JSON.stringify(s)));
}
console.log('PASS archive arithmetic, data coverage, GK, scoring, protocols and 60 player comparisons');
})();

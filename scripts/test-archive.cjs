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
assert.equal(all.flatMap(g=>g.rows).filter(r=>r.pending).length,2);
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
assert.equal(archive.metric(archive.series(all),'assists').n,19);
assert.equal(archive.compare(archive.series(autumn),archive.series(spring),'assists','sum').delta,null);
assert.equal(archive.compare(archive.series(autumn),archive.series(spring),'against','sum').good,true);
assert.equal(archive.compare([{v:{errors:0}}],[{v:{errors:2}}],'errors','sum').change,null);
assert.equal(archive.compare([{v:{errors:null}}],[{v:{errors:0}}],'errors','sum').delta,null);
assert.equal(spring.find(g=>g.m.source_match_no===4).v.points,3);
assert.equal(autumn[0].protocol.events.filter(e=>e[4]).length,1);
assert.equal(all.filter(g=>!g.protocol.goalsComplete).length,1);
assert.ok(all.every(g=>g.rows.filter(r=>r.pos!=='gk').every(r=>r.v.errors===null)));
for(const id of new Set(all.flatMap(g=>g.rows.map(r=>r.id))))for(const mode of ['sum','avg','pct']){
const s=archive.screen(all,d.seasons,'autumn_2025','analytics',{player:id,mode,a:'25',b:'spring_2026'});
assert.ok(!/NaN|Infinity|undefined/.test(JSON.stringify(s)));
}
console.log('PASS archive arithmetic, data coverage, GK, scoring, protocols and 60 player comparisons');
})();

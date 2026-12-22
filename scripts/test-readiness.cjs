const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join,dirname}=require('node:path');
const backup=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const autumn=backup.data.matches.filter(m=>m.season_id==='autumn_2026').sort((a,b)=>a.source_match_no-b.source_match_no);
assert.equal(autumn.length,11);
const dates=autumn.map(m=>Date.parse(m.match_date));
assert.ok(dates.every((d,i)=>Number.isFinite(d)&&(!i||d>dates[i-1])));
assert.deepEqual(autumn.slice(2,4).map(m=>m.opponent),['НЕО','ГУГА']);
const ids=new Set(autumn.map(m=>m.id));
for(const table of ['player_match_stats','match_team_stats']){
 const count=backup.data[table].filter(r=>ids.has(r.match_id)).reduce((n,r)=>n+r.shots_blocked,0);
 assert.equal(count,70,'Approved autumn total changed: '+table);
}
const html=fs.readFileSync(join(__dirname,'../index.html'),'utf8');
const archive=JSON.parse(html.match(/const \{keys,names,formats,rows\} = (\{.*\});/)[1]);
assert.equal(archive.rows.length,20);
assert.equal(archive.rows.flatMap(row=>row[4]).length,227);
const {publicPath}=require('./backup-images.cjs');
const files=new Set([...archive.rows.map(row=>publicPath(row[1],'team')),...Object.values(backup.images.crests),...Object.values(backup.images.portraits)]);
for(const rel of files){
 assert.ok(rel);
 const img=fs.readFileSync(join(dirname(process.argv[2]),'public-sfl',rel));
 assert.ok(img.length>100 && img.length<=262144);
}
console.log('PASS public archive, dates, blocked shots, images:',files.size);

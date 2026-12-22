const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../award-web.js'),'utf8');
const h=Function(src.slice(src.indexOf('function createHonours'),src.indexOf('function honoursAdmin'))+';return createHonours()')();
assert.equal(h.variants.length,8);
for(const v of h.variants){
 for(const n of [28,60,92]){
 const svg=h.badge(v,n);
 assert.ok(svg.includes(h.colors[v.place-1])&&svg.includes('viewBox=')&&!svg.includes('undefined'));
 }
 assert.ok(h.describe(v).title);
}
const p=h.variants.filter(r=>r.place===1);
assert.deepEqual(h.counts(p),[3,0,0,1]);
assert.deepEqual(h.counts([]),[0,0,0,0]);
assert.deepEqual(h.counts(h.variants),[3,2,2,1]);
assert.deepEqual(h.counts(h.variants.flatMap(v=>Array(50).fill(v))),[150,100,100,50]);
assert.ok(!/NPR|Баллов|Первых мест/.test(h.describe({...p[0],source:'owner_confirmed'}).detail));
assert.ok(h.describe({category:'players_player',place:1,firsts:0}).detail.includes('Первых мест 0'));
console.log('PASS honours · 8 designs, 3 sizes, count and missing values');

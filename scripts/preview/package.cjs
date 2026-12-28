'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]);
fs.mkdirSync(root);
const out=path.join(root,'bundle');
require('./build.cjs').build(out,'sb_publishable_fixture');
for(const f of ['server.cjs','function.cjs'])fs.copyFileSync(path.join(__dirname,f),path.join(root,f));
fs.writeFileSync(path.join(root,'index.js'),"exports.handler=require('./function.cjs').handler;\n");
for(const f of fs.readdirSync(out,{recursive:true})){
 const stat=fs.statSync(path.join(out,f));
 assert(stat.size<2300000);
 assert(!/public-v1|download|\.env|\.sql|google-services|\.apk/.test(f));
}

'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root='https://hb.bizmrg.com/st.sflspb.ru/';
function publicPath(url,kind){
 if(typeof url!=='string'||!url.startsWith(root))return '';
 const file=url.slice(root.length);
 return file.startsWith(kind+'/')&&/^(?:team\/\d+\/logo|player\/\d+\/photo)\/[a-f0-9]{8,}(?:_\d+x\d+)?\.(?:jpg|jpeg|png|webp)$/.test(file)?file:'';
}
async function collectImages(data,read){
 const crests=Object.create(null),portraits=Object.create(null);
 const players=new Set(data.players.map(row=>row.id));
 const matches=new Set(data.matches.map(row=>row.id));
 for(const row of await read()){
  if(!matches.has(row.id))continue;
  const media=row.source_payload?.sfl_media;
  const crest=publicPath(media?.crest,'team')||publicPath(row.source_payload?.sfl?.crest,'team');
  if(crest)crests[row.id]=crest;
  for(const [id,url] of Object.entries(media?.portraits||{})){
   const file=publicPath(url,'player');
   if(players.has(id)&&file)portraits[id]=file;
  }
 }
 if(players.has('sfl-player-8475'))portraits['sfl-player-8475']??='player/8475/photo/698f79d571400_200x200.jpg';
 return {crests,portraits};
}
async function mirror(images,dir){
 const files=[...new Set([...Object.values(images.crests),...Object.values(images.portraits)])];
 let count=0;
 // Always seed the approved photos and historic crests before refreshing live images.
 const shipped=Object.assign({},
  require('./public-sfl-fallback.json'),
  require('./public-sfl-fallback1.json'),
  require('./public-sfl-fallback2.json'),
  require('./public-sfl-fallback3.json'),
  require('./public-sfl-fallback4.json'),
  require('./public-sfl-fallback5.json'));
 for(const [rel,base64] of Object.entries(shipped)){
  if(publicPath(root+rel,rel.split('/')[0])!==rel)throw Error('Invalid public asset path');
  const bytes=Buffer.from(base64,'base64');
  if(!bytes.length||bytes.length>256*1024)throw Error('Invalid bundled image');
  const dest=path.join(dir,'public-sfl',rel);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,bytes);
 }
 const queue=files.slice(0,200);
 async function next(){
  while(queue.length){
   const file=queue.shift();
   try{
    const response=await fetch(root+file,{redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!response.ok)continue;
    const chunks=[];
    let size=0;
    for await(const part of response.body){
     size+=part.length;
     if(size>256*1024)throw Error('Image size');
     chunks.push(part);
    }
    const buf=Buffer.concat(chunks);
    const valid=file.endsWith('.png')?buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a':
     file.endsWith('.webp')?buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP':
     buf.subarray(0,3).toString('hex')==='ffd8ff';
    if(!valid)continue;
    const dest=path.join(dir,'public-sfl',file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,buf);
    count++;
   }catch{/* An unavailable photo must never block the statistics release. */}
  }
 }
 await Promise.all(Array.from({length:6},next));
 console.log('Public SFL images:',count,'of',files.length);
}
module.exports={collectImages,mirror,publicPath};

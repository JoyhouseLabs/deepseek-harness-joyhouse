import test from 'node:test';
import assert from 'node:assert/strict';
import {referencePage,referenceSearchUrl} from '../packages/joyhouse-dsh-creator/src/reference-query.ts';
const references=Array.from({length:23},(_,i)=>({id:String(i),identityId:'mine',title:`News ${i}`,content:i===0?'ＡＩ research Evidence':'Technology',url:i===1?'https://example.com/source':'',ownership:i%2?'own':'reference',created:'2026-11-16T00:00:00Z'}));
const defaults={identityId:'mine',query:'',filter:'all',sort:'newest',selected:['0','22'],page:1,pageSize:10};
test('reference paging searches content, URLs and normalized words within the current identity',()=>{
 const data=[...references,{...references[0],id:'foreign',identityId:'other',title:'Private research'}];
 const page=referencePage(data,defaults);assert.equal(page.total,23);assert.equal(page.pages,3);assert.equal(page.items.length,10);assert.equal(page.items[0].id,'22');
 assert.deepEqual(referencePage(data,{...defaults,query:'ai evidence'}).items.map(r=>r.id),['0']);
 assert.deepEqual(referencePage(data,{...defaults,query:'EXAMPLE.com'}).items.map(r=>r.id),['1']);
 assert.equal(referencePage(data,{...defaults,query:'Private'}).matched,0);assert.equal(references[0].id,'0');
});
test('filtering, selection across pages and deletion clamp to a valid page without losing references',()=>{
 assert.equal(referencePage(references,{...defaults,page:3}).items.length,3);
 assert.equal(referencePage(references.slice(0,20),{...defaults,page:3}).page,2);
 assert.deepEqual(referencePage(references,{...defaults,filter:'selected'}).items.map(r=>r.id),['22','0']);
 assert.equal(referencePage(references,{...defaults,filter:'own',page:10}).page,2);
 assert.equal(referencePage([],{...defaults,page:8}).page,1);
 assert.equal(referencePage(references,{...defaults,sort:'oldest'}).items[0].id,'0');
});
test('online search is an explicit, encoded public search URL, never a fetched local reference',()=>{
 const query='AI site:openai.com & news #2026';
 for(const engine of ['bing','google']){const url=new URL(referenceSearchUrl(query,engine));assert.equal(url.searchParams.get('q'),query);assert.equal(url.protocol,'https:');assert.equal(url.hash,'');}
 assert.equal(referenceSearchUrl('  ','bing'),'');
});

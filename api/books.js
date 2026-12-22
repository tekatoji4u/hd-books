import {put,get,list,del} from '@vercel/blob'
import {createHash} from 'node:crypto'
import {load} from 'cheerio'
const opts={access:'private',addRandomSuffix:false,allowOverwrite:true,cacheControlMaxAge:0}
async function read(k){let r=await get(k,{access:'private',useCache:false});return r?new Response(r.stream):null}
const bucket={
async put(k,v,m){await put(k,v,opts);if(m)await put('meta/'+k,JSON.stringify({...m.customMetadata,size:v.byteLength}),opts)},
async get(k){let r=await read(k);if(!r||!k.startsWith('owner/book/'))return r
let meta=await (await read('meta/'+k)).json()
return {body:r.body,arrayBuffer:()=>r.arrayBuffer(),size:meta.size,customMetadata:meta}},
async delete(k){await del(k.startsWith('owner/book/')?[k,'meta/'+k]:k)},
async list({prefix,cursor}){let r=await list({prefix:'meta/'+prefix,cursor,limit:50})
return {cursor:r.cursor,truncated:r.hasMore,objects:await Promise.all(r.blobs.map(async x=>{let m=await (await read(x.pathname)).json();return {key:x.pathname.slice(5),customMetadata:m,size:m.size,uploaded:x.uploadedAt}}))}}
}
export const config={api:{bodyParser:false}}
export default async function handler(request,res){
try{
let u=new URL(request.url,'https://'+request.headers.host)
u.searchParams.set('action',request.query.action||u.pathname.split('/').pop())
let req=new Request(u,{method:request.method,headers:request.headers,...(request.method==='POST'?{body:request,duplex:'half'}:{})})
let out=await api(req,{BUCKET:bucket})
res.statusCode=out.status;out.headers.forEach((v,k)=>res.setHeader(k,v))
if(out.body)for await(let chunk of out.body)res.write(chunk)
res.end()
}catch(e){console.error('HD Books',e.name,e.code);if(!res.headersSent)res.status(500).json({error:'Không hoàn thành được thao tác. Hãy kiểm tra kết nối.'});else res.end()}
}
const J=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}}),fail=(s)=>J({error:s},400)
const goog='https://script.google.com/macros/s/',wiki='https://vi.wikisource.org/w/api.php?',headers={'User-Agent':'HDBooks/1.0 (personal reader; https://github.com/tekatoji4u/HD-BOOKS)'}
const types={pdf:'application/pdf',epub:'application/epub+zip',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',rtf:'application/rtf'}
async function api(req,env){
const url=new URL(req.url),p='/'+url.searchParams.get('action'),q=url.searchParams.get('q')?.trim().slice(0,120)||'',user='owner'
if(req.method==='POST'&&(new URL(req.headers.get('origin')).host!==url.host||req.headers.get('x-books')!=='1'))return fail('Yêu cầu không hợp lệ')
const keyHash=v=>createHash('sha256').update(v).digest('hex')
const secret=process.env.HD_BOOKS_KEY
if(!secret)return fail('Chưa thiết lập khóa truy cập')
const token=keyHash('HD Books session '+secret)
if(p==='/login'&&req.method==='POST'&&keyHash((await req.json()).key)===keyHash(secret)){
let res=J({ok:true});res.headers.set('Set-Cookie','__Host-hd='+token+'; HttpOnly; Secure; Path=/; SameSite=Strict; Max-Age=2592000');return res}
if(p==='/logout'){let res=J({});res.headers.set('Set-Cookie','__Host-hd=; HttpOnly; Secure; Path=/; SameSite=Strict; Max-Age=0');return res}
if(!req.headers.get('cookie')?.split('; ').includes('__Host-hd='+token))return J({error:'Cần khóa truy cập HD Books.'},401)
const b=env.BUCKET,root=encodeURIComponent(user)+'/',prefix=root+'book/',config=root+'mail',getcfg=async()=>await (await b.get(config))?.json()||{}
if(p==='/search'){
if(!q)return J([])
if(url.searchParams.has('vi')){
let r=await fetch(wiki+new URLSearchParams({action:'query',list:'search',srsearch:q,srnamespace:'0',format:'json'}),{headers})
return J((await r.json()).query.search.map(x=>({title:x.title,author:'Wikisource',vi:true})))
}
let r=await fetch('https://gutendex.com/books/?copyright=false&search='+encodeURIComponent(q),{headers})
return J((await r.json()).results.filter(x=>x.formats['application/epub+zip']).map(x=>({title:x.title,author:x.authors.map(a=>a.name).join(', '),gid:x.id})))
}
if(p==='/list'){
let list=[],cursor
do{let res=await b.list({prefix,cursor,include:['customMetadata']});list.push(...res.objects.map(x=>({...x.customMetadata,id:x.key.slice(prefix.length),size:x.size,date:x.uploaded})));cursor=res.truncated?res.cursor:null}while(cursor)
let c=await getcfg();return J({list,to:c.to||'',ready:!!c.url})
}
let key=prefix+q
if(p==='/file'&&/^[a-f0-9-]{36}$/.test(q)){let o=await b.get(key);if(o)return new Response(o.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(o.customMetadata.title+'.'+o.customMetadata.ext),'Cache-Control':'no-store'}})}
if(req.method!=='POST')return fail('Không tìm thấy tệp.')
if(p==='/part'){
let k=url.searchParams.get('part')
if(!/^[a-f0-9-]{36}-[0-6]$/.test(k))return fail('Sai phần tệp')
await b.put('temp/'+k,await req.arrayBuffer());return J({ok:true})}
if(p==='/upload'||p==='/collect'){
let title=q.slice(0,95),ext=url.searchParams.get('ext'),author='Tệp cá nhân',data
if(p==='/collect'){
let x=await req.json()
if(Number.isSafeInteger(x.gid)&&x.gid>0){
let r=await fetch('https://www.gutenberg.org/ebooks/'+x.gid+'.epub3.images',{headers})
if(!r.ok||+r.headers.get('content-length')>20000000)return fail('Hãy tải EPUB từ trang nguồn rồi thêm tệp.')
data=await r.arrayBuffer();ext='epub';author=String(x.author).slice(0,95)
}else{
let r=await fetch(wiki+new URLSearchParams({action:'query',prop:'extracts',explaintext:'1',titles:title,redirects:'1',format:'json',formatversion:'2'}),{headers})
let body=(await r.json()).query?.pages?.[0]?.extract
if(!body?.trim()){
let rr=await fetch(wiki+new URLSearchParams({action:'parse',page:title,prop:'text',redirects:'1',format:'json',formatversion:'2'}),{headers})
let page=(await rr.json()).parse?.text
if(page){
const $=load(page);$('script,style,.mw-editsection').remove();$('br').replaceWith('\n');body=$('p,li,pre,h2,h3').toArray().map(e=>$(e).text()).join('\n')
}
}
if(!body?.trim())return fail('Trang chưa có văn bản. Hãy mở nguồn để lấy sách.')
data=new TextEncoder().encode(title+'\n\n'+body+'\n\nNguồn: Wikisource và các cộng tác viên, bản văn bản của một trang, CC BY-SA 4.0\nhttps://vi.wikisource.org/wiki/'+encodeURIComponent(title)+'\nhttps://creativecommons.org/licenses/by-sa/4.0/');ext='txt';author='Wikisource · 1 trang'
}
}else{if(+req.headers.get('content-length')>20000000)return fail('Tối đa 20 MB');let id=url.searchParams.get('batch')
if(id){
let count=Number(url.searchParams.get('count'))
if(!/^[a-f0-9-]{36}$/.test(id)||!Number.isInteger(count)||count<1||count>7)return fail('Sai tệp')
let keys=Array.from({length:count},(_,i)=>'temp/'+id+'-'+i)
data=Buffer.concat(await Promise.all(keys.map(async k=>Buffer.from(await (await b.get(k)).arrayBuffer()))))
await del(keys)
}else data=await req.arrayBuffer()}
if(!title||!Object.hasOwn(types,ext)||!data.byteLength||data.byteLength>20000000)return fail('Tệp trống, sai định dạng hoặc vượt 20 MB.')
let sig=new TextDecoder().decode(new Uint8Array(data).slice(0,5))
if((['epub','docx'].includes(ext)&&!sig.startsWith('PK'))||(ext==='pdf'&&!sig.startsWith('%PDF')))return fail('Không lấy được đúng định dạng. Hãy mở nguồn và tải tệp thủ công.')
await b.put(prefix+crypto.randomUUID(),data,{customMetadata:{title,author,ext}})
return J({ok:true})
}
if(p==='/setup'){
let {to}=await req.json()
if(!/^[a-z0-9._+-]+@kindle\.com$/i.test(to))return fail('Kiểm tra địa chỉ @kindle.com.')
let secret=crypto.randomUUID()+crypto.randomUUID()
await b.put(root+'pending',JSON.stringify({to,secret}))
return J({secret,to})
}
if(p==='/connect'){
let {link}=await req.json(),c=await (await b.get(root+'pending'))?.json()
if(!c||!link.startsWith(goog)||!/^[-_a-zA-Z0-9]+\/exec$/.test(link.slice(goog.length)))return fail('Tạo mã rồi dán đúng URL Google kết thúc bằng /exec.')
c.url=link
if(!await relay(c,{test:true}))return fail('Chưa kết nối. Kiểm tra mã mới nhất và quyền truy cập Anyone.')
await b.put(config,JSON.stringify(c));await b.delete(root+'pending');return J({ok:true})
}
if(p==='/disconnect'){await b.delete(config);await b.delete(root+'pending');return J({ok:true})}
if(!/^[a-f0-9-]{36}$/.test(q))return fail('Sai mã sách')
if(p==='/delete'){await b.delete(key);return J({ok:true})}
if(p==='/send'){
let c=await getcfg(),o=await b.get(key)
if(!c.url||!o||o.size>10000000)return fail('Kiểm tra cấu hình và giới hạn gửi 10 MB.')
let bytes=new Uint8Array(await o.arrayBuffer()),content=''
for(let i=0;i<bytes.length;i+=24576)content+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)))
let {title,ext}=o.customMetadata
if(!await relay(c,{title,ext,mime:types[ext],content}))return fail('Chưa xác nhận được. Kiểm tra Gmail trước khi gửi lại.')
return J({ok:true})
}
return fail('Không tìm thấy')
}
async function relay(c,d){
let r=await fetch(c.url,{method:'POST',redirect:'manual',body:JSON.stringify({...d,secret:c.secret})})
if(r.status===302&&r.headers.get('location')?.startsWith('https://script.googleusercontent.com/'))r=await fetch(r.headers.get('location'))
return r.ok&&(await r.text()).trim()==='OK'
}

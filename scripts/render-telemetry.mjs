import { readFile, writeFile, mkdir } from 'node:fs/promises';

const owner = process.env.GITHUB_REPOSITORY_OWNER || 'yusufdalbudak';
const token = process.env.GITHUB_TOKEN;
const args = process.argv.slice(2);
const snapshotPath = args[0];
const asOf = args[1] ? new Date(args[1] + 'T12:00:00Z') : new Date();
const esc = (v) => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const day = (d) => d.toISOString().slice(0,10);
const trim = (v,max=30) => v.length > max ? v.slice(0,max-1)+'…' : v;
async function publicRepos() {
  const repos=[];
  for (let page=1; ; page++) {
    const res=await fetch('https://api.github.com/users/'+encodeURIComponent(owner)+'/repos?type=owner&per_page=100&page='+page,{
      headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'profile-telemetry',...(token?{Authorization:'Bearer '+token}:{})}
    });
    if(!res.ok) throw new Error('GitHub public repositories API: HTTP '+res.status);
    const batch=await res.json();
    if(!Array.isArray(batch)) throw new Error('Unexpected API response');
    repos.push(...batch);
    if(batch.length<100) break;
  }
  return repos.filter(r=>r.private===false);
}

function render(repos) {
  if (!Array.isArray(repos) || !repos.length || repos.some(r=>r.private!==false || typeof r.name!=='string' || !Number.isFinite(r.stargazers_count) || !Number.isFinite(r.forks_count))) throw new Error('Invalid or non-public repository metadata');
  const counts=new Map();
  for(const r of repos) if(r.language) counts.set(r.language,(counts.get(r.language)||0)+1);
  const languages=[...counts].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
  const typed=languages.reduce((n,[,v])=>n+v,0);
  const top=languages.slice(0,5);
  if(languages.length>5) top.push(['Other',languages.slice(5).reduce((n,[,v])=>n+v,0)]);
  const projects=repos.filter(r=>r.name!==owner && !r.fork && !r.archived && r.pushed_at && !isNaN(Date.parse(r.pushed_at))).sort((a,b)=>b.pushed_at.localeCompare(a.pushed_at));
  const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(asOf.getUTCFullYear(),asOf.getUTCMonth()-11+i,1)));
  const values=months.map(d=>projects.filter(r=>r.pushed_at.slice(0,7)===d.toISOString().slice(0,7)).length);
  const maxVal=Math.max(1,...values);
  const totalStars=repos.reduce((n,r)=>n+r.stargazers_count,0);
  const totalForks=repos.reduce((n,r)=>n+r.forks_count,0);
  const kpis=[['PUBLIC REPOSITORIES',repos.length],['STARS RECEIVED',totalStars],['FORKS RECEIVED',totalForks],['PRIMARY LANGUAGES',languages.length]];
  const svg=[];
  const add=(s)=>svg.push(s);
  add('<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="540" viewBox="0 0 1120 540" role="img" aria-labelledby="title desc">');
  add('<title id="title">GitHub repository telemetry for '+esc(owner)+'</title><desc id="desc">Public repository counts, stars, forks, primary languages, recent repository pushes and the monthly distribution of latest push dates. Snapshot '+day(asOf)+' UTC. No private repository data.</desc>');
  add('<defs><clipPath id="plot"><rect x="594" y="253" width="472" height="137" rx="2"/></clipPath></defs>');
  add('<style>text{font-family:ui-monospace,SFMono-Regular,Consolas,Liberation Mono,monospace;fill:#d8e8df}.muted{fill:#8aa69b}.green{fill:#7ce2a3}.head{font-size:18px;font-weight:700}.tiny{font-size:13px}.label{font-size:13px;letter-spacing:1px}.value{font-size:43px;font-weight:700}.small{font-size:15px}.bar{transform-box:fill-box;transform-origin:left center;animation:grow 1.55s cubic-bezier(.2,.75,.3,1) both}.column{transform-box:fill-box;transform-origin:center bottom;animation:rise 1.4s cubic-bezier(.2,.75,.3,1) both}.scan{animation:sweep 7s linear infinite;opacity:.24}.cursor{animation:blink 1.6s step-end infinite}@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}@keyframes rise{from{transform:scaleY(0)}to{transform:scaleY(1)}}@keyframes sweep{from{transform:translateX(0)}to{transform:translateX(472px)}}@keyframes blink{50%{opacity:0}}@media(prefers-reduced-motion:reduce){.bar,.column,.scan,.cursor{animation:none}.scan{display:none}}</style>');
  add('<rect x="1" y="1" width="1118" height="538" rx="13" fill="#0b1314" stroke="#28433d" stroke-width="2"/>');
  add('<path d="M1 57H1119" stroke="#28433d" stroke-width="1"/>');
  add('<circle cx="27" cy="29" r="4" fill="#6fdd9c"/><circle cx="43" cy="29" r="4" fill="#375b50"/><circle cx="59" cy="29" r="4" fill="#375b50"/>');
  add('<text x="80" y="35" class="head green">~/'+esc(owner)+' / repository-telemetry</text>');
  add('<text x="1094" y="34" class="tiny muted" text-anchor="end">PUBLIC DATA · '+day(asOf)+' UTC</text>');
  kpis.forEach(([label,v],i)=>{const x=26+i*270;add('<rect x="'+x+'" y="76" width="258" height="103" rx="7" fill="#101e1d" stroke="#29403b"/>');add('<text x="'+(x+16)+'" y="102" class="label muted">'+label+'</text>');add('<text x="'+(x+16)+'" y="153" class="value green">'+v+'</text>');});
  add('<rect x="26" y="196" width="515" height="247" rx="7" fill="#0e1919" stroke="#29403b"/>');
  add('<text x="44" y="226" class="head">PRIMARY LANGUAGE MIX</text><text x="522" y="226" class="tiny muted" text-anchor="end">'+typed+' repos with language</text>');
  const palette=['#75e2a3','#5ecfba','#6facd9','#b9a0eb','#e3bd79','#738a84'];
  top.forEach(([name,n],i)=>{const y=250+i*29;const pc=typed?n/typed:0;const width=Math.max(0,260*pc);add('<text x="44" y="'+(y+13)+'" class="small">'+esc(name)+'</text><rect x="174" y="'+y+'" width="260" height="15" rx="3" fill="#21342f"/><rect class="bar" x="174" y="'+y+'" width="'+width.toFixed(1)+'" height="15" rx="3" fill="'+palette[i]+'" style="animation-delay:'+(i*.1)+'s"/><text x="522" y="'+(y+13)+'" class="tiny muted" text-anchor="end">'+n+' · '+Math.round(pc*100)+'%</text>');});
  add('<text x="44" y="431" class="tiny muted">Repository primary language, not source-code volume.</text>');
  add('<rect x="557" y="196" width="537" height="247" rx="7" fill="#0e1919" stroke="#29403b"/>');
  add('<text x="578" y="226" class="head">LATEST PUSH DISTRIBUTION</text>');
  add('<text x="578" y="247" class="tiny muted">Last 12 months · each repository counted once</text>');
  const start=594, step=39.3, base=392, height=120;
  [0,1,2,3].forEach(i=>{const y=base-i*40;add('<path d="M'+start+' '+y+'H1066" stroke="#263c35" stroke-dasharray="3 5"/>');});
  values.forEach((n,i)=>{const x=start+i*step+6;const h=n?Math.max(3,n/maxVal*height):0;add('<rect x="'+x.toFixed(1)+'" y="'+(base-h).toFixed(1)+'" width="24" height="'+h.toFixed(1)+'" rx="2" class="column" fill="#6fdda1" style="animation-delay:'+(i*.065)+'s"/>');if(n)add('<text x="'+(x+12).toFixed(1)+'" y="'+(base-h-5).toFixed(1)+'" text-anchor="middle" class="tiny green">'+n+'</text>');add('<text x="'+(x+12).toFixed(1)+'" y="411" text-anchor="middle" class="tiny muted">'+months[i].toLocaleString('en',{month:'short',timeZone:'UTC'})+'</text>');});
  add('<g clip-path="url(#plot)"><path class="scan" d="M594 252V392" stroke="#a0ffcb" stroke-width="2"/></g>');
  add('<text x="578" y="431" class="tiny muted">Original, non-archived repos · profile repo excluded.</text>');
  add('<rect x="26" y="460" width="1068" height="58" rx="7" fill="#101e1d" stroke="#29403b"/>');
  const latest=projects[0];
  add('<text x="44" y="484" class="label muted">LATEST REPOSITORY PUSH</text>');
  add('<text x="44" y="506" class="small green">&gt; '+esc(latest?trim(latest.name,58):'No data')+'</text>');
  if(latest) add('<text x="1075" y="496" class="small muted" text-anchor="end">'+esc(latest.language||'No primary language')+' · '+esc(latest.pushed_at.slice(0,10))+' UTC</text>');
  add('<rect x="1077" y="477" width="4" height="20" class="cursor" fill="#7ce2a3" transform="translate(8 0)"/>');
  add('</svg>');
  return svg.join('\n')+'\n';
}
const data=snapshotPath?JSON.parse(await readFile(snapshotPath,'utf8')):await publicRepos();
await mkdir('assets',{recursive:true});
const output=render(data);
await writeFile('assets/repository-telemetry.svg',output);
console.log('Rendered public repository telemetry from '+data.length+' repositories');

function renderMatrix(repos) {
  const items=repos.filter(r=>r.name!==owner && !r.fork && !r.archived).sort((a,b)=>(b.pushed_at||'').localeCompare(a.pushed_at||''));
  const cols=36, cell=28, rows=Math.max(1,Math.ceil(items.length/cols)), h=142+rows*cell;
  const s=['<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="'+h+'" viewBox="0 0 1120 '+h+'" role="img" aria-labelledby="mt md">','<title id="mt">Public repository signal matrix</title><desc id="md">Each cell represents one original, non-archived public repository, sorted by most recent push. Colour indicates days since its latest reported push. '+items.length+' repositories; snapshot '+day(asOf)+' UTC.</desc>','<style>text{font-family:ui-monospace,SFMono-Regular,Consolas,Liberation Mono,monospace;fill:#d8e8df}.m{fill:#8aa69b;font-size:14px}.t{fill:#7ce2a3;font-size:18px;font-weight:bold}.signal{animation:signal 1.2s ease-out both;transform-box:fill-box;transform-origin:center}@keyframes signal{from{opacity:.15;transform:scale(.65)}to{opacity:1;transform:scale(1)}}@media(prefers-reduced-motion:reduce){.signal{animation:none}}</style>','<rect x="1" y="1" width="1118" height="'+(h-2)+'" rx="13" fill="#0b1314" stroke="#28433d" stroke-width="2"/>','<text x="26" y="32" class="t">[ SIGNAL MATRIX ]</text><text x="1094" y="32" class="m" text-anchor="end">'+items.length+' original public repositories</text>','<text x="26" y="54" class="m">One cell per repository · ordered by most recent push</text>'];
  const colours=['#7ce2a3','#4fbb84','#2e7458','#243b36'];
  items.forEach((r,i)=>{const age=Math.max(0,(asOf-Date.parse(r.pushed_at))/86400000);const c=age<=30?0:age<=90?1:age<=365?2:3;
    const x=26+(i%cols)*29.5,y=72+Math.floor(i/cols)*cell;
    s.push('<rect x="'+x+'" y="'+y+'" width="24" height="21" rx="3" class="signal" fill="'+colours[c]+'" style="animation-delay:'+(Math.min(i,90)*.018).toFixed(3)+'s"><title>'+esc(r.name)+' · '+esc(r.pushed_at?r.pushed_at.slice(0,10):'Unknown push date')+'</title></rect>');
  });
  const legendY=93+rows*cell;
  ['0–30 days','31–90 days','91–365 days','365+ days'].forEach((label,i)=>{const x=26+i*214;s.push('<rect x="'+x+'" y="'+legendY+'" width="15" height="15" rx="2" fill="'+colours[i]+'"/><text x="'+(x+25)+'" y="'+(legendY+13)+'" class="m">'+label+'</text>')});
  s.push('<text x="1094" y="'+(legendY+13)+'" class="m" text-anchor="end">Age since latest push</text></svg>');
  return s.join('\n')+'\n';
}
await writeFile('assets/repository-signal.svg',renderMatrix(data));

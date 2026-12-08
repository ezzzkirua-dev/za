(() => {
  const API = '/api/admin';
  const $ = (s) => document.querySelector(s);
  const S = { admin:false, pw:'', content:{}, changes:{}, images:{}, timer:null, saving:false };

  const imgSrc = (v) => (/^assets\/img\/[a-z0-9_-]+\.jpg$/i.test(v) ? '/api/img?p='+encodeURIComponent(v) : v);
  const status = (msg, cls='') => { const el=$('#status'); el.textContent=msg; el.className=cls; };

  async function load(){
    try{
      let r = await fetch('/api/content',{cache:'no-store'});
      if(!r.ok) r = await fetch('content.json?'+Date.now());
      S.content = await r.json();
      document.querySelectorAll('[data-edit]').forEach(el=>{ const v=S.content[el.dataset.edit]; if(v!==undefined) el.textContent=v; });
      document.querySelectorAll('[data-img]').forEach(el=>{ const v=S.content[el.dataset.img]; if(v) el.src=imgSrc(v); });
    }catch(e){ /* le contenu par défaut du HTML reste affiché */ }
  }

  async function call(payload){
    const r = await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:S.pw,...payload})});
    let data={}; try{ data=await r.json(); }catch(e){}
    if(!r.ok) throw new Error(data.error || ('Erreur '+r.status));
    return data;
  }

  /* ---------- connexion ---------- */
  const dlg=$('#loginDlg');
  document.querySelectorAll('.adminBtn').forEach(b=>b.onclick=()=>{ dlg.hidden=false; $('#pw').value=''; $('#loginMsg').textContent=''; $('#pw').focus(); });
  $('#loginCancel').onclick=()=>{ dlg.hidden=true; };
  $('#loginForm').onsubmit=async(e)=>{
    e.preventDefault();
    S.pw=$('#pw').value;
    $('#loginMsg').textContent='Vérification…';
    try{ await call({action:'login'}); dlg.hidden=true; try{sessionStorage.setItem('fg_pw',S.pw);}catch(_){} enterAdmin(); }
    catch(err){ S.pw=''; $('#loginMsg').textContent = err.message.includes('Failed')||err.message.includes('404') ? 'Le serveur Netlify est introuvable. Le site doit être déployé sur Netlify.' : err.message; }
  };

  function enterAdmin(){
    S.admin=true; document.body.classList.add('admin'); $('#adminBar').hidden=false;
    document.querySelectorAll('[data-edit]').forEach(el=>{ el.contentEditable='plaintext-only'; if(el.contentEditable!=='plaintext-only') el.contentEditable='true'; });
    status('Connecté. Cliquez sur un texte ou une image.');
  }
  function leaveAdmin(){
    S.admin=false; S.pw=''; try{sessionStorage.removeItem('fg_pw');}catch(_){} document.body.classList.remove('admin'); $('#adminBar').hidden=true;
    document.querySelectorAll('[data-edit]').forEach(el=>el.removeAttribute('contenteditable'));
  }
  $('#logout').onclick=()=>{ if(Object.keys(S.changes).length && !confirm('Des changements ne sont pas enregistrés. Quitter quand même ?')) return; leaveAdmin(); };

  /* ---------- édition texte ---------- */
  document.addEventListener('input',(e)=>{
    const el=e.target.closest && e.target.closest('[data-edit]'); if(!S.admin||!el) return;
    S.changes[el.dataset.edit]=el.textContent; S.content[el.dataset.edit]=el.textContent; queueSave();
  });
  document.addEventListener('paste',(e)=>{
    if(!S.admin||!e.target.closest('[data-edit]')) return;
    e.preventDefault(); document.execCommand('insertText',false,(e.clipboardData||window.clipboardData).getData('text/plain'));
  });
  document.addEventListener('keydown',(e)=>{ if(S.admin && e.key==='Enter' && e.target.closest('[data-edit]')) e.preventDefault(); });

  /* ---------- édition image ---------- */
  let imgTarget=null;
  document.addEventListener('click',(e)=>{
    const im=e.target.closest && e.target.closest('[data-img]'); if(!S.admin||!im) return;
    e.preventDefault(); imgTarget=im; $('#fileIn').value=''; $('#fileIn').click();
  });
  $('#fileIn').onchange=async(e)=>{
    const f=e.target.files[0]; if(!f||!imgTarget) return;
    try{
      const dataUrl=await shrink(f,1600);
      const key=imgTarget.dataset.img;
      const path=`assets/img/${key.replace(/[^a-z0-9_-]/gi,'')}-${Date.now()}.jpg`;
      imgTarget.src=dataUrl;
      S.images[path]=dataUrl.split(',')[1];
      S.changes[key]=path; S.content[key]=path;
      queueSave();
    }catch(err){ status("Image illisible.",'err'); }
  };
  function shrink(file,max){
    return new Promise((ok,ko)=>{
      const url=URL.createObjectURL(file), im=new Image();
      im.onload=()=>{
        const k=Math.min(1,max/Math.max(im.width,im.height));
        const c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k);
        c.getContext('2d').drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg',0.82));
      };
      im.onerror=ko; im.src=url;
    });
  }

  /* ---------- enregistrement auto (GitHub via Netlify) ---------- */
  function queueSave(){ status('Modifié, enregistrement dans 3 s…'); clearTimeout(S.timer); S.timer=setTimeout(save,3000); }
  async function save(){
    clearTimeout(S.timer);
    if(S.saving){ S.timer=setTimeout(save,1500); return; }
    if(!Object.keys(S.changes).length) { status('Rien à enregistrer.'); return; }
    const sentChanges={...S.changes}, sentImages={...S.images};
    S.saving=true; status('Enregistrement sur GitHub…');
    try{
      const res=await call({action:'save',content:sentChanges,images:sentImages});
      Object.keys(sentChanges).forEach(k=>{ if(S.changes[k]===sentChanges[k]) delete S.changes[k]; });
      Object.keys(sentImages).forEach(k=>delete S.images[k]);
      const gh=res.github||{}; const ghTxt=gh.ok?'GitHub ✓':gh.skipped?'GitHub non configuré':'GitHub ✗ ('+gh.error+', réessayé au prochain enregistrement)';
      status('Netlify ✓ · '+ghTxt, gh.ok||gh.skipped?'ok':'err');
    }catch(err){ status(err.message,'err'); }
    S.saving=false;
  }
  $('#saveNow').onclick=save;
  window.addEventListener('beforeunload',(e)=>{ if(S.admin && Object.keys(S.changes).length){ e.preventDefault(); e.returnValue=''; } });

  /* ---------- export ZIP ---------- */
  function loadScript(src){ return new Promise((ok,ko)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=ko; document.head.appendChild(s); }); }
  $('#zipBtn').onclick=async()=>{
    status('Création du ZIP…');
    try{
      if(!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const zip=new JSZip();
      for(const f of ['index.html','grundlagen.html','kommando.html','archiv.html','taktik.html','style.css','nav.js','app.js','netlify.toml','README.md','package.json','netlify/lib/core.mjs','netlify/functions/admin.mjs','netlify/functions/content.mjs','netlify/functions/img.mjs']){
        try{ const r=await fetch(f+'?'+Date.now()); if(r.ok) zip.file(f,await r.text()); }catch(e){}
      }
      zip.file('content.json',JSON.stringify(S.content,null,2));
      const paths=new Set(Object.values(S.content).filter(v=>typeof v==='string'&&v.startsWith('assets/img/')));
      for(const p of paths){
        try{
          if(S.images[p]){ zip.file(p,S.images[p],{base64:true}); continue; }
          const r=await fetch(imgSrc(p)); if(r.ok) zip.file(p,await r.blob());
        }catch(e){}
      }
      const blob=await zip.generateAsync({type:'blob'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='feldgrau-site.zip'; a.click();
      status('ZIP téléchargé.','ok');
    }catch(err){ status('ZIP impossible : '+err.message,'err'); }
  };

  /* ---------- historique / restauration ---------- */
  const hd=$('#histDlg');
  $('#histBtn').onclick=async()=>{
    hd.hidden=false; const ul=$('#histList'); ul.textContent='Chargement…';
    try{
      const {versions}=await call({action:'history'}); ul.textContent='';
      if(!versions.length){ ul.textContent='Aucune version enregistrée pour le moment.'; return; }
      versions.forEach(v=>{
        const li=document.createElement('li'), d=new Date(v.ts).toLocaleString('fr-FR');
        const lab=document.createElement('span'); lab.textContent=d+' · '+(v.changed.slice(0,4).join(', ')||'—');
        const b=document.createElement('button'); b.className='btn small ghost'; b.textContent='Restaurer';
        b.onclick=async()=>{ if(!confirm('Restaurer la version du '+d+' ?')) return;
          try{ await call({action:'restore',ts:v.ts}); location.reload(); }catch(e){ lab.textContent=e.message; } };
        li.append(lab,b); ul.append(li);
      });
    }catch(e){ ul.textContent=e.message; }
  };
  $('#histClose').onclick=()=>{ hd.hidden=true; };

  /* garder le mode édition d'une page à l'autre, et enregistrer avant de changer de page */
  document.addEventListener('click',async(e)=>{
    const a=e.target.closest&&e.target.closest('a[href]'); if(!S.admin||!a) return;
    const h=a.getAttribute('href'); if(!/\.html(#|$)/.test(h)) return;
    if(Object.keys(S.changes).length){ e.preventDefault(); await save(); if(!Object.keys(S.changes).length) location.href=h; }
  });
  (async()=>{
    await load();
    let pw=null; try{pw=sessionStorage.getItem('fg_pw');}catch(_){}
    if(pw){ S.pw=pw; try{ await call({action:'login'}); enterAdmin(); }catch(_){ S.pw=''; try{sessionStorage.removeItem('fg_pw');}catch(__){} } }
  })();
})();

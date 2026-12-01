import {useEffect, useState, type FormEvent} from 'react';
import type {TopikTopic} from './TopikPage';

type Project = {id:string; name:string; status:string; is_hidden:boolean; category?:string};
const field = 'mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900';

export default function TopicCreateForm({onCancel,onCreated}:{onCancel:()=>void;onCreated:(topic:TopikTopic)=>void}) {
  const [projects,setProjects] = useState<Project[] | null>(null);
  const [isPrivate,setPrivate] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const response=await fetch('/api/projects',{signal:controller.signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.error || 'Gagal memuat project.');
      setProjects(data.projects.filter((p:Project)=>p.status==='open'));
    }
    setError('');
    load().catch(e=>{if(!controller.signal.aborted)setError(e.message)});
    return ()=>controller.abort();
  },[attempt]);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    const project=projects?.find(p=>p.id===data.get('project'));
    if(!project)return;
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/projects/'+encodeURIComponent(project.id)+'/topics',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({title:data.get('title'),description:data.get('description'),is_private:isPrivate,
          ...(isPrivate && data.get('password') ? {password:data.get('password')} : {})})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error || 'Gagal membuat topik.');
      const t=result.topic;
      onCreated({id:t.id,title:t.title,description:t.description,status:t.status,projectId:project.id,
        projectName:project.name,projectCategory:project.category || '',projectStatus:project.status,
        messageCount:0,lastActivity:null,lastMessage:null,unreadCount:0,canRead:true,isPrivate:t.is_private,isPinned:false});
    }catch(e){setError(e instanceof Error ? e.message : 'Gagal membuat topik.');setBusy(false);}
  }

  return <section className="flex-1 overflow-y-auto bg-white p-4 md:p-6" aria-labelledby="create-topic-title">
    <h2 id="create-topic-title" className="mb-5 text-lg font-bold">Buat Topik Diskusi</h2>
    <form className="max-w-2xl space-y-4" onSubmit={submit}>
      <label className="block">Judul topik<input autoFocus required minLength={4} maxLength={160} className={field} name="title"/></label>
      <label className="block">Keterangan topik<textarea required maxLength={1200} rows={5} className={field} name="description"/></label>
      <label className="block">Project<select required className={field} name="project" defaultValue=""><option value="">{projects===null?'Memuat project…':'Pilih project'}</option>
        {projects?.map(p=><option key={p.id} value={p.id}>{p.name}{p.is_hidden?' (Tersembunyi)':''}</option>)}</select></label>
      {projects?.length===0 && <p>Buat atau buka project terlebih dahulu untuk menambahkan topik.</p>}
      <label className="block">Akses topik<select className={field} value={isPrivate?'private':'public'} onChange={e=>setPrivate(e.target.value==='private')}><option value="public">Public</option><option value="private">Privat</option></select></label>
      {isPrivate && <label className="block">Password topik (opsional)<input type="password" autoComplete="new-password" name="password" minLength={8} maxLength={128} className={field}/><small>Kosongkan untuk membuat password otomatis.</small></label>}
      {error && <p role="alert" className="text-red-700">{error} {projects===null && <button type="button" onClick={()=>setAttempt(n=>n+1)}>Coba lagi</button>}</p>}
      <div className="flex gap-2"><button type="button" disabled={busy} className="rounded-md border px-4 py-2" onClick={onCancel}>Batal</button>
      <button disabled={busy || !projects?.length} className="rounded-md bg-[#d01f3c] px-4 py-2 text-white disabled:opacity-50">{busy?'Menyimpan…':'Buat Topik'}</button></div>
    </form>
  </section>;
}

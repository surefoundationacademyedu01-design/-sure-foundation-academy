import {useCallback,useEffect,useState} from 'react';
import {BookOpen,LogOut,RefreshCw,School,Users} from 'lucide-react';
import {supabase} from './lib/supabase';
export default function TeacherPortal({profile,onLogout}){
 const [assignments,setAssignments]=useState([]),[materials,setMaterials]=useState([]),[students,setStudents]=useState([]),[engagements,setEngagements]=useState([]),[appraisals,setAppraisals]=useState([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState(''),[drafts,setDrafts]=useState({}),[saving,setSaving]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setNotice('');
  const {data:a,error}=await supabase.from('teacher_class_subjects').select('*').eq('teacher_profile_id',profile.id);
  if(error){setNotice('Could not load your teaching assignments: '+error.message);setLoading(false);return}
  const assigned=a||[];setAssignments(assigned);
  if(!assigned.length){setMaterials([]);setStudents([]);setEngagements([]);setAppraisals([]);setLoading(false);return}
  const classIds=[...new Set(assigned.map(x=>x.class_id))];
  const [m,s,e,p]=await Promise.all([
   supabase.from('learning_materials').select('*').in('class_id',classIds),
   supabase.from('students').select('*').in('class_id',classIds).eq('status','Active'),
   supabase.from('lms_material_engagements').select('*'),
   supabase.from('lms_material_appraisals').select('*').eq('teacher_profile_id',profile.id)
  ]);
  if(m.error||s.error||e.error||p.error){setNotice('Some progress records could not be loaded. Ensure the new progress database migration has been run. '+[m.error,s.error,e.error,p.error].filter(Boolean).map(x=>x.message).join(' '))}
  setMaterials(m.data||[]);setStudents(s.data||[]);setEngagements(e.data||[]);setAppraisals(p.data||[]);
  const initial={};(p.data||[]).forEach(x=>initial[x.material_id+'_'+x.student_id]={progress_status:x.progress_status,comment:x.comment||''});setDrafts(initial);setLoading(false);
 },[profile.id]);
 useEffect(()=>{load()},[load]);
 async function saveAppraisal(material,student){
  const key=material.id+'_'+student.id,value=drafts[key]||{progress_status:'good',comment:''};setSaving(key);setNotice('');
  const {error}=await supabase.from('lms_material_appraisals').upsert({material_id:material.id,student_id:student.id,teacher_profile_id:profile.id,progress_status:value.progress_status,comment:value.comment,updated_at:new Date().toISOString()},{onConflict:'material_id,student_id,teacher_profile_id'});
  setSaving('');if(error){setNotice('Could not save appraisal: '+error.message);return}setNotice('Progress appraisal saved.');await load();
 }
 return <div className="layout"><aside className="sidebar"><div className="school-name-banner sidebar-school-banner"><span className="brandicon"><School/></span><h1><span>SURE FOUNDATION</span> <strong>ACADEMY</strong></h1><p>KNOWLEDGE IS POWER</p></div><p className="navcaption">TEACHER PORTAL</p><nav><div className="nav selected"><BookOpen size={18}/>Learning progress</div></nav><div className="sidefoot"><b>{profile.full_name||profile.email}</b><small>Teacher</small><button className="logout" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></aside>
 <main className="main"><header className="top"><div className="top-page-row"><div><div className="breadcrumbs"><b>Teacher Portal</b></div><h2>Learning progress</h2></div><div className="top-actions"><button className="refresh" onClick={load} disabled={loading}><RefreshCw size={17}/></button><button className="logout top-logout" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></div></header>
 <div className="content">{notice&&<div className="notice">{notice}<button onClick={()=>setNotice('')}>×</button></div>}{loading?<section className="panel">Loading class progress…</section>:!assignments.length?<section className="panel"><h3>No teaching assignments found</h3><p>Please ask the administrator to assign your class and subject.</p></section>:<><div className="stats"><div className="stat"><span><School size={20}/></span><div><small>Teaching assignments</small><b>{assignments.length}</b></div></div><div className="stat"><span><Users size={20}/></span><div><small>Active learners</small><b>{students.length}</b></div></div><div className="stat"><span><BookOpen size={20}/></span><div><small>Learning materials</small><b>{materials.length}</b></div></div></div>{materials.map(m=>{const relevant=students.filter(s=>assignments.some(a=>a.class_id===s.class_id&&a.subject_id===m.subject_id));return <section className="panel records" key={m.id}><div className="recordhead"><div><h3>{m.title}</h3><p>{m.topic||''} · {m.is_published?'Published':'Draft'}</p></div></div><div className="tablewrap"><table><thead><tr><th>Learner</th><th>Last opened</th><th>Open count</th><th>Completed</th><th>Teacher appraisal</th></tr></thead><tbody>{relevant.map(s=>{const e=engagements.find(x=>x.material_id===m.id&&x.student_id===s.id),key=m.id+'_'+s.id,d=drafts[key]||{progress_status:'good',comment:''};return <tr key={s.id}><td>{s.first_name} {s.last_name}<small>{s.admission_number}</small></td><td>{e?.last_opened_at?new Date(e.last_opened_at).toLocaleString():'Not opened'}</td><td>{e?.open_count||0}</td><td>{e?.completed_at?'Yes':'No'}</td><td><select value={d.progress_status} onChange={ev=>setDrafts(v=>({...v,[key]:{...d,progress_status:ev.target.value}}))}><option value="excellent">Excellent</option><option value="good">Good</option><option value="needs_support">Needs support</option></select><textarea rows="2" value={d.comment} onChange={ev=>setDrafts(v=>({...v,[key]:{...d,comment:ev.target.value}}))} placeholder="Teacher comment…"/><button className="primary" disabled={saving===key} onClick={()=>saveAppraisal(m,s)}>{saving===key?'Saving…':'Save appraisal'}</button></td></tr>})}{!relevant.length&&<tr><td colSpan="5">No learners in this class.</td></tr>}</tbody></table></div></section>})}</>}</div></main></div>;
}

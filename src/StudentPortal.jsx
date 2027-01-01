import {useCallback,useEffect,useState} from 'react';
import {BookOpen,ClipboardList,GraduationCap,LayoutDashboard,LogOut,RefreshCw,School,User,FileText,CalendarCheck} from 'lucide-react';
import {supabase} from './lib/supabase';

const sections=[['home','Overview',LayoutDashboard],['materials','Learning materials',BookOpen],['assignments','Assignments',ClipboardList],['quizzes','Quizzes',FileText],['results','My results',GraduationCap],['attendance','Attendance',CalendarCheck],['profile','My profile',User]];
const money=n=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(n||0));
const grade=n=>n>=70?'A':n>=60?'B':n>=50?'C':n>=45?'D':n>=40?'E':'F';

export default function StudentPortal({profile,onLogout}){
 const[section,setSection]=useState('home'),[student,setStudent]=useState(null),[photoUrl,setPhotoUrl]=useState(''),[schoolClass,setSchoolClass]=useState(null),[materials,setMaterials]=useState([]),[assignments,setAssignments]=useState([]),[submissions,setSubmissions]=useState([]),[quizzes,setQuizzes]=useState([]),[assessments,setAssessments]=useState([]),[scores,setScores]=useState([]),[attendance,setAttendance]=useState([]),[invoices,setInvoices]=useState([]),[subjects,setSubjects]=useState([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState(''),[reply,setReply]=useState({}),[saving,setSaving]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setNotice('');
  const{data:s,error}=await supabase.from('students').select('*').eq('profile_id',profile.id).maybeSingle();
  if(error||!s){setNotice(error?'Could not load your student record: '+error.message:'No student record is linked to this login. Please contact the school administrator.');setLoading(false);return}
  setStudent(s);
  setPhotoUrl('');
  if(s.passport_photo_path){const{data:photo}=await supabase.storage.from('student-passports').createSignedUrl(s.passport_photo_path,3600);setPhotoUrl(photo?.signedUrl||'')}
  const results=await Promise.all([
   supabase.from('classes').select('*').eq('id',s.class_id).maybeSingle(),
   supabase.from('learning_materials').select('*').eq('class_id',s.class_id).eq('is_published',true).order('created_at',{ascending:false}),
   supabase.from('lms_assignments').select('*').eq('class_id',s.class_id).eq('is_published',true).order('created_at',{ascending:false}),
   supabase.from('lms_assignment_submissions').select('*').eq('student_id',s.id),
   supabase.from('lms_quizzes').select('*').eq('class_id',s.class_id).eq('is_published',true).order('created_at',{ascending:false}),
   supabase.from('assessments').select('*').eq('class_id',s.class_id).order('academic_year',{ascending:false}),
   supabase.from('scores').select('*').eq('student_id',s.id),
   supabase.from('attendance').select('*').eq('student_id',s.id).order('attendance_date',{ascending:false}).limit(100),
   supabase.from('invoices').select('*').eq('student_id',s.id).order('created_at',{ascending:false}),
   supabase.from('subjects').select('*')
  ]);
  const names=['class','materials','assignments','submissions','quizzes','assessments','scores','attendance','invoices','subjects'];
  const vals=results.map(x=>x.data||[]);
  const next=Object.fromEntries(names.map((n,i)=>[n,vals[i]]));
  setSchoolClass(next.class);setMaterials(next.materials);setAssignments(next.assignments);setSubmissions(next.submissions);setQuizzes(next.quizzes);setAssessments(next.assessments);setScores(next.scores);setAttendance(next.attendance);setInvoices(next.invoices);setSubjects(next.subjects);
  setLoading(false);
 },[profile.id]);
 useEffect(()=>{load()},[load]);
 const name=[student?.first_name,student?.middle_name,student?.last_name].filter(Boolean).join(' ')||profile.full_name||'Student';
 const subjectName=id=>subjects.find(x=>x.id===id)?.name||'Subject';
 const submissionFor=id=>submissions.find(x=>x.assignment_id===id);
 async function openMaterial(m){
  if(m.content){setNotice(m.title+'\n\n'+m.content);return}
  if(m.file_path){const{data,error}=await supabase.storage.from('lms-materials').createSignedUrl(m.file_path,3600);if(error){setNotice('Could not open this file: '+error.message);return}window.open(data.signedUrl,'_blank','noopener,noreferrer')}
 }
 async function submitAssignment(a){
  const response=(reply[a.id]||'').trim();if(!response){setNotice('Please enter your assignment response first.');return}
  setSaving(a.id);setNotice('');
  const existing=submissionFor(a.id);
  const query=existing
   ?supabase.from('lms_assignment_submissions').update({response_text:response,submitted_at:new Date().toISOString()}).eq('id',existing.id)
   :supabase.from('lms_assignment_submissions').insert({assignment_id:a.id,student_id:student.id,response_text:response});
  const{error}=await query;setSaving('');
  if(error){setNotice('Could not submit assignment: '+error.message);return}
  setNotice('Your assignment response has been submitted.');await load();
 }
 const resultRows=assessments.map(a=>{const score=scores.find(x=>x.assessment_id===a.id);return{...a,score,subject:subjectName(a.subject_id),total:score?Number(score.first_ca||0)+Number(score.second_ca||0)+Number(score.examination||0):null}});
 const present=attendance.filter(x=>x.status==='Present'||x.status==='Late').length;
 return <div className="layout">
  <aside className="sidebar"><div className="school-name-banner sidebar-school-banner"><span className="brandicon"><School/></span><h1><span>SURE FOUNDATION</span> <strong>ACADEMY</strong></h1><p>KNOWLEDGE IS POWER</p></div><p className="navcaption">STUDENT PORTAL</p><nav>{sections.map(([id,label,Icon])=><button key={id} className={'nav '+(section===id?'selected':'')} onClick={()=>{setSection(id);setNotice('')}}><Icon size={18}/>{label}</button>)}</nav><div className="sidefoot"><b>{name}</b><small>{student?.admission_number||'Student'}</small><button className="logout" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></aside>
  <main className="main"><header className="top"><div className="top-page-row"><div><div className="breadcrumbs"><button onClick={()=>setSection('home')}>Student Portal</button><span>›</span><b>{sections.find(x=>x[0]===section)?.[1]}</b></div><h2>{sections.find(x=>x[0]===section)?.[1]}</h2></div><div className="top-actions"><button className="refresh" onClick={load} disabled={loading}><RefreshCw size={17}/></button><button className="logout top-logout" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></div></header>
   <div className="content">{notice&&<div className="notice" style={{whiteSpace:'pre-wrap'}}>{notice}<button onClick={()=>setNotice('')}>×</button></div>}{loading?<section className="panel"><p>Loading your school information…</p></section>:!student?<section className="panel"><h3>Student account not linked</h3><p>{notice||'Please contact the school administrator.'}</p></section>:<>
   {section==='home'&&<><div className="welcome"><h1>Welcome, {name} 👋</h1><p>Here is your learning space at Sure Foundation Academy.</p></div><div className="stats"><div className="stat"><span><BookOpen size={20}/></span><div><small>Learning materials</small><b>{materials.length}</b></div></div><div className="stat"><span><ClipboardList size={20}/></span><div><small>Assignments</small><b>{assignments.length}</b></div></div><div className="stat"><span><FileText size={20}/></span><div><small>Available quizzes</small><b>{quizzes.length}</b></div></div><div className="stat"><span><CalendarCheck size={20}/></span><div><small>Attendance records</small><b>{attendance.length}</b></div></div></div><div className="panels"><section className="panel"><h3>My class</h3><p><b>{schoolClass?.name||'Class not assigned'}</b></p><p>{schoolClass?.level||''} · {schoolClass?.academic_year||'2027/2028'}</p><p>Admission number: {student.admission_number}</p></section><section className="panel"><h3>Learning at a glance</h3><p>Open your learning materials, complete assignments and check your academic results using the menu.</p></section></div></>}
   {section==='materials'&&<section className="panel records"><div className="recordhead"><div><h3>Published learning materials</h3><p>{materials.length} resource(s) for your class</p></div></div>{materials.length?materials.map(m=><article className="panel" key={m.id}><h3>{m.title}</h3><p>{subjectName(m.subject_id)} · {m.topic}</p><p>{m.material_type.replaceAll('_',' ')} · {m.source_type==='ai_generated'?'AI-generated':'Teacher uploaded'}</p><button className="primary" onClick={()=>openMaterial(m)}>{m.content?'Read lesson':'Open resource'}</button></article>):<p className="empty">No published learning materials are available for your class yet.</p>}</section>}
   {section==='assignments'&&<section className="panel records"><h3>My assignments</h3>{assignments.length?assignments.map(a=>{const sub=submissionFor(a.id);return <article className="panel" key={a.id}><h3>{a.title}</h3><p>{subjectName(a.subject_id)} · {a.due_at?'Due '+new Date(a.due_at).toLocaleString():'No due date'}</p><p>{a.instructions}</p>{sub?.marks_awarded!==null&&sub?.marks_awarded!==undefined?<p><b>Marks:</b> {sub.marks_awarded} / {a.total_marks} · {sub.teacher_feedback||'No teacher feedback yet.'}</p>:null}<label>Your response<textarea rows="4" value={reply[a.id]??sub?.response_text??''} onChange={e=>setReply(v=>({...v,[a.id]:e.target.value}))} placeholder="Type your assignment answer here…"/></label><button className="primary" disabled={saving===a.id||sub?.graded_at} onClick={()=>submitAssignment(a)}>{saving===a.id?'Submitting…':sub?'Update submission':'Submit assignment'}</button></article>}) :<p className="empty">No assignments have been published for your class.</p>}</section>}
   {section==='quizzes'&&<section className="panel records"><h3>Available quizzes</h3>{quizzes.length?quizzes.map(q=><article className="panel" key={q.id}><h3>{q.title}</h3><p>{subjectName(q.subject_id)} · {q.duration_minutes?q.duration_minutes+' minutes':'No time limit'}</p><p>{q.instructions||'Follow your teacher’s instructions.'}</p><p className="hint">Quiz-taking will be enabled in the next LMS stage. Your quiz list is already class-specific.</p></article>):<p className="empty">No quizzes have been published for your class yet.</p>}</section>}
   {section==='results'&&<section className="panel records"><h3>My academic results</h3><div className="tablewrap"><table><thead><tr><th>Term</th><th>Academic year</th><th>Subject</th><th>First CA</th><th>Second CA</th><th>Exam</th><th>Total</th><th>Grade</th></tr></thead><tbody>{resultRows.map(r=><tr key={r.id}><td>{r.term}</td><td>{r.academic_year}</td><td>{r.subject}</td><td>{r.score?.first_ca??'—'}</td><td>{r.score?.second_ca??'—'}</td><td>{r.score?.examination??'—'}</td><td>{r.total??'—'}</td><td>{r.total===null?'—':grade(r.total)}</td></tr>)}{!resultRows.length&&<tr><td colSpan="8" className="empty">No results have been released yet.</td></tr>}</tbody></table></div></section>}
   {section==='attendance'&&<section className="panel records"><h3>My attendance</h3><p>{present} present or late record(s) out of {attendance.length} recorded days.</p><div className="tablewrap"><table><thead><tr><th>Date</th><th>Status</th></tr></thead><tbody>{attendance.map(a=><tr key={a.id}><td>{a.attendance_date}</td><td>{a.status}</td></tr>)}{!attendance.length&&<tr><td colSpan="2" className="empty">No attendance records yet.</td></tr>}</tbody></table></div></section>}
   {section==='profile'&&<section className="panel"><h3>My student profile</h3><div className="profile-layout">{photoUrl?<img className="profile-photo" src={photoUrl} alt="Student passport photograph"/>:<div className="profile-photo placeholder-photo"><User size={30}/><span>No passport photograph</span></div>}<div className="profile-details"><p><b>Full name:</b> {name}</p><p><b>Admission number:</b> {student.admission_number}</p><p><b>Class:</b> {schoolClass?.name||'Not assigned'}</p><p><b>School section:</b> {schoolClass?.level||'—'}</p><p><b>Academic year:</b> {schoolClass?.academic_year||'2027/2028'}</p><p><b>Gender:</b> {student.gender||'—'}</p><p><b>Date of birth:</b> {student.date_of_birth||'—'}</p><p><b>Account:</b> Active</p></div></div></section>}
   </>}</div></main></div>;
}

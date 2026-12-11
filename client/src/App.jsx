import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { StaffApp, PatientApp } from './RoleApps.jsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import {
  Activity, CalendarDays, ClipboardCheck, HeartPulse, LayoutDashboard, Menu,
  Pill, Search, ShieldCheck, Stethoscope, UserRound, Bell, LogOut, Users, Tent,
  ArrowRight, MapPin, Clock3
} from 'lucide-react';

const API = 'http://localhost:5000/api';

function apiFor(session) {
  return axios.create({
    baseURL: API,
    headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {}
  });
}

const statusOptions = ['', 'pending', 'confirmed', 'completed', 'cancelled'];

function Table({ headers, rows, empty = 'No records found.' }) {
  if (!rows?.length) return <div className="empty-state">{empty}</div>;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr>{headers.map(header => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell ?? '-'}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);
  const [registration, setRegistration] = useState({ full_name:'', phone:'', date_of_birth:'', gender:'', address:'', email:'', password:'' });
  const [registrationMessage, setRegistrationMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await axios.post(`${API}/auth/login`, { email: email.trim(), password });
      onLogin(response.data);
    } catch (reason) {
      setError(reason.response?.data?.message || 'Unable to log in');
    } finally {
      setLoading(false);
    }
  }

  function useAccount(accountEmail) {
    setEmail(accountEmail);
    setPassword('password123');
  }

  async function registerPatient(event) {
    event.preventDefault();
    setError('');
    setRegistrationMessage('');
    setLoading(true);
    try {
      await axios.post(`${API}/auth/register`, registration);
      setEmail(registration.email);
      setPassword(registration.password);
      setRegistrationMessage('Patient account created. Sign in to continue.');
      setShowRegistration(false);
    } catch (reason) {
      setError(reason.response?.data?.message || 'Unable to create patient account');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-experience">
        <div className="login-story">
          <div className="story-brand"><span>+</span><b>Health Camp</b></div>
          <div className="story-copy">
            <p className="story-kicker">Community care, coordinated</p>
            <h1>Every patient move.<br/>One clear view.</h1>
            <p>Camp operations, clinical care, appointments and community health records in one connected workspace.</p>
          </div>
          <div className="story-metrics">
            <div><strong>4</strong><span>Care roles</span></div>
            <div><strong>Live</strong><span>Camp queue</span></div>
            <div><strong>360°</strong><span>Patient view</span></div>
          </div>
        </div>
        <section className="login-card">
          <div className="login-heading"><div><p>Secure workspace</p><h1>Welcome back</h1></div><div className="login-mark">+</div></div>
          <form onSubmit={submit}>
          <label>Email address
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} required />
          </label>
          <label>Password
            <input type="password" value={password} onChange={event => setPassword(event.target.value)} required />
          </label>
          {error && <div className="form-error">{error}</div>}
          {registrationMessage && <div className="form-success">{registrationMessage}</div>}
          <button className="primary-button" disabled={loading}><span>{loading ? 'Signing in...' : 'Enter workspace'}</span>{loading ? <Activity size={18}/> : <ArrowRight size={18}/>}</button>
        </form>
        <button className="create-account-link" type="button" onClick={() => { setShowRegistration(value => !value); setError(''); }}>Create patient account</button>
        {showRegistration && <form className="registration-form" onSubmit={registerPatient}>
          <div className="registration-grid">
            <input required placeholder="Full name" value={registration.full_name} onChange={event => setRegistration({...registration,full_name:event.target.value})}/>
            <input required type="email" placeholder="Email" value={registration.email} onChange={event => setRegistration({...registration,email:event.target.value})}/>
            <input placeholder="Phone" value={registration.phone} onChange={event => setRegistration({...registration,phone:event.target.value})}/>
            <input required type="password" minLength="8" placeholder="New password" value={registration.password} onChange={event => setRegistration({...registration,password:event.target.value})}/>
            <input type="date" value={registration.date_of_birth} onChange={event => setRegistration({...registration,date_of_birth:event.target.value})}/>
            <select value={registration.gender} onChange={event => setRegistration({...registration,gender:event.target.value})}><option value="">Gender</option><option>Female</option><option>Male</option><option>Other</option></select>
            <input className="registration-full" placeholder="Address" value={registration.address} onChange={event => setRegistration({...registration,address:event.target.value})}/>
          </div>
          <button className="secondary-button" disabled={loading}>Create account</button>
        </form>}
        <div className="demo-accounts">
          <strong>Demo accounts</strong>
          <button type="button" onClick={() => useAccount('admin@example.com')}>Admin</button>
          <button type="button" onClick={() => useAccount('staff1@example.com')}>Camp Staff</button>
          <button type="button" onClick={() => useAccount('doctor1@example.com')}>Doctor</button>
          <button type="button" onClick={() => useAccount('patient1@example.com')}>Patient</button>
          <small>Password: password123</small>
        </div>
        </section>
      </section>
    </main>
  );
}

function Shell({ session, title, items, active, setActive, children }) {
  const [collapsed, setCollapsed] = useState(false);
  function logout() {
    localStorage.removeItem('healthCampSession');
    window.location.reload();
  }
  const roleLabel = session.user.role === 'camp_staff' ? 'Camp operations' : session.user.role;
  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand"><span>+</span><b>Health Camp</b></div>
        <button className="collapse-button" type="button" onClick={() => setCollapsed(value => !value)} aria-label="Toggle navigation"><Menu size={14}/></button>
        <nav>{items.map((item, index) => {
          const iconMap = { dashboard: LayoutDashboard, profile: UserRound, camps: Tent, appointments: CalendarDays, records: HeartPulse, consultation: Stethoscope, availability: Clock3, register: UserRound, vitals: Activity, queue: ClipboardCheck, inventory: Pill, analytics: LayoutDashboard, history: HeartPulse };
          const Icon = iconMap[item.name] || LayoutDashboard;
          return <button key={item.name} className={active === item.name ? 'active' : ''} onClick={() => setActive(item.name)}>
            <span className="nav-index"><Icon size={17}/></span><span className="nav-label">{item.label}</span>
          </button>;
        })}</nav>
        <div className="sidebar-account"><div className="avatar small-avatar">{session.user.name?.[0]?.toUpper?.() || 'U'}</div><div><strong>{session.user.name}</strong><span>{roleLabel}</span></div></div>
        <button className="logout-button" onClick={logout}><LogOut size={16}/><b>Sign out</b></button>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <div className="topbar-title"><p>Live operations · Camp 01</p><h1>{title}</h1></div>
          <div className="topbar-actions">
            <label className="global-search"><Search size={15}/><input aria-label="Search" placeholder="Search patients, camps..." /></label>
            <div className="camp-status"><i></i><span>Camp live</span></div>
            <button className="notification-button" type="button" aria-label="Notifications"><Bell size={17}/><span>•</span></button>
          </div>
        </header>
        <section className="content">{children}</section>
      </main>
    </div>
  );
}

function Stat({ label, value }) {
  return <article className="stat-card"><span>{label}</span><strong>{value ?? 0}</strong></article>;
}

function DoctorDashboard({ api, session }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/doctor/me/dashboard').then(response => setData(response.data)).catch(reason => setError(reason.response?.data?.message || 'Unable to load dashboard'));
  }, [api]);
  if (error) return <div className="form-error">{error}</div>;
  if (!data) return <div className="loading-state">Loading dashboard...</div>;
  return (
    <>
      <div className="stats-grid">
        <Stat label="Total appointments" value={data.counts.total_appointments} />
        <Stat label="Today's appointments" value={data.counts.today_appointments} />
        <Stat label="Pending consultations" value={data.counts.pending_consultations} />
        <Stat label="Completed" value={data.counts.completed_consultations} />
      </div>
      <div className="grid-two">
        <article className="panel"><h2>Recent appointments</h2><Table headers={['Patient','Date','Time','Status']} rows={data.recentAppointments.map(row => [row.patient_name, row.appointment_date?.slice(0,10), row.appointment_time, row.status])} /></article>
        <article className="panel"><h2>Assigned camps</h2><Table headers={['Camp','Location','Status']} rows={data.camps.map(row => [row.camp_name, row.location, row.status])} /></article>
      </div>
    </>
  );
}

function DoctorProfile({ api }) {
  const [form, setForm] = useState({ full_name:'', phone:'', specialization:'', qualification:'' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    api.get('/doctor/me/profile').then(response => setForm({
      full_name: response.data.doctor.full_name || '', phone: response.data.doctor.phone || '',
      specialization: response.data.doctor.specialization || '', qualification: response.data.doctor.qualification || ''
    })).catch(reason => setError(reason.response?.data?.message || 'Unable to load profile'));
  }, [api]);
  async function submit(event) {
    event.preventDefault();
    setError(''); setMessage('');
    try {
      await api.put('/doctor/me/profile', form);
      setMessage('Profile updated successfully');
    } catch (reason) { setError(reason.response?.data?.message || 'Unable to update profile'); }
  }
  return <article className="panel form-panel"><h2>My profile</h2>{error && <div className="form-error">{error}</div>}<form onSubmit={submit}>
    <label>Full name<input required value={form.full_name} onChange={event => setForm({...form, full_name:event.target.value})} /></label>
    <label>Phone number<input value={form.phone} onChange={event => setForm({...form, phone:event.target.value})} /></label>
    <label>Specialization<input required value={form.specialization} onChange={event => setForm({...form, specialization:event.target.value})} /></label>
    <label>Qualification<input value={form.qualification} onChange={event => setForm({...form, qualification:event.target.value})} /></label>
    {message && <div className="form-success">{message}</div>}<button className="primary-button">Save profile</button>
  </form></article>;
}

function DoctorCamps({ api }) {
  const [camps, setCamps] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/doctor/me/camps').then(response => setCamps(response.data.camps)).catch(reason => setError(reason.response?.data?.message || 'Unable to load camps')); }, [api]);
  return <><article className="panel"><h2>Upcoming camps</h2>{error && <div className="form-error">{error}</div>}<Table headers={['Camp','Location','Date','Time','Department','Status']} rows={camps.filter(row => row.status !== 'completed').map(row => [row.camp_name,row.location,row.start_datetime?.slice(0,10),row.start_datetime?.slice(11,16),row.department_name || '-',row.status])} /></article>
  <article className="panel"><h2>Completed camps</h2><Table headers={['Camp','Location','Date','Department']} rows={camps.filter(row => row.status === 'completed').map(row => [row.camp_name,row.location,row.start_datetime?.slice(0,10),row.department_name || '-'])} /></article></>;
}

function DoctorAppointments({ api }) {
  const [appointments, setAppointments] = useState([]);
  const [date, setDate] = useState('');
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load() {
    setError('');
    try { const response = await api.get('/doctor/me/appointments', { params: { date: date || undefined, status: status || undefined } }); setAppointments(response.data.appointments); }
    catch (reason) { setError(reason.response?.data?.message || 'Unable to load appointments'); }
  }
  useEffect(() => { load(); }, []);
  async function complete(id) {
    if (!confirm('Mark this appointment completed?')) return;
    try { await api.put(`/doctor/me/appointments/${id}/complete`); setMessage('Appointment completed'); load(); }
    catch (reason) { setError(reason.response?.data?.message || 'Unable to complete appointment'); }
  }
  return <article className="panel"><div className="panel-heading"><h2>Appointments</h2><div className="filter-row"><input type="date" value={date} onChange={event => setDate(event.target.value)} /><select value={status} onChange={event => setStatus(event.target.value)}>{statusOptions.map(option => <option value={option} key={option || 'all'}>{option || 'All statuses'}</option>)}</select><button className="secondary-button" onClick={load}>Filter</button></div></div>
    {message && <div className="form-success">{message}</div>} {error && <div className="form-error">{error}</div>}
    <Table headers={['Patient','Date','Time','Token','Department','Status','Action']} rows={appointments.map(row => [row.patient_name,row.appointment_date?.slice(0,10),row.appointment_time,row.token_number,row.department_name || '-',row.status,row.status === 'completed' || row.status === 'cancelled' ? '-' : <button className="small-button" onClick={() => complete(row.appointment_id)}>Complete</button>])} /></article>;
}

function DoctorRecords({ api }) {
  const [patientId, setPatientId] = useState('');
  const [patient, setPatient] = useState(null);
  const [consultations, setConsultations] = useState([]);
  const [error, setError] = useState('');
  async function load(event) {
    event?.preventDefault(); setError(''); setPatient(null); setConsultations([]);
    if (!patientId.trim()) return setError('Enter a patient ID');
    try { const response = await api.get(`/doctor/me/records/${patientId.trim()}`); setPatient(response.data.patient); setConsultations(response.data.consultations); }
    catch (reason) { setError(reason.response?.data?.message || 'Unable to load patient records'); }
  }
  return <><article className="panel"><h2>Patient medical records</h2><form className="inline-form" onSubmit={load}><input type="number" min="1" placeholder="Patient ID" value={patientId} onChange={event => setPatientId(event.target.value)} /><button className="primary-button">View records</button></form>{error && <div className="form-error">{error}</div>}{patient && <div className="patient-summary"><strong>{patient.full_name}</strong><span>{patient.email}</span><span>{patient.phone || '-'}</span><span>{patient.gender || '-'}</span></div>}</article>
  {consultations.length > 0 && <article className="panel"><h2>Consultation history</h2>{consultations.map((row,index) => <div className="record-card" key={index}><b>{row.consultation_date?.slice(0,10)}</b><span>Diagnosis: {row.diagnosis || '-'}</span><span>Treatment: {row.treatment_notes || '-'}</span><span>Medicine: {row.medicine_name || '-'}</span></div>)}</article>}</>;
}

function ConsultationAndPrescription({ api }) {
  const [consultForm, setConsultForm] = useState({ appointment_id:'', symptoms:'', observations:'', diagnosis:'', treatment_notes:'', follow_up_date:'' });
  const [consultationId, setConsultationId] = useState('');
  const [medicines, setMedicines] = useState([]);
  const [medicineRows, setMedicineRows] = useState([{ medicine_id:'', dosage:'', frequency:'', duration:'', quantity:'', instructions:'' }]);
  const [message, setMessage] = useState(''); const [error, setError] = useState('');
  useEffect(() => { api.get('/doctor/me/medicines').then(response => setMedicines(response.data.medicines)).catch(() => {}); }, [api]);
  async function saveConsultation(event) {
    event.preventDefault(); setError(''); setMessage('');
    try { const response = await api.post('/doctor/me/consultation', consultForm); setConsultationId(String(response.data.consultation.consultation_id)); setMessage('Consultation saved'); }
    catch (reason) { setError(reason.response?.data?.message || 'Unable to save consultation'); }
  }
  async function savePrescription(event) {
    event.preventDefault(); setError(''); setMessage('');
    try { await api.post('/doctor/me/prescription', { consultation_id:consultationId, notes:'', medicines:medicineRows }); setMessage('Prescription saved'); }
    catch (reason) { setError(reason.response?.data?.message || 'Unable to save prescription'); }
  }
  function updateMedicine(index, field, value) { setMedicineRows(rows => rows.map((row,rowIndex) => rowIndex === index ? {...row,[field]:value} : row)); }
  return <div className="grid-two"><article className="panel"><h2>New consultation</h2>{message && <div className="form-success">{message}</div>} {error && <div className="form-error">{error}</div>}<form onSubmit={saveConsultation}>
    <label>Appointment ID<input type="number" required value={consultForm.appointment_id} onChange={event => setConsultForm({...consultForm,appointment_id:event.target.value})} /></label>
    <label>Symptoms<textarea value={consultForm.symptoms} onChange={event => setConsultForm({...consultForm,symptoms:event.target.value})} /></label>
    <label>Observations<textarea value={consultForm.observations} onChange={event => setConsultForm({...consultForm,observations:event.target.value})} /></label>
    <label>Diagnosis<textarea required value={consultForm.diagnosis} onChange={event => setConsultForm({...consultForm,diagnosis:event.target.value})} /></label>
    <label>Treatment notes<textarea value={consultForm.treatment_notes} onChange={event => setConsultForm({...consultForm,treatment_notes:event.target.value})} /></label>
    <label>Follow-up date<input type="date" value={consultForm.follow_up_date} onChange={event => setConsultForm({...consultForm,follow_up_date:event.target.value})} /></label>
    <button className="primary-button">Save consultation</button>
  </form></article>
  <article className="panel"><h2>Prescription</h2><form onSubmit={savePrescription}><label>Consultation ID<input type="number" required value={consultationId} onChange={event => setConsultationId(event.target.value)} /></label>
    {medicineRows.map((row,index) => <div className="medicine-row" key={index}>
      <select value={row.medicine_id} onChange={event => updateMedicine(index,'medicine_id',event.target.value)} required><option value="">Select medicine</option>{medicines.map(medicine => <option value={medicine.medicine_id} key={medicine.medicine_id}>{medicine.medicine_name}</option>)}</select>
      <input placeholder="Dosage" value={row.dosage} onChange={event => updateMedicine(index,'dosage',event.target.value)} required />
      <input placeholder="Frequency" value={row.frequency} onChange={event => updateMedicine(index,'frequency',event.target.value)} required />
      <input placeholder="Duration" value={row.duration} onChange={event => updateMedicine(index,'duration',event.target.value)} required />
      <input type="number" min="1" placeholder="Quantity" value={row.quantity} onChange={event => updateMedicine(index,'quantity',event.target.value)} required />
      <input placeholder="Instructions" value={row.instructions} onChange={event => updateMedicine(index,'instructions',event.target.value)} />
    </div>)}
    <button type="button" className="secondary-button" onClick={() => setMedicineRows(rows => [...rows,{ medicine_id:'',dosage:'',frequency:'',duration:'',quantity:'',instructions:'' }])}>Add medicine</button>
    <button className="primary-button">Save prescription</button>
  </form></article></div>;
}

function DoctorAvailability({ api }) {
  const [availability, setAvailability] = useState([]);
  const [form, setForm] = useState({ available_date:'', start_time:'09:00', end_time:'17:00', slot_duration_minutes:15 });
  const [message,setMessage]=useState(''); const [error,setError]=useState('');
  async function load() { const response=await api.get('/doctor/me/availability'); setAvailability(response.data.availability); }
  useEffect(() => { load().catch(reason => setError(reason.response?.data?.message || 'Unable to load availability')); }, [api]);
  async function submit(event) { event.preventDefault(); setError(''); setMessage(''); try { await api.post('/doctor/me/availability',form); setMessage('Availability added'); load(); } catch(reason){setError(reason.response?.data?.message || 'Unable to save availability');} }
  async function remove(id) { try { await api.delete(`/doctor/me/availability/${id}`); setMessage('Availability deleted'); load(); } catch(reason){setError(reason.response?.data?.message || 'Unable to delete availability');} }
  return <div className="grid-two"><article className="panel"><h2>Add availability</h2>{message&&<div className="form-success">{message}</div>}{error&&<div className="form-error">{error}</div>}<form onSubmit={submit}><label>Available date<input type="date" required value={form.available_date} onChange={event=>setForm({...form,available_date:event.target.value})}/></label><label>Start time<input type="time" required value={form.start_time} onChange={event=>setForm({...form,start_time:event.target.value})}/></label><label>End time<input type="time" required value={form.end_time} onChange={event=>setForm({...form,end_time:event.target.value})}/></label><label>Slot duration (minutes)<input type="number" min="5" value={form.slot_duration_minutes} onChange={event=>setForm({...form,slot_duration_minutes:event.target.value})}/></label><button className="primary-button">Save availability</button></form></article>
  <article className="panel"><h2>Existing availability</h2><Table headers={['Date','Start','End','Duration','Action']} rows={availability.map(row=>[row.available_date?.slice(0,10),row.start_time,row.end_time,row.slot_duration_minutes,<button className="danger-button" onClick={()=>remove(row.availability_id)}>Delete</button>])}/></article></div>;
}

function AdminApp({ api, session }) {
  const [view,setView]=useState('dashboard');
  const [data,setData]=useState(null); const [reports,setReports]=useState(null);
  const [inventory,setInventory]=useState([]); const [camps,setCamps]=useState([]);
  const [doctors,setDoctors]=useState([]); const [patients,setPatients]=useState([]);
  const [appointments,setAppointments]=useState([]); const [error,setError]=useState('');
  useEffect(()=>{
    Promise.all([
      api.get('/admin/dashboard'), api.get('/system/reports'), api.get('/system/inventory'),
      api.get('/admin/camps'), api.get('/admin/doctors'), api.get('/admin/patients'), api.get('/admin/appointments')
    ]).then(([dashboard,reportsResponse,inventoryResponse,campsResponse,doctorsResponse,patientsResponse,appointmentsResponse])=>{
      setData(dashboard.data); setReports(reportsResponse.data); setInventory(inventoryResponse.data.inventory);
      setCamps(campsResponse.data.camps); setDoctors(doctorsResponse.data.doctors); setPatients(patientsResponse.data.patients);
      setAppointments(appointmentsResponse.data.appointments);
    }).catch(reason=>setError(reason.response?.data?.message||'Unable to load the administration workspace'));
  },[api]);
  const items=[{name:'dashboard',label:'Command Center'},{name:'camps',label:'Health Camps'},{name:'doctors',label:'Doctor Network'},{name:'patients',label:'Patient Registry'},{name:'appointments',label:'Appointments'},{name:'inventory',label:'Medicine Inventory'}];
  const titles={dashboard:'Administration Command Center',camps:'Camp Operations',doctors:'Doctor Network',patients:'Patient Registry',appointments:'Appointment Control',inventory:'Medicine Inventory'};
  let page;
  if(view==='camps') page=<article className="panel"><h2>Camp portfolio</h2><Table headers={['Camp','Location','Start','Capacity','Status']} rows={camps.map(row=>[row.camp_name,row.location,row.start_datetime?.slice(0,10),row.capacity,row.status])}/></article>;
  else if(view==='doctors') page=<article className="panel"><h2>Doctor network</h2><Table headers={['Doctor','Specialization','Qualification','Email','Phone']} rows={doctors.map(row=>[row.full_name,row.specialization,row.qualification||'-',row.email,row.phone||'-'])}/></article>;
  else if(view==='patients') page=<article className="panel"><h2>Registered patients</h2><Table headers={['Patient','Email','Phone','Gender','Patient ID']} rows={patients.map(row=>[row.full_name,row.email,row.phone||'-',row.gender||'-',row.patient_id])}/></article>;
  else if(view==='appointments') page=<article className="panel"><h2>Appointment register</h2><Table headers={['Patient','Doctor','Date','Time','Status','Token']} rows={appointments.map(row=>[row.patient_name,row.doctor_name,row.appointment_date?.slice(0,10),row.appointment_time,row.status,row.token_number])}/></article>;
  else if(view==='inventory') page=<article className="panel"><h2>Medicine inventory</h2><Table headers={['Medicine','Available','Minimum','Near expiry','Stock state']} rows={inventory.map(row=>[row.medicine_name,row.available_quantity,row.minimum_stock,row.expiry_risk_quantity,row.available_quantity<=row.minimum_stock?'Low stock':'Healthy'])}/></article>;
  else {
    const chartData=(reports?.campLoad||[]).slice(0,6).map(row=>({name:String(row.camp_name).replace(' Community',''),appointments:Number(row.appointments)}));
    const pieData=(reports?.departmentLoad||[]).slice(0,5).map(row=>({name:row.department_name,value:Number(row.appointments)}));
    const colors=['#0F4C5C','#16866F','#E36414','#70C1B1','#A7BDC1'];
    page=<> 
      {error&&<div className="form-error">{error}</div>}
      {data?<><div className="stats-grid"><Stat label="Doctors" value={data.stats.total_doctors}/><Stat label="Patients" value={data.stats.total_patients}/><Stat label="Active camps" value={data.stats.upcoming_camps}/><Stat label="Appointments" value={data.stats.total_appointments}/></div>
      <div className="grid-two">
        <article className="panel chart-panel"><div className="panel-heading"><h2>Camp appointment load</h2><span className="live-chip">Live</span></div>{chartData.length?<div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData}><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="appointments" fill="#16866F" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div>:<div className="empty-state">No camp activity yet</div>}</article>
        <article className="panel chart-panel"><div className="panel-heading"><h2>Department load</h2><span className="live-chip coral">Live</span></div>{pieData.length?<div className="chart-wrap pie-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={3}>{pieData.map((row,index)=><Cell key={row.name} fill={colors[index%colors.length]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div>:<div className="empty-state">No department activity</div>}</article>
      </div></>:<div className="loading-state">Loading command center...</div>}
    </>;
  }
  return <Shell session={session} title={titles[view]} items={items} active={view} setActive={setView}>{page}</Shell>;
}

export default function App() {
  const [session,setSession]=useState(()=>JSON.parse(localStorage.getItem('healthCampSession') || 'null'));
  const [view,setView]=useState('dashboard');
  const api=useMemo(()=>apiFor(session),[session]);
  useEffect(()=>{ if(session) localStorage.setItem('healthCampSession',JSON.stringify(session)); },[session]);

  if (!session?.token) return <Login onLogin={setSession}/>;
  if (session.user.role === 'admin') return <AdminApp api={api} session={session}/>;
  if (session.user.role === 'camp_staff') return <StaffApp api={api} session={session} Shell={Shell}/>;
  if (session.user.role === 'patient') return <PatientApp api={api} session={session} Shell={Shell}/>;

  const doctorItems=[
    {name:'dashboard',label:'Dashboard'}, {name:'profile',label:'My Profile'}, {name:'camps',label:'My Camps'},
    {name:'appointments',label:'Appointments'}, {name:'records',label:'Patient Records'},
    {name:'consultation',label:'Consultations & Prescriptions'}, {name:'availability',label:'Availability'}
  ];
  const titles={dashboard:'Doctor Dashboard',profile:'My Profile',camps:'Assigned Health Camps',appointments:'Appointment Management',records:'Patient Medical Records',consultation:'Consultations & Prescriptions',availability:'Doctor Availability'};
  let page;
  if(view==='profile') page=<DoctorProfile api={api}/>;
  else if(view==='camps') page=<DoctorCamps api={api}/>;
  else if(view==='appointments') page=<DoctorAppointments api={api}/>;
  else if(view==='records') page=<DoctorRecords api={api}/>;
  else if(view==='consultation') page=<ConsultationAndPrescription api={api}/>;
  else if(view==='availability') page=<DoctorAvailability api={api}/>;
  else page=<DoctorDashboard api={api} session={session}/>;

  return <Shell session={session} title={titles[view]} items={doctorItems} active={view} setActive={setView}>{page}</Shell>;
}

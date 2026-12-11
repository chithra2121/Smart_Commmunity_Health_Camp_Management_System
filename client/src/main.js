import './style.css';

const API = 'http://localhost:5000/api';
const app = document.querySelector('#app');
let session = JSON.parse(localStorage.getItem('healthCampSession') || 'null');

const authHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${session?.token || ''}`
});

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Request failed');
  return data;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[character]));
}

function shell(title, content) {
  app.innerHTML = `
    <div class="app-shell">
      <aside>
        <div class="brand"><span class="brand-mark">+</span><b>Health Camp</b></div>
        <nav id="nav"></nav>
        <button id="logout" class="logout">Sign out</button>
      </aside>
      <main>
        <header><div><p class="eyebrow">Smart Community Health Camp</p><h1>${escapeHtml(title)}</h1></div>
          <div class="avatar">${escapeHtml(session.user.name?.charAt(0) || 'U')}</div></header>
        <section id="content">${content}</section>
      </main>
    </div>`;
  document.querySelector('#logout').addEventListener('click', () => {
    localStorage.removeItem('healthCampSession');
    session = null;
    renderLogin();
  });
}

function renderLogin() {
  app.innerHTML = `
    <main class="login-page">
      <section class="login-card">
        <div class="brand-mark large">+</div>
        <h1>Health Camp</h1><p>Management System</p>
        <form id="loginForm">
          <label>Email address<input type="email" name="email" required autocomplete="email"></label>
          <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
          <button class="primary" type="submit">Sign in</button>
          <div id="loginError" class="error"></div>
        </form>
        <div class="demo-accounts">
          <strong>Demo accounts</strong>
          <button type="button" data-email="admin@example.com">Admin · admin@example.com</button>
          <button type="button" data-email="doctor@example.com">Doctor · doctor@example.com</button>
          <small>Password: password123</small>
        </div>
      </section>
    </main>`;
  document.querySelectorAll('.demo-accounts button').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelector('[name="email"]').value = button.dataset.email;
      document.querySelector('[name="password"]').value = 'password123';
    });
  });
  document.querySelector('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const error = document.querySelector('#loginError');
    error.textContent = '';
    try {
      const data = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') })
      }).then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Login failed');
        return result;
      });
      session = data;
      localStorage.setItem('healthCampSession', JSON.stringify(session));
      if (session.user.role === 'admin') renderAdminDashboard();
      else if (session.user.role === 'doctor') renderDoctorDashboard();
      else error.textContent = 'This account role is not supported by the current portal.';
    } catch (reason) {
      error.textContent = reason.message;
    }
  });
}

function setNav(items, active) {
  const nav = document.querySelector('#nav');
  nav.innerHTML = items.map(item =>
    `<button class="${item.name === active ? 'active' : ''}" data-view="${item.name}">${item.label}</button>`
  ).join('');
  nav.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    items.find(item => item.name === button.dataset.view)?.action();
  }));
}

async function renderDoctorDashboard() {
  shell('Doctor Dashboard', '<div class="loading">Loading dashboard...</div>');
  const doctorId = session.user.doctorId;
  setNav([
    { name: 'dashboard', label: 'Dashboard', action: renderDoctorDashboard },
    { name: 'appointments', label: 'Appointments', action: renderDoctorAppointments },
    { name: 'profile', label: 'Profile', action: renderDoctorProfile },
    { name: 'camps', label: 'Health Camps', action: renderDoctorCamps },
    { name: 'availability', label: 'Availability', action: renderDoctorAvailability }
  ], 'dashboard');
  try {
    if (!doctorId) throw new Error('No doctor profile is linked to this account');
    const data = await api(`/doctor/dashboard/${doctorId}`);
    const counts = data.counts;
    document.querySelector('#content').innerHTML = `
      <div class="stats">
        ${stat('Total appointments', counts.total_appointments)}
        ${stat("Today's appointments", counts.today_appointments)}
        ${stat('Completed', counts.completed_appointments)}
        ${stat('Upcoming', counts.upcoming_appointments)}
      </div>
      <div class="grid-two">
        <article class="panel"><h2>Recent appointments</h2>${table(
          ['Patient', 'Date', 'Time', 'Status'],
          data.recentAppointments.map(row => [row.patient_name, row.appointment_date?.slice(0, 10), row.appointment_time, row.status])
        )}</article>
        <article class="panel"><h2>Assigned camps</h2>${table(
          ['Camp', 'Location', 'Status'],
          data.camps.map(row => [row.camp_name, row.location, row.status])
        )}</article>
      </div>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

function stat(label, value) {
  return `<article class="stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`;
}

function table(headers, rows) {
  if (!rows.length) return '<div class="empty">No records found.</div>';
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => {
      const text = String(cell ?? '');
      return `<td>${text.startsWith('<button') ? text : escapeHtml(text)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

async function renderDoctorAppointments() {
  shell('Appointments', '<div class="loading">Loading appointments...</div>');
  setDoctorNav('appointments');
  try {
    const data = await api(`/doctor/appointments-filtered/${session.user.doctorId}`);
    document.querySelector('#content').innerHTML = `
      <article class="panel"><h2>My appointments</h2>${table(
        ['Patient', 'Date', 'Time', 'Token', 'Department', 'Status', 'Action'],
        data.appointments.map(row => [
          row.patient_name, row.appointment_date?.slice(0, 10), row.appointment_time,
          row.token_number, row.department_name || '-', row.status,
          row.status === 'completed' ? '-' : `<button class="small complete" data-id="${row.appointment_id}">Complete</button>`
        ])
      )}</article>`;
    document.querySelectorAll('.complete').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('Mark this appointment as completed?')) return;
      await api(`/doctor/complete/${button.dataset.id}`, {
        method: 'PUT', body: JSON.stringify({ doctor_id: session.user.doctorId })
      });
      renderDoctorAppointments();
    }));
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderDoctorProfile() {
  shell('Doctor Profile', '<div class="loading">Loading profile...</div>');
  setDoctorNav('profile');
  try {
    const data = await api(`/doctor/profile/${session.user.doctorId}`);
    const doctor = data.doctor;
    document.querySelector('#content').innerHTML = `
      <article class="panel form-panel">
        <form id="profileForm">
          <label>Full name<input name="full_name" value="${escapeHtml(doctor.full_name)}" required></label>
          <label>Phone<input name="phone" value="${escapeHtml(doctor.phone)}"></label>
          <label>Specialization<input name="specialization" value="${escapeHtml(doctor.specialization)}" required></label>
          <label>Qualification<input name="qualification" value="${escapeHtml(doctor.qualification)}"></label>
          <label>Email<input value="${escapeHtml(doctor.email)}" disabled></label>
          <label>License number<input value="${escapeHtml(doctor.license_number)}" disabled></label>
          <button class="primary" type="submit">Save changes</button>
          <div id="formMessage"></div>
        </form>
      </article>`;
    document.querySelector('#profileForm').addEventListener('submit', async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const result = await api(`/doctor/profile/${session.user.doctorId}`, {
        method: 'PUT',
        body: JSON.stringify(Object.fromEntries(form.entries()))
      }).catch(reason => ({ message: reason.message }));
      document.querySelector('#formMessage').textContent = result.message;
    });
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderDoctorCamps() {
  shell('Assigned Health Camps', '<div class="loading">Loading camps...</div>');
  setDoctorNav('camps');
  try {
    const data = await api(`/doctor/camps/${session.user.doctorId}`);
    document.querySelector('#content').innerHTML = `<article class="panel"><h2>Assigned camps</h2>${table(
      ['Camp', 'Location', 'Start', 'End', 'Status', 'Department'],
      data.camps.map(row => [row.camp_name, row.location, row.start_datetime?.slice(0, 10), row.end_datetime?.slice(0, 10), row.status, row.department_name || '-'])
    )}</article>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderDoctorAvailability() {
  shell('Doctor Availability', '<div class="loading">Loading availability...</div>');
  setDoctorNav('availability');
  try {
    const data = await api(`/doctor/availability/${session.user.doctorId}`);
    document.querySelector('#content').innerHTML = `
      <article class="panel form-panel">
        <h2>Add availability</h2>
        <form id="availabilityForm">
          <label>Date<input name="available_date" type="date" required></label>
          <label>Start time<input name="start_time" type="time" required></label>
          <label>End time<input name="end_time" type="time" required></label>
          <label>Slot duration (minutes)<input name="slot_duration_minutes" type="number" min="5" value="15" required></label>
          <button class="primary" type="submit">Save availability</button>
        </form>
      </article>
      <article class="panel"><h2>Saved availability</h2>${table(
        ['Date', 'Start', 'End', 'Duration', 'Action'],
        data.availability.map(row => [
          row.available_date?.slice(0, 10), row.start_time, row.end_time,
          `${row.slot_duration_minutes} minutes`,
          `<button class="small delete" data-id="${row.availability_id}">Delete</button>`
        ])
      )}</article>`;
    document.querySelector('#availabilityForm').addEventListener('submit', async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const body = Object.fromEntries(form.entries());
      body.doctor_id = session.user.doctorId;
      try {
        await api('/doctor/availability-secure', { method: 'POST', body: JSON.stringify(body) });
        renderDoctorAvailability();
      } catch (error) {
        alert(error.message);
      }
    });
    document.querySelectorAll('.delete').forEach(button => button.addEventListener('click', async () => {
      await api(`/doctor/availability/${button.dataset.id}`, { method: 'DELETE' });
      renderDoctorAvailability();
    }));
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

function setDoctorNav(active) {
  setNav([
    { name: 'dashboard', label: 'Dashboard', action: renderDoctorDashboard },
    { name: 'appointments', label: 'Appointments', action: renderDoctorAppointments },
    { name: 'profile', label: 'Profile', action: renderDoctorProfile },
    { name: 'camps', label: 'Health Camps', action: renderDoctorCamps },
    { name: 'availability', label: 'Availability', action: renderDoctorAvailability }
  ], active);
}

async function renderAdminDashboard() {
  shell('Admin Dashboard', '<div class="loading">Loading dashboard...</div>');
  setAdminNav('dashboard');
  try {
    const data = await api('/admin/dashboard');
    const stats = data.stats;
    document.querySelector('#content').innerHTML = `
      <div class="stats">
        ${stat('Doctors', stats.total_doctors)}
        ${stat('Patients', stats.total_patients)}
        ${stat('Health camps', stats.total_camps)}
        ${stat('Appointments', stats.total_appointments)}
        ${stat('Upcoming camps', stats.upcoming_camps)}
        ${stat('Pending appointments', stats.pending_appointments)}
      </div>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAdminDoctors() {
  shell('Doctor Management', '<div class="loading">Loading doctors...</div>');
  setAdminNav('doctors');
  try {
    const data = await api('/admin/doctors');
    document.querySelector('#content').innerHTML = `
      <article class="panel"><h2>Doctors</h2>${table(
        ['Name', 'Email', 'Phone', 'Specialization', 'License'],
        data.doctors.map(row => [row.full_name, row.email, row.phone || '-', row.specialization, row.license_number])
      )}</article>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAdminCamps() {
  shell('Health Camp Management', '<div class="loading">Loading camps...</div>');
  setAdminNav('camps');
  try {
    const data = await api('/admin/camps');
    document.querySelector('#content').innerHTML = `<article class="panel"><h2>Health camps</h2>${table(
      ['Camp', 'Location', 'Start', 'End', 'Capacity', 'Status'],
      data.camps.map(row => [row.camp_name, row.location, row.start_datetime?.slice(0, 10), row.end_datetime?.slice(0, 10), row.capacity || '-', row.status])
    )}</article>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAdminAppointments() {
  shell('Appointment Management', '<div class="loading">Loading appointments...</div>');
  setAdminNav('appointments');
  try {
    const data = await api('/admin/appointments');
    document.querySelector('#content').innerHTML = `<article class="panel"><h2>Appointments</h2>${table(
      ['Patient', 'Doctor', 'Date', 'Time', 'Status'],
      data.appointments.map(row => [row.patient_name, row.doctor_name, row.appointment_date?.slice(0, 10), row.appointment_time, row.status])
    )}</article>`;
  } catch (error) {
    document.querySelector('#content').innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

function setAdminNav(active) {
  setNav([
    { name: 'dashboard', label: 'Dashboard', action: renderAdminDashboard },
    { name: 'doctors', label: 'Doctors', action: renderAdminDoctors },
    { name: 'camps', label: 'Health Camps', action: renderAdminCamps },
    { name: 'appointments', label: 'Appointments', action: renderAdminAppointments }
  ], active);
}

if (session?.token) {
  if (session.user.role === 'admin') renderAdminDashboard();
  else if (session.user.role === 'doctor') renderDoctorDashboard();
  else renderLogin();
} else {
  renderLogin();
}

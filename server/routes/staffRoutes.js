import express from 'express';
import pool from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticate, authorize('camp_staff','admin'));

router.get('/dashboard', async (req,res) => {
  try {
    const result=await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM patients) patients,
      (SELECT COUNT(*)::int FROM appointments WHERE appointment_date=CURRENT_DATE) today_appointments,
      (SELECT COUNT(*)::int FROM appointments WHERE status='in_consultation') in_consultation,
      (SELECT COUNT(*)::int FROM appointments WHERE status='completed' AND appointment_date=CURRENT_DATE) completed_today`);
    res.json({stats:result.rows[0]});
  } catch(error){res.status(500).json({message:'Unable to load staff dashboard'});}
});

router.get('/queue', async (req,res) => {
  const campId=req.query.camp_id ? Number(req.query.camp_id) : null;
  const values=[]; const clauses=[];
  if(campId){values.push(campId);clauses.push(`a.camp_id=$${values.length}`);}
  clauses.push("a.appointment_date=CURRENT_DATE");
  const result=await pool.query(`SELECT a.*,u.full_name patient_name,p.patient_id,dr.specialization,dep.department_name
    FROM appointments a JOIN patients p ON p.patient_id=a.patient_id JOIN users u ON u.user_id=p.user_id
    JOIN doctors dr ON dr.doctor_id=a.doctor_id JOIN users d ON d.user_id=dr.user_id
    LEFT JOIN departments dep ON dep.department_id=a.department_id
    WHERE ${clauses.join(' AND ')} ORDER BY a.token_number`,values);
  res.json({queue:result.rows});
});

router.post('/patients', async (req,res) => {
  const {full_name,email,phone,date_of_birth,gender,address,password='password123'}=req.body;
  if(!full_name?.trim()||!email?.trim()) return res.status(400).json({message:'Name and email are required'});
  const bcrypt=(await import('bcrypt')).default;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const existing=await client.query('SELECT user_id FROM users WHERE email=$1',[email.trim().toLowerCase()]);
    if(existing.rows.length){await client.query('ROLLBACK');return res.status(409).json({message:'Email is already registered'});}
    const hash=await bcrypt.hash(password,12);
    const user=await client.query(`INSERT INTO users(full_name,email,password_hash,phone,role,is_active)
      VALUES($1,$2,$3,$4,'patient',true) RETURNING user_id`,[full_name.trim(),email.trim().toLowerCase(),hash,phone||null]);
    const patient=await client.query(`INSERT INTO patients(user_id,date_of_birth,gender,address)
      VALUES($1,$2,$3,$4) RETURNING *`,[user.rows[0].user_id,date_of_birth||null,gender||null,address||null]);
    await client.query("INSERT INTO notifications(user_id,title,message,notification_type) VALUES($1,'Account ready','Your patient account has been created.','account')",[user.rows[0].user_id]);
    await client.query('COMMIT');res.status(201).json({patient:patient.rows[0],login:{email:email.trim().toLowerCase(),password}});
  }catch(error){await client.query('ROLLBACK');res.status(500).json({message:'Unable to register patient'});}finally{client.release();}
});

router.put('/queue/:appointmentId/status', async (req,res) => {
  const allowed=['pending','confirmed','in_consultation','completed','cancelled'];
  const status=req.body.status;
  if(!allowed.includes(status)) return res.status(400).json({message:'Invalid queue status'});
  const result=await pool.query(`UPDATE appointments SET status=$1 WHERE appointment_id=$2 RETURNING *`,[status,req.params.appointmentId]);
  if(!result.rows.length)return res.status(404).json({message:'Appointment not found'});
  res.json({appointment:result.rows[0]});
});

router.post('/vitals/:appointmentId', async (req,res) => {
  const appointment=await pool.query(`SELECT c.consultation_id FROM appointments a
    LEFT JOIN consultations c ON c.appointment_id=a.appointment_id WHERE a.appointment_id=$1`,[req.params.appointmentId]);
  if(!appointment.rows.length)return res.status(404).json({message:'Appointment or consultation not found'});
  const {bp_systolic,bp_diastolic,temperature_c,pulse,spo2,weight_kg}=req.body;
  const result=await pool.query(`INSERT INTO consultation_vitals
    (consultation_id,bp_systolic,bp_diastolic,temperature_c,pulse,spo2,weight_kg,recorded_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,[appointment.rows[0].consultation_id,bp_systolic||null,bp_diastolic||null,temperature_c||null,pulse||null,spo2||null,weight_kg||null,req.user.userId]);
  res.status(201).json({vitals:result.rows[0]});
});

export default router;

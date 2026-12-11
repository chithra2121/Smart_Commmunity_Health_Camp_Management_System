import express from 'express';
import pool from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router=express.Router();
router.use(authenticate,authorize('patient','admin'));

async function patientFor(req,res,next){
  const result=await pool.query('SELECT patient_id FROM patients WHERE user_id=$1',[req.user.userId]);
  if(!result.rows.length) return res.status(403).json({message:'No patient profile is linked to this account'});
  req.patientId=result.rows[0].patient_id;next();
}
router.use(patientFor);

router.get('/me/camps',async(req,res)=>{
  const result=await pool.query(`SELECT hc.*,COUNT(a.appointment_id)::int booked
    FROM health_camps hc LEFT JOIN appointments a ON a.camp_id=hc.camp_id AND a.status!='cancelled'
    WHERE hc.status IN ('upcoming','ongoing') AND hc.registration_deadline>=CURRENT_TIMESTAMP
    GROUP BY hc.camp_id ORDER BY hc.start_datetime`,[]);
  res.json({camps:result.rows});
});

router.get('/me/camps/:campId/options',async(req,res)=>{
  const result=await pool.query(`SELECT cd.camp_id,cd.department_id,dep.department_name,d.doctor_id,u.full_name doctor_name
    FROM camp_doctors cd JOIN departments dep ON dep.department_id=cd.department_id
    JOIN doctors d ON d.doctor_id=cd.doctor_id JOIN users u ON u.user_id=d.user_id
    WHERE cd.camp_id=$1 ORDER BY dep.department_name,u.full_name`,[req.params.campId]);
  res.json({options:result.rows});
});

router.post('/me/appointments',async(req,res)=>{
  const {camp_id,department_id,doctor_id,appointment_date,appointment_time}=req.body;
  if(!camp_id||!doctor_id||!appointment_date||!appointment_time)return res.status(400).json({message:'Camp, doctor, date and time are required'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const camp=await client.query(`SELECT capacity,registration_deadline,status,
      (registration_deadline IS NULL OR registration_deadline >= CURRENT_TIMESTAMP) deadline_valid
      FROM health_camps WHERE camp_id=$1 FOR UPDATE`,[camp_id]);
    if(!camp.rows.length)return res.status(404).json({message:'Camp not found'});
    if(camp.rows[0].status==='completed'||!camp.rows[0].deadline_valid)throw Object.assign(new Error('expired'),{code:'REG_DEADLINE'});
    const count=await client.query(`SELECT COUNT(*)::int count FROM appointments WHERE camp_id=$1 AND status!='cancelled'`,[camp_id]);
    if(count.rows[0].count>=camp.rows[0].capacity)throw Object.assign(new Error('full'),{code:'CAMP_FULL'});
    await client.query(`SELECT 1 FROM appointments WHERE camp_id=$1 AND doctor_id=$2 AND appointment_date=$3 AND appointment_time=$4 FOR UPDATE`,[camp_id,doctor_id,appointment_date,appointment_time]);
    const duplicate=await client.query(`SELECT appointment_id FROM appointments WHERE camp_id=$1 AND doctor_id=$2 AND appointment_date=$3 AND appointment_time=$4`,[camp_id,doctor_id,appointment_date,appointment_time]);
    if(duplicate.rows.length){await client.query('ROLLBACK');return res.status(409).json({message:'This doctor and time slot is already booked'});}
    const token=await client.query(`SELECT COALESCE(MAX(token_number),0)+1 token FROM appointments WHERE camp_id=$1 AND appointment_date=$2`,[camp_id,appointment_date]);
    const appointment=await client.query(`INSERT INTO appointments(patient_id,camp_id,doctor_id,department_id,appointment_date,appointment_time,token_number,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,'confirmed') RETURNING *`,[req.patientId,camp_id,doctor_id,department_id||null,appointment_date,appointment_time,token.rows[0].token]);
    await client.query(`INSERT INTO notifications(user_id,title,message,notification_type)
      VALUES((SELECT user_id FROM patients WHERE patient_id=$1),'Appointment confirmed','Your appointment has been confirmed.','appointment')`,[req.patientId]);
    await client.query('COMMIT');
    res.status(201).json({appointment:appointment.rows[0],token:`CAMP${String(camp_id).padStart(2,'0')}-CARD-${String(token.rows[0].token).padStart(3,'0')}`});
  }catch(error){await client.query('ROLLBACK');if(error.code==='CAMP_FULL')return res.status(409).json({message:'This camp is at capacity'});if(error.code==='REG_DEADLINE')return res.status(409).json({message:'The camp registration deadline has passed'});res.status(500).json({message:'Unable to book appointment'});}finally{client.release();}
});

router.put('/me/appointments/:appointmentId/cancel',async(req,res)=>{
  const result=await pool.query(`UPDATE appointments SET status='cancelled'
    WHERE appointment_id=$1 AND patient_id=$2 AND status IN ('pending','confirmed') RETURNING *`,[req.params.appointmentId,req.patientId]);
  if(!result.rows.length)return res.status(404).json({message:'Appointment not found or cannot be cancelled'});
  res.json({appointment:result.rows[0]});
});

router.get('/me/appointments',async(req,res)=>{
  const result=await pool.query(`SELECT a.*,hc.camp_name,hc.location,u.full_name doctor_name,dep.department_name
    FROM appointments a JOIN health_camps hc ON hc.camp_id=a.camp_id JOIN doctors d ON d.doctor_id=a.doctor_id
    JOIN users u ON u.user_id=d.user_id LEFT JOIN departments dep ON dep.department_id=a.department_id
    WHERE a.patient_id=$1 ORDER BY a.appointment_date DESC,a.appointment_time`,[req.patientId]);
  res.json({appointments:result.rows});
});

router.get('/me/history',async(req,res)=>{
  const result=await pool.query(`SELECT c.*,a.appointment_date,hc.camp_name,u.full_name doctor_name,
    pr.prescription_id,pr.notes,pr.dispensed
    FROM consultations c JOIN appointments a ON a.appointment_id=c.appointment_id
    JOIN health_camps hc ON hc.camp_id=a.camp_id JOIN doctors d ON d.doctor_id=c.doctor_id
    JOIN users u ON u.user_id=d.user_id LEFT JOIN prescriptions pr ON pr.consultation_id=c.consultation_id
    WHERE a.patient_id=$1 ORDER BY c.consultation_date DESC`,[req.patientId]);
  res.json({history:result.rows});
});

export default router;

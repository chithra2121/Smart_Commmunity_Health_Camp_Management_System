import express from 'express';
import pool from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router=express.Router();
router.use(authenticate);

router.get('/notifications',async(req,res)=>{
  const result=await pool.query(`SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`,[req.user.userId]);
  res.json({notifications:result.rows});
});
router.put('/notifications/:id/read',async(req,res)=>{
  await pool.query(`UPDATE notifications SET is_read=true WHERE notification_id=$1 AND user_id=$2`,[req.params.id,req.user.userId]);
  res.json({message:'Notification marked read'});
});

router.get('/triage',(_req,res)=>{
  res.json({rules:[
    {symptoms:['fever','cough','cold'],department:'General Medicine'},
    {symptoms:['rash','child','vomiting'],department:'Pediatrics'},
    {symptoms:['eye','vision','redness'],department:'Ophthalmology'},
    {symptoms:['tooth','gum','dental pain'],department:'Dental'}
  ],disclaimer:'Preliminary guidance only. This assistant does not replace professional medical assessment.'});
});

router.use(authorize('admin','camp_staff'));
router.get('/inventory',async(req,res)=>{
  const result=await pool.query(`SELECT m.*,COALESCE(SUM(b.quantity),0)::int available_quantity,
    COALESCE(SUM(CASE WHEN b.expiry_date<=CURRENT_DATE+INTERVAL '30 days' THEN b.quantity ELSE 0 END),0)::int expiry_risk_quantity,
    MIN(b.expiry_date) earliest_expiry
    FROM medicines m LEFT JOIN medicine_batches b ON b.medicine_id=m.medicine_id
    GROUP BY m.medicine_id ORDER BY m.medicine_name`);
  res.json({inventory:result.rows});
});
router.post('/inventory/stock-in',async(req,res)=>{
  const {medicine_id,batch_number,quantity,expiry_date,supplier_name}=req.body;
  if(!medicine_id||!batch_number||!quantity||!expiry_date)return res.status(400).json({message:'Medicine, batch, quantity and expiry are required'});
  if(Number(quantity)<=0)return res.status(400).json({message:'Quantity must be greater than zero'});
  const client=await pool.connect();
  try{await client.query('BEGIN');
    const batch=await client.query(`INSERT INTO medicine_batches(medicine_id,batch_number,quantity,expiry_date,supplier_name)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(medicine_id,batch_number) DO UPDATE
      SET quantity=medicine_batches.quantity+EXCLUDED.quantity,expiry_date=EXCLUDED.expiry_date,supplier_name=EXCLUDED.supplier_name
      RETURNING batch_id`,[medicine_id,batch_number,Number(quantity),expiry_date,supplier_name||null]);
    await client.query(`INSERT INTO inventory_transactions(batch_id,transaction_type,quantity,remarks,recorded_by)
      VALUES($1,'stock_in',$2,'Stock received',$3)`,[batch.rows[0].batch_id,Number(quantity),req.user.userId]);
    await client.query('COMMIT');res.status(201).json({message:'Stock received'});
  }catch(error){await client.query('ROLLBACK');res.status(500).json({message:'Unable to record stock'});}finally{client.release();}
});
router.post('/inventory/dispense/:prescriptionId',async(req,res)=>{
  const prescriptionId=Number(req.params.prescriptionId);const client=await pool.connect();
  try{await client.query('BEGIN');
    const prescription=await client.query(`SELECT prescription_id,dispensed FROM prescriptions WHERE prescription_id=$1 FOR UPDATE`,[prescriptionId]);
    if(!prescription.rows.length){await client.query('ROLLBACK');return res.status(404).json({message:'Prescription not found'});}
    if(prescription.rows[0].dispensed){await client.query('ROLLBACK');return res.status(409).json({message:'Prescription already dispensed'});}
    const items=await client.query('SELECT * FROM prescription_items WHERE prescription_id=$1',[prescriptionId]);
    for(const item of items.rows){
      let remaining=item.quantity;
      const batches=await client.query(`SELECT batch_id,quantity FROM medicine_batches
        WHERE medicine_id=$1 AND quantity>0 AND expiry_date>CURRENT_DATE ORDER BY expiry_date,batch_id FOR UPDATE`,[item.medicine_id]);
      const available=batches.rows.reduce((sum,row)=>sum+row.quantity,0);
      if(available<remaining){await client.query('ROLLBACK');return res.status(409).json({message:`Insufficient stock for medicine ID ${item.medicine_id}`});}
      for(const batch of batches.rows){if(remaining<=0)break;const issued=Math.min(remaining,batch.quantity);
        await client.query('UPDATE medicine_batches SET quantity=quantity-$1 WHERE batch_id=$2',[issued,batch.batch_id]);
        await client.query(`INSERT INTO inventory_transactions(batch_id,transaction_type,quantity,remarks,recorded_by)
          VALUES($1,'stock_out',$2,'Prescription dispensing',$3)`,[batch.batch_id,issued,req.user.userId]);remaining-=issued;
      }
    }
    await client.query(`UPDATE prescriptions SET dispensed=true,dispensed_at=CURRENT_TIMESTAMP,dispensed_by=$2 WHERE prescription_id=$1`,[prescriptionId,req.user.userId]);
    await client.query('COMMIT');res.json({message:'Prescription dispensed successfully'});
  }catch(error){await client.query('ROLLBACK');res.status(500).json({message:'Unable to dispense prescription'});}finally{client.release();}
});

router.get('/reports',async(_req,res)=>{
  const [summary,campLoad,departmentLoad,inventory]=await Promise.all([
    pool.query(`SELECT (SELECT COUNT(*)::int FROM patients) patients,(SELECT COUNT(*)::int FROM doctors) doctors,
      (SELECT COUNT(*)::int FROM health_camps WHERE status!='completed') active_camps,
      (SELECT COUNT(*)::int FROM appointments WHERE appointment_date=CURRENT_DATE) today_appointments,
      (SELECT COUNT(*)::int FROM appointments WHERE status='completed' AND appointment_date=CURRENT_DATE) completed_today`),
    pool.query(`SELECT hc.camp_name,COUNT(a.appointment_id)::int appointments FROM health_camps hc
      LEFT JOIN appointments a ON a.camp_id=hc.camp_id GROUP BY hc.camp_id,hc.camp_name ORDER BY hc.start_datetime`),
    pool.query(`SELECT dep.department_name,COUNT(a.appointment_id)::int appointments FROM departments dep
      LEFT JOIN appointments a ON a.department_id=dep.department_id GROUP BY dep.department_id,dep.department_name ORDER BY dep.department_name`),
    pool.query(`SELECT m.medicine_name,COALESCE(SUM(b.quantity),0)::int quantity,m.minimum_stock,
      BOOL_OR(b.expiry_date<=CURRENT_DATE+INTERVAL '30 days') near_expiry
      FROM medicines m LEFT JOIN medicine_batches b ON b.medicine_id=m.medicine_id GROUP BY m.medicine_id,m.medicine_name,m.minimum_stock
      ORDER BY m.medicine_name`)
  ]);
  res.json({summary:summary.rows[0],campLoad:campLoad.rows,departmentLoad:departmentLoad.rows,inventory:inventory.rows});
});

export default router;

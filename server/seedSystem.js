import bcrypt from 'bcrypt';
import pool from './db.js';

async function upsertUser(client, fullName, email, role, password = 'password123') {
  const hash = await bcrypt.hash(password, 12);
  const result = await client.query(`INSERT INTO users (full_name,email,password_hash,role,phone,is_active)
    VALUES ($1,$2,$3,$4,$5,true)
    ON CONFLICT (email) DO UPDATE SET full_name=EXCLUDED.full_name,password_hash=EXCLUDED.password_hash,role=EXCLUDED.role,is_active=true
    RETURNING user_id`, [fullName, email, hash, role, null]);
  return result.rows[0].user_id;
}

const client = await pool.connect();
try {
  await client.query('BEGIN');

  await upsertUser(client, 'System Administrator', 'admin@example.com', 'admin');
  await upsertUser(client, 'Camp Reception Staff', 'staff1@example.com', 'camp_staff');
  await upsertUser(client, 'Camp Pharmacy Staff', 'staff2@example.com', 'camp_staff');

  const doctorSpecs = [
    ['Dr. Arjun Rao', 'doctor1@example.com', 'General Medicine', 'MBBS'],
    ['Dr. Priya Nair', 'doctor2@example.com', 'Pediatrics', 'MD Pediatrics'],
    ['Dr. Maya Shah', 'doctor3@example.com', 'Ophthalmology', 'MS Ophthalmology']
  ];
  const doctorIds = [];
  for (let doctorIndex = 0; doctorIndex < doctorSpecs.length; doctorIndex++) {
    const [name,email,specialization,qualification] = doctorSpecs[doctorIndex];
    const userId = await upsertUser(client, name, email, 'doctor');
    const result = await client.query(`INSERT INTO doctors (user_id,specialization,qualification,license_number)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (user_id) DO UPDATE SET specialization=EXCLUDED.specialization,qualification=EXCLUDED.qualification
      RETURNING doctor_id`, [userId,specialization,qualification,`DOC-${String(doctorIndex + 1).padStart(3,'0')}`]);
    doctorIds.push(result.rows[0].doctor_id);
  }

  const departmentNames = ['General Medicine','Pediatrics','Ophthalmology','Dental'];
  const departmentIds = {};
  for (const name of departmentNames) {
    const result = await client.query(`INSERT INTO departments (department_name)
      VALUES ($1) ON CONFLICT (department_name) DO UPDATE SET department_name=EXCLUDED.department_name RETURNING department_id`, [name]);
    departmentIds[name] = result.rows[0].department_id;
  }

  const patients = [];
  for (let index=1; index<=5; index++) {
    const userId = await upsertUser(client, `Sample Patient ${index}`, `patient${index}@example.com`, 'patient');
    const result = await client.query(`INSERT INTO patients (user_id,date_of_birth,gender,address)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (user_id) DO UPDATE SET date_of_birth=EXCLUDED.date_of_birth,gender=EXCLUDED.gender,address=EXCLUDED.address
      RETURNING patient_id`, [userId, `199${index}-0${index}-1${index}`, index % 2 ? 'Female' : 'Male', `Bengaluru, Karnataka`]);
    patients.push(result.rows[0].patient_id);
  }

  let ongoingId = (await client.query("SELECT camp_id FROM health_camps WHERE camp_name='Community Wellness Camp' LIMIT 1")).rows[0]?.camp_id;
  if (!ongoingId) ongoingId = (await client.query(`INSERT INTO health_camps (camp_name,location,start_datetime,end_datetime,capacity,registration_deadline,services,status)
    VALUES ('Community Wellness Camp','Central Bengaluru',CURRENT_TIMESTAMP-INTERVAL '2 hours',CURRENT_TIMESTAMP+INTERVAL '6 hours',100,CURRENT_TIMESTAMP,'General health screening, Pediatrics, Eye care','ongoing') RETURNING camp_id`)).rows[0].camp_id;
  else await client.query(`UPDATE health_camps SET status='ongoing',start_datetime=CURRENT_TIMESTAMP-INTERVAL '2 hours',end_datetime=CURRENT_TIMESTAMP+INTERVAL '6 hours',capacity=100,registration_deadline=CURRENT_TIMESTAMP WHERE camp_id=$1`,[ongoingId]);

  let upcomingId = (await client.query("SELECT camp_id FROM health_camps WHERE camp_name='Greenfield Health Camp' LIMIT 1")).rows[0]?.camp_id;
  if (!upcomingId) upcomingId = (await client.query(`INSERT INTO health_camps (camp_name,location,start_datetime,end_datetime,capacity,registration_deadline,services,status)
    VALUES ('Greenfield Health Camp','Whitefield Bengaluru',CURRENT_TIMESTAMP+INTERVAL '7 days',CURRENT_TIMESTAMP+INTERVAL '7 days 8 hours',80,CURRENT_TIMESTAMP+INTERVAL '6 days','Dental, Pediatrics, General medicine','upcoming') RETURNING camp_id`)).rows[0].camp_id;
  else await client.query(`UPDATE health_camps SET status='upcoming',start_datetime=CURRENT_TIMESTAMP+INTERVAL '7 days',end_datetime=CURRENT_TIMESTAMP+INTERVAL '7 days 8 hours',capacity=80,registration_deadline=CURRENT_TIMESTAMP+INTERVAL '6 days' WHERE camp_id=$1`,[upcomingId]);

  for (let index=0; index<doctorIds.length; index++) {
    await client.query(`INSERT INTO camp_doctors (camp_id,doctor_id,department_id)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [ongoingId,doctorIds[index],Object.values(departmentIds)[index]]);
    await client.query(`INSERT INTO camp_doctors (camp_id,doctor_id,department_id)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [upcomingId,doctorIds[index],Object.values(departmentIds)[index]]);
  }

  const medicines = [
    ['Paracetamol','Analgesic','tablet',20,100,'2027-06-30','MedSupply'],['Amoxicillin','Antibiotic','capsule',20,80,'2027-03-31','HealthCore'],
    ['Cetirizine','Antihistamine','tablet',20,120,'2027-08-31','MedSupply'],['ORS Solution','Rehydration','sachet',15,60,'2027-01-31','CarePharma'],
    ['Vitamin C','Supplement','tablet',25,150,'2027-09-30','WellLife'],['Dolo 650','Pain relief','tablet',5,12,'2026-12-31','MedSupply'],
    ['Azithromycin','Antibiotic','tablet',5,8,'2027-02-28','HealthCore'],['Cough Syrup','Respiratory','bottle',10,40,'2027-05-31','CarePharma'],
    ['Calamine Lotion','Skin care','bottle',8,18,'2027-04-30','DermCare'],['Insulin','Glucose control','vial',3,5,'2027-01-15','BioLife']
  ];
  for (const [name,description,unit,minimum,quantity,expiry,supplier] of medicines) {
    const result=await client.query(`INSERT INTO medicines (medicine_name,description,unit,minimum_stock)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING medicine_id`,[name,description,unit,minimum]);
    let medicineId=result.rows[0]?.medicine_id;
    if(!medicineId) medicineId=(await client.query('SELECT medicine_id FROM medicines WHERE medicine_name=$1',[name])).rows[0].medicine_id;
    const batchNumber=`SEED-${name.replace(/[^A-Z0]/gi,'').slice(0,8).toUpperCase()}-01`;
    await client.query(`INSERT INTO medicine_batches (medicine_id,batch_number,quantity,expiry_date,supplier_name)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (medicine_id,batch_number) DO UPDATE SET quantity=EXCLUDED.quantity,expiry_date=EXCLUDED.expiry_date`,[medicineId,batchNumber,quantity,expiry,supplier]);
  }

  for(let index=0; index<5; index++) {
    const campId=index%2?upcomingId:ongoingId;
    const doctorId=doctorIds[index%doctorIds.length];
    const departmentId=Object.values(departmentIds)[index%departmentNames.length];
    await client.query(`INSERT INTO appointments (patient_id,camp_id,doctor_id,department_id,appointment_date,appointment_time,token_number,status)
      VALUES ($1,$2,$3,$4,CURRENT_DATE,$5,$6,$7)
      ON CONFLICT (camp_id,doctor_id,appointment_date,appointment_time) DO NOTHING`,
      [patients[index],campId,doctorId,departmentId,`${9+index}:0${index%2}0`,[4,2,7,1,5][index],index===0?'completed':index===1?'in_consultation':'confirmed']);
  }

  const adminId=(await client.query("SELECT user_id FROM users WHERE email='admin@example.com'")).rows[0].user_id;
  await client.query(`INSERT INTO notifications (user_id,title,message,notification_type)
    VALUES ($1,'Low stock alert','Several medicines are at or below minimum stock.','inventory') ON CONFLICT DO NOTHING`,[adminId]);

  await client.query('COMMIT');
  console.log('Comprehensive seed completed');
  console.log('Accounts: admin1, staff1/2, doctor1/2/3, patient1-5 password=password123');
} catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); await pool.end(); }

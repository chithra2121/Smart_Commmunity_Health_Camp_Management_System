import pool from './db.js';

const statements = [
  `CREATE TABLE IF NOT EXISTS consultation_vitals (
    vital_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    consultation_id INTEGER NOT NULL REFERENCES consultations(consultation_id) ON DELETE CASCADE,
    bp_systolic INTEGER,
    bp_diastolic INTEGER,
    temperature_c NUMERIC(4,1),
    pulse INTEGER,
    spo2 NUMERIC(4,1),
    weight_kg NUMERIC(5,1),
    recorded_by INTEGER REFERENCES users(user_id),
    recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`,
  `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed BOOLEAN DEFAULT false`,
  `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_at TIMESTAMP`,
  `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_by INTEGER REFERENCES users(user_id)`,
  `ALTER TABLE consultation_vitals DROP CONSTRAINT IF EXISTS consultation_vitals_values_check`,
  `DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'appointments_status_check_v2'
    ) THEN
      ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
      ALTER TABLE appointments ADD CONSTRAINT appointments_status_check_v2
      CHECK (status IN ('pending','confirmed','in_consultation','completed','cancelled'));
    END IF;
  END $$`
];

try {
  for (const statement of statements) await pool.query(statement);
  console.log('Additive system migration completed');
} finally {
  await pool.end();
}

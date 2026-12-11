
import express from "express";
import pool from "../db.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = express.Router();
router.use(authenticate, authorize("doctor"));

async function authenticatedDoctor(req, res, next) {
    try {
        const result = await pool.query(
            "SELECT doctor_id FROM doctors WHERE user_id = $1 LIMIT 1",
            [req.user.userId]
        );
        if (!result.rows.length) {
            return res.status(403).json({ message: "No doctor profile is linked to this account" });
        }

        req.authDoctorId = result.rows[0].doctor_id;
        const suppliedDoctorIds = [req.params.doctorId, req.params.id, req.body?.doctor_id]
            .filter(value => value !== undefined && value !== null && value !== "");

        if (suppliedDoctorIds.some(value => Number(value) !== req.authDoctorId)) {
            return res.status(403).json({ message: "You cannot access another doctor's records" });
        }
        next();
    } catch (error) {
        console.error("Doctor authorization error:", error.message);
        res.status(500).json({ message: "Unable to verify doctor authorization" });
    }
}

router.use(authenticatedDoctor);

// 1. Test Doctor API
router.get("/test", (req, res) => {
    res.json({
        message: "Doctor API is working successfully!"
    });
});

// 2. Get Doctor Profile
router.get("/profile/:id", async (req, res) => {
    try {
        const doctorId = req.params.id;

        const result = await pool.query(
            `SELECT
                d.doctor_id,
                u.full_name,
                u.email,
                u.phone,
                d.specialization,
                d.qualification,
                d.license_number
             FROM doctors d
             JOIN users u ON d.user_id = u.user_id
             WHERE d.doctor_id = $1`,
            [doctorId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Doctor not found"
            });
        }

        res.json({
            message: "Doctor profile retrieved successfully",
            doctor: result.rows[0]
        });

    } catch (error) {
        console.error("Profile Error:", error.message);
        res.status(500).json({
            message: "Server error"
        });
    }
});

// 3. Get Health Camps Assigned to a Doctor
router.get("/camps/:id", async (req, res) => {
    try {
        const doctorId = req.params.id;

        const result = await pool.query(
            `SELECT
                hc.camp_id,
                hc.camp_name,
                hc.location,
                hc.start_datetime,
                hc.end_datetime,
                hc.status,
                d.department_name
             FROM camp_doctors cd
             JOIN health_camps hc
                ON cd.camp_id = hc.camp_id
             LEFT JOIN departments d
                ON cd.department_id = d.department_id
             WHERE cd.doctor_id = $1
             ORDER BY hc.start_datetime`,
            [doctorId]
        );

        res.json({
            message: "Assigned camps retrieved successfully",
            total_camps: result.rows.length,
            camps: result.rows
        });

    } catch (error) {
        console.error("Assigned Camps Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// 4. Get Doctor's Daily Appointments
router.get("/appointments/:id", async (req, res) => {
    try {
        const doctorId = req.params.id;
        const appointmentDate = req.query.date || new Date().toISOString().slice(0, 10);

        const result = await pool.query(
            `SELECT
                a.appointment_id,
                a.appointment_date,
                a.appointment_time,
                a.token_number,
                a.status,
                u.full_name AS patient_name,
                d.department_name
             FROM appointments a
             JOIN patients p
                ON a.patient_id = p.patient_id
             JOIN users u
                ON p.user_id = u.user_id
             LEFT JOIN departments d
                ON a.department_id = d.department_id
             WHERE a.doctor_id = $1
             AND a.appointment_date = $2
             ORDER BY a.appointment_time`,
            [doctorId, appointmentDate]
        );

        res.json({
            message: "Daily appointments retrieved successfully",
            total_appointments: result.rows.length,
            appointments: result.rows
        });

    } catch (error) {
        console.error("Daily Appointments Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});


// 5. Get Patient Medical Records
router.get("/records/:doctorId/:patientId", async (req, res) => {
    try {
        const { doctorId, patientId } = req.params;

        const result = await pool.query(
            `SELECT
                c.consultation_id,
                c.appointment_id,
                c.symptoms,
                c.observations,
                c.diagnosis,
                c.treatment_notes,
                c.follow_up_date,
                c.consultation_date
             FROM consultations c
             JOIN appointments a
                ON c.appointment_id = a.appointment_id
             WHERE a.patient_id = $1
             AND a.doctor_id = $2
             ORDER BY c.consultation_date DESC`,
            [patientId, doctorId]
        );

        res.json({
            message: "Patient medical records retrieved successfully",
            total_records: result.rows.length,
            records: result.rows
        });

    } catch (error) {
        console.error("Medical Records Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// 6. Add Patient Consultation
router.post("/consultation", async (req, res) => {
    try {
        const {
            appointment_id,
            doctor_id,
            symptoms,
            observations,
            diagnosis,
            treatment_notes,
            follow_up_date
        } = req.body;

        if (!appointment_id || !doctor_id || !diagnosis) {
            return res.status(400).json({
                message: "Appointment ID, Doctor ID and Diagnosis are required"
            });
        }

        // Verify that the appointment belongs to this doctor
        const appointment = await pool.query(
            `SELECT appointment_id
             FROM appointments
             WHERE appointment_id = $1
             AND doctor_id = $2
             AND status IN ('pending', 'confirmed')`,
            [appointment_id, doctor_id]
        );

        if (appointment.rows.length === 0) {
            return res.status(404).json({
                message: "Valid appointment not found for this doctor"
            });
        }

        const duplicate = await pool.query(
            `SELECT consultation_id
             FROM consultations
             WHERE appointment_id = $1
             LIMIT 1`,
            [appointment_id]
        );
        if (duplicate.rows.length) {
            return res.status(409).json({
                message: "A consultation already exists for this appointment"
            });
        }

        const result = await pool.query(
            `INSERT INTO consultations (
                appointment_id,
                doctor_id,
                symptoms,
                observations,
                diagnosis,
                treatment_notes,
                follow_up_date
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                appointment_id,
                doctor_id,
                symptoms,
                observations,
                diagnosis,
                treatment_notes,
                follow_up_date || null
            ]
        );

        res.status(201).json({
            message: "Consultation saved successfully",
            consultation: result.rows[0]
        });

    } catch (error) {
        console.error("Consultation Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// 7. Add Prescription
router.post("/prescription", async (req, res) => {
    const client = await pool.connect();

    try {
        const {
            consultation_id,
            notes,
            medicines
        } = req.body;

        if (
            !consultation_id ||
            !Array.isArray(medicines) ||
            medicines.length === 0
        ) {
            return res.status(400).json({
                message: "Consultation ID and medicines are required"
            });
        }

        await client.query("BEGIN");

        const consultation = await client.query(
            `SELECT consultation_id
             FROM consultations
             WHERE consultation_id = $1`,
            [consultation_id]
        );

        if (consultation.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "Consultation not found"
            });
        }

        const prescription = await client.query(
            `INSERT INTO prescriptions (
                consultation_id,
                notes
            )
            VALUES ($1, $2)
            RETURNING *`,
            [consultation_id, notes || null]
        );

        const prescriptionId =
            prescription.rows[0].prescription_id;

        for (const medicine of medicines) {
            await client.query(
                `INSERT INTO prescription_items (
                    prescription_id,
                    medicine_id,
                    dosage,
                    frequency,
                    duration,
                    quantity,
                    instructions
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [
                    prescriptionId,
                    medicine.medicine_id,
                    medicine.dosage,
                    medicine.frequency,
                    medicine.duration,
                    medicine.quantity,
                    medicine.instructions || null
                ]
            );
        }

        await client.query("COMMIT");

        res.status(201).json({
            message: "Prescription saved successfully",
            prescription_id: prescriptionId
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Prescription Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });

    } finally {
        client.release();
    }
});

// 8. Mark Consultation as Completed
router.put("/complete/:appointmentId", async (req, res) => {
    try {
        const appointmentId = req.params.appointmentId;
        const { doctor_id } = req.body;

        if (!doctor_id) {
            return res.status(400).json({
                message: "Doctor ID is required"
            });
        }

        const result = await pool.query(
            `UPDATE appointments
             SET status = 'completed'
             WHERE appointment_id = $1
             AND doctor_id = $2
             AND status IN ('pending', 'confirmed')
             RETURNING *`,
            [appointmentId, doctor_id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Appointment not found or already completed"
            });
        }

        res.json({
            message: "Consultation marked as completed successfully",
            appointment: result.rows[0]
        });

    } catch (error) {
        console.error("Completion Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// 9. Set Doctor Availability
router.post("/availability", async (req, res) => {
    try {
        const {
            doctor_id,
            available_date,
            start_time,
            end_time,
            slot_duration_minutes
        } = req.body;

        if (
            !doctor_id ||
            !available_date ||
            !start_time ||
            !end_time
        ) {
            return res.status(400).json({
                message: "Doctor ID, date, start time and end time are required"
            });
        }

        if (end_time <= start_time) {
            return res.status(400).json({
                message: "End time must be later than start time"
            });
        }

        const result = await pool.query(
            `INSERT INTO doctor_availability (
                doctor_id,
                available_date,
                start_time,
                end_time,
                slot_duration_minutes
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *`,
            [
                doctor_id,
                available_date,
                start_time,
                end_time,
                slot_duration_minutes || 15
            ]
        );

        res.status(201).json({
            message: "Doctor availability added successfully",
            availability: result.rows[0]
        });

    } catch (error) {
        console.error("Availability Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// 10. Get Doctor Availability
router.get("/availability/:id", async (req, res) => {
    try {
        const doctorId = req.params.id;

        const result = await pool.query(
            `SELECT
                availability_id,
                doctor_id,
                available_date,
                start_time,
                end_time,
                slot_duration_minutes
             FROM doctor_availability
             WHERE doctor_id = $1
             ORDER BY available_date, start_time`,
            [doctorId]
        );

        res.json({
            message: "Doctor availability retrieved successfully",
            total_slots: result.rows.length,
            availability: result.rows
        });

    } catch (error) {
        console.error("Get Availability Error:", error.message);

        res.status(500).json({
            message: "Server error"
        });
    }
});


// Doctor dashboard summary
router.get("/dashboard/:id", async (req, res) => {
    try {
        const doctorId = req.params.id;
        const [profile, counts, camps, recentAppointments] = await Promise.all([
            pool.query(`
                SELECT d.doctor_id, u.full_name, u.email, u.phone, d.specialization,
                       d.qualification, d.license_number
                FROM doctors d JOIN users u ON u.user_id = d.user_id
                WHERE d.doctor_id = $1
            `, [doctorId]),
            pool.query(`
                SELECT
                    COUNT(*)::int AS total_appointments,
                    COUNT(*) FILTER (WHERE appointment_date = CURRENT_DATE)::int AS today_appointments,
                    COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_appointments,
                    COUNT(*) FILTER (WHERE appointment_date > CURRENT_DATE AND status IN ('pending','confirmed'))::int AS upcoming_appointments
                FROM appointments
                WHERE doctor_id = $1
            `, [doctorId]),
            pool.query(`
                SELECT hc.* FROM health_camps hc
                JOIN camp_doctors cd ON cd.camp_id = hc.camp_id
                WHERE cd.doctor_id = $1
                ORDER BY hc.start_datetime DESC
            `, [doctorId]),
            pool.query(`
                SELECT a.appointment_id, a.appointment_date, a.appointment_time, a.status,
                       u.full_name AS patient_name
                FROM appointments a
                JOIN patients p ON p.patient_id = a.patient_id
                JOIN users u ON u.user_id = p.user_id
                WHERE a.doctor_id = $1
                ORDER BY a.appointment_date DESC, a.appointment_time DESC
                LIMIT 10
            `, [doctorId])
        ]);
        if (!profile.rows.length) return res.status(404).json({ message: "Doctor not found" });
        res.json({
            profile: profile.rows[0],
            counts: counts.rows[0],
            camps: camps.rows,
            recentAppointments: recentAppointments.rows
        });
    } catch (error) {
        console.error("Doctor dashboard error:", error.message);
        res.status(500).json({ message: "Unable to load doctor dashboard" });
    }
});

// Update doctor profile
router.put("/profile/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const { full_name, phone, specialization, qualification } = req.body;
        if (!full_name?.trim() || !specialization?.trim()) {
            return res.status(400).json({ message: "Name and specialization are required" });
        }
        await client.query("BEGIN");
        const doctor = await client.query("SELECT user_id FROM doctors WHERE doctor_id = $1", [req.params.id]);
        if (!doctor.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Doctor not found" });
        }
        await client.query(
            "UPDATE users SET full_name = $1, phone = $2 WHERE user_id = $3",
            [full_name.trim(), phone?.trim() || null, doctor.rows[0].user_id]
        );
        const updated = await client.query(
            `UPDATE doctors
             SET specialization = $1, qualification = $2
             WHERE doctor_id = $3
             RETURNING *`,
            [specialization.trim(), qualification?.trim() || null, req.params.id]
        );
        await client.query("COMMIT");
        res.json({ message: "Profile updated successfully", doctor: updated.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Doctor profile update error:", error.message);
        res.status(500).json({ message: "Unable to update profile" });
    } finally {
        client.release();
    }
});

// Filtered appointments (date/status optional)
router.get("/appointments-filtered/:id", async (req, res) => {
    try {
        const { date, status } = req.query;
        const conditions = ["a.doctor_id = $1"];
        const values = [req.params.id];
        if (date) {
            values.push(date);
            conditions.push(`a.appointment_date = $${values.length}`);
        }
        if (status) {
            values.push(status);
            conditions.push(`a.status = $${values.length}`);
        }
        const result = await pool.query(`
            SELECT a.appointment_id, a.appointment_date, a.appointment_time, a.token_number,
                   a.status, u.full_name AS patient_name, d.department_name
            FROM appointments a
            JOIN patients p ON p.patient_id = a.patient_id
            JOIN users u ON u.user_id = p.user_id
            LEFT JOIN departments d ON d.department_id = a.department_id
            WHERE ${conditions.join(" AND ")}
            ORDER BY a.appointment_date, a.appointment_time
        `, values);
        res.json({ appointments: result.rows });
    } catch (error) {
        console.error("Filtered appointments error:", error.message);
        res.status(500).json({ message: "Unable to load appointments" });
    }
});

// Prescription lookup
router.get("/prescriptions/:consultationId", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT pr.prescription_id, pr.notes, pr.created_at,
                   pi.prescription_item_id, pi.dosage, pi.frequency, pi.duration,
                   pi.quantity, pi.instructions,
                   m.medicine_id, m.medicine_name
            FROM prescriptions pr
            LEFT JOIN prescription_items pi ON pi.prescription_id = pr.prescription_id
            LEFT JOIN medicines m ON m.medicine_id = pi.medicine_id
            WHERE pr.consultation_id = $1
            ORDER BY pr.created_at DESC
        `, [req.params.consultationId]);
        res.json({ prescriptions: result.rows });
    } catch (error) {
        console.error("Prescriptions lookup error:", error.message);
        res.status(500).json({ message: "Unable to load prescriptions" });
    }
});

router.get("/medicines", async (req, res) => {
    try {
        const search = `%${String(req.query.search || "").trim()}%`;
        const result = await pool.query(
            "SELECT * FROM medicines WHERE medicine_name ILIKE $1 ORDER BY medicine_name LIMIT 100",
            [search]
        );
        res.json({ medicines: result.rows });
    } catch (error) {
        console.error("Medicines error:", error.message);
        res.status(500).json({ message: "Unable to load medicines" });
    }
});

// Availability overlap check and deletion
router.post("/availability-secure", async (req, res) => {
    const { doctor_id, available_date, start_time, end_time, slot_duration_minutes } = req.body;
    if (!doctor_id || !available_date || !start_time || !end_time) {
        return res.status(400).json({ message: "Doctor, date, start time and end time are required" });
    }
    if (start_time >= end_time) {
        return res.status(400).json({ message: "End time must be later than start time" });
    }
    const duration = Number(slot_duration_minutes || 15);
    if (!Number.isInteger(duration) || duration < 5) {
        return res.status(400).json({ message: "Slot duration must be at least 5 minutes" });
    }
    try {
        const overlap = await pool.query(`
            SELECT availability_id FROM doctor_availability
            WHERE doctor_id = $1
              AND available_date = $2
              AND start_time < $4::time
              AND end_time > $3::time
            LIMIT 1
        `, [doctor_id, available_date, start_time, end_time]);
        if (overlap.rows.length) {
            return res.status(409).json({ message: "This availability overlaps another saved entry" });
        }
        const result = await pool.query(
            `INSERT INTO doctor_availability
             (doctor_id, available_date, start_time, end_time, slot_duration_minutes)
             VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [doctor_id, available_date, start_time, end_time, duration]
        );
        res.status(201).json({ availability: result.rows[0] });
    } catch (error) {
        console.error("Availability secure error:", error.message);
        res.status(500).json({ message: "Unable to save availability" });
    }
});

router.delete("/availability/:availabilityId", async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM doctor_availability
             WHERE availability_id = $1 AND doctor_id = $2
             RETURNING *`,
            [req.params.availabilityId, req.authDoctorId]
        );
        if (!result.rows.length) return res.status(404).json({ message: "Availability not found for this doctor" });
        res.json({ message: "Availability deleted" });
    } catch (error) {
        console.error("Delete availability error:", error.message);
        res.status(500).json({ message: "Unable to delete availability" });
    }
});

// JWT-derived Doctor Module APIs. Frontend should use these routes instead of sending IDs.
router.get("/me/dashboard", async (req, res) => {
    try {
        const doctorId = req.authDoctorId;
        const [profile, counts, camps, recentAppointments] = await Promise.all([
            pool.query(`SELECT d.doctor_id, u.full_name, u.email, u.phone, d.specialization,
                               d.qualification, d.license_number
                        FROM doctors d JOIN users u ON u.user_id = d.user_id
                        WHERE d.doctor_id = $1`, [doctorId]),
            pool.query(`SELECT
                         COUNT(*)::int AS total_appointments,
                         COUNT(*) FILTER (WHERE appointment_date = CURRENT_DATE)::int AS today_appointments,
                         COUNT(*) FILTER (WHERE status IN ('pending','confirmed'))::int AS pending_consultations,
                         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_consultations,
                         COUNT(*) FILTER (WHERE appointment_date > CURRENT_DATE AND status IN ('pending','confirmed'))::int AS upcoming_appointments
                       FROM appointments WHERE doctor_id = $1`, [doctorId]),
            pool.query(`SELECT hc.*, d.department_name
                       FROM camp_doctors cd
                       JOIN health_camps hc ON hc.camp_id = cd.camp_id
                       LEFT JOIN departments d ON d.department_id = cd.department_id
                       WHERE cd.doctor_id = $1
                       ORDER BY hc.start_datetime DESC`, [doctorId]),
            pool.query(`SELECT a.appointment_id, a.appointment_date, a.appointment_time, a.status,
                               u.full_name AS patient_name
                        FROM appointments a
                        JOIN patients p ON p.patient_id = a.patient_id
                        JOIN users u ON u.user_id = p.user_id
                        WHERE a.doctor_id = $1
                        ORDER BY a.appointment_date DESC, a.appointment_time DESC LIMIT 10`, [doctorId])
        ]);
        res.json({ profile: profile.rows[0], counts: counts.rows[0], camps: camps.rows, recentAppointments: recentAppointments.rows });
    } catch (error) {
        console.error("Doctor dashboard error:", error.message);
        res.status(500).json({ message: "Unable to load doctor dashboard" });
    }
});

router.get("/me/profile", async (req, res) => {
    try {
        const result = await pool.query(`SELECT d.doctor_id, u.full_name, u.email, u.phone,
                                                d.specialization, d.qualification, d.license_number
                                         FROM doctors d JOIN users u ON u.user_id = d.user_id
                                         WHERE d.doctor_id = $1`, [req.authDoctorId]);
        res.json({ doctor: result.rows[0] });
    } catch (error) {
        res.status(500).json({ message: "Unable to load profile" });
    }
});

router.put("/me/profile", async (req, res) => {
    const client = await pool.connect();
    try {
        const { full_name, phone, specialization, qualification } = req.body;
        if (!full_name?.trim() || !specialization?.trim()) {
            return res.status(400).json({ message: "Name and specialization are required" });
        }
        await client.query("BEGIN");
        const doctor = await client.query("SELECT user_id FROM doctors WHERE doctor_id = $1", [req.authDoctorId]);
        await client.query("UPDATE users SET full_name = $1, phone = $2 WHERE user_id = $3",
            [full_name.trim(), phone?.trim() || null, doctor.rows[0].user_id]);
        const updated = await client.query(`UPDATE doctors SET specialization = $1, qualification = $2
                                            WHERE doctor_id = $3 RETURNING *`,
            [specialization.trim(), qualification?.trim() || null, req.authDoctorId]);
        await client.query("COMMIT");
        res.json({ message: "Profile updated successfully", doctor: updated.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: "Unable to update profile" });
    } finally {
        client.release();
    }
});

router.get("/me/camps", async (req, res) => {
    const result = await pool.query(`SELECT hc.camp_id, hc.camp_name, hc.location, hc.start_datetime,
                                            hc.end_datetime, hc.status, dep.department_name
                                     FROM camp_doctors cd
                                     JOIN health_camps hc ON hc.camp_id = cd.camp_id
                                     LEFT JOIN departments dep ON dep.department_id = cd.department_id
                                     WHERE cd.doctor_id = $1
                                     ORDER BY hc.start_datetime`, [req.authDoctorId]);
    res.json({ camps: result.rows });
});

router.get("/me/appointments", async (req, res) => {
    const date = req.query.date;
    const status = req.query.status;
    const conditions = ["a.doctor_id = $1"];
    const values = [req.authDoctorId];
    if (date) { values.push(date); conditions.push(`a.appointment_date = $${values.length}`); }
    if (status) { values.push(status); conditions.push(`a.status = $${values.length}`); }
    const result = await pool.query(`SELECT a.appointment_id, a.appointment_date, a.appointment_time,
                                            a.token_number, a.status, u.full_name AS patient_name,
                                            p.patient_id, dep.department_name
                                     FROM appointments a
                                     JOIN patients p ON p.patient_id = a.patient_id
                                     JOIN users u ON u.user_id = p.user_id
                                     LEFT JOIN departments dep ON dep.department_id = a.department_id
                                     WHERE ${conditions.join(" AND ")}
                                     ORDER BY a.appointment_date, a.appointment_time`, values);
    res.json({ appointments: result.rows });
});

router.get("/me/records/:patientId", async (req, res) => {
    const patientId = Number(req.params.patientId);
    if (!Number.isInteger(patientId)) return res.status(400).json({ message: "Invalid patient ID" });
    const authorized = await pool.query(`SELECT 1 FROM appointments
                                         WHERE patient_id = $1 AND doctor_id = $2 LIMIT 1`,
        [patientId, req.authDoctorId]);
    if (!authorized.rows.length) return res.status(403).json({ message: "You are not authorized to access this patient's records" });

    const [patient, consultations] = await Promise.all([
        pool.query(`SELECT p.patient_id, p.date_of_birth, p.gender, p.address, u.full_name, u.email, u.phone
                    FROM patients p JOIN users u ON u.user_id = p.user_id
                    WHERE p.patient_id = $1`, [patientId]),
        pool.query(`SELECT c.*, pr.prescription_id, pr.notes AS prescription_notes, pr.prescribed_date,
                           pi.dosage, pi.frequency, pi.duration, pi.quantity, pi.instructions,
                           m.medicine_name
                    FROM consultations c
                    JOIN appointments a ON a.appointment_id = c.appointment_id
                    LEFT JOIN prescriptions pr ON pr.consultation_id = c.consultation_id
                    LEFT JOIN prescription_items pi ON pi.prescription_id = pr.prescription_id
                    LEFT JOIN medicines m ON m.medicine_id = pi.medicine_id
                    WHERE c.doctor_id = $1 AND a.patient_id = $2
                    ORDER BY c.consultation_date DESC`, [req.authDoctorId, patientId])
    ]);
    res.json({ patient: patient.rows[0] || null, consultations: consultations.rows });
});

router.post("/me/consultation", async (req, res) => {
    const { appointment_id, symptoms, observations, diagnosis, treatment_notes, follow_up_date } = req.body;
    const appointmentId = Number(appointment_id);
    if (!Number.isInteger(appointmentId) || !diagnosis?.trim()) {
        return res.status(400).json({ message: "Valid appointment and diagnosis are required" });
    }
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const appointment = await client.query(`SELECT appointment_id FROM appointments
                                               WHERE appointment_id = $1 AND doctor_id = $2
                                               AND status IN ('pending','confirmed') FOR UPDATE`,
            [appointmentId, req.authDoctorId]);
        if (!appointment.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Appointment not found or already completed" });
        }
        const duplicate = await client.query("SELECT consultation_id FROM consultations WHERE appointment_id = $1", [appointmentId]);
        if (duplicate.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "A consultation already exists for this appointment" });
        }
        const result = await client.query(`INSERT INTO consultations
                                           (appointment_id, doctor_id, symptoms, observations, diagnosis, treatment_notes, follow_up_date)
                                           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            [appointmentId, req.authDoctorId, symptoms?.trim() || null, observations?.trim() || null,
             diagnosis.trim(), treatment_notes?.trim() || null, follow_up_date || null]);
        await client.query("COMMIT");
        res.status(201).json({ consultation: result.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: "Unable to save consultation" });
    } finally {
        client.release();
    }
});

router.post("/me/prescription", async (req, res) => {
    const { consultation_id, notes, medicines } = req.body;
    const consultationId = Number(consultation_id);
    if (!Number.isInteger(consultationId) || !Array.isArray(medicines) || !medicines.length) {
        return res.status(400).json({ message: "Consultation and at least one medicine are required" });
    }
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const consultation = await client.query(`SELECT consultation_id FROM consultations
                                                 WHERE consultation_id = $1 AND doctor_id = $2 FOR UPDATE`,
            [consultationId, req.authDoctorId]);
        if (!consultation.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Consultation not found for this doctor" });
        }
        for (const medicine of medicines) {
            if (!Number.isInteger(Number(medicine.medicine_id)) || !medicine.dosage?.trim() ||
                !medicine.frequency?.trim() || !medicine.duration?.trim() ||
                !Number.isInteger(Number(medicine.quantity)) || Number(medicine.quantity) <= 0) {
                await client.query("ROLLBACK");
                return res.status(400).json({ message: "Medicine details are incomplete or invalid" });
            }
        }
        const prescription = await client.query("INSERT INTO prescriptions (consultation_id, notes) VALUES ($1,$2) RETURNING *",
            [consultationId, notes?.trim() || null]);
        for (const medicine of medicines) {
            await client.query(`INSERT INTO prescription_items
                                (prescription_id, medicine_id, dosage, frequency, duration, quantity, instructions)
                                VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [prescription.rows[0].prescription_id, medicine.medicine_id, medicine.dosage.trim(),
                 medicine.frequency.trim(), medicine.duration.trim(), Number(medicine.quantity),
                 medicine.instructions?.trim() || null]);
        }
        await client.query("COMMIT");
        res.status(201).json({ message: "Prescription saved successfully", prescription: prescription.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: "Unable to save prescription" });
    } finally {
        client.release();
    }
});

router.put("/me/appointments/:appointmentId/complete", async (req, res) => {
    const appointmentId = Number(req.params.appointmentId);
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const appointment = await client.query(`UPDATE appointments SET status = 'completed'
                                               WHERE appointment_id = $1 AND doctor_id = $2
                                               AND status IN ('pending','confirmed') RETURNING *`,
            [appointmentId, req.authDoctorId]);
        if (!appointment.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Appointment not found or already completed" });
        }
        await client.query("COMMIT");
        res.json({ message: "Appointment completed successfully", appointment: appointment.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: "Unable to complete appointment" });
    } finally {
        client.release();
    }
});

router.get("/me/medicines", async (req, res) => {
    const search = String(req.query.search || "").trim();
    const result = await pool.query(`SELECT medicine_id, medicine_name, description, unit
                                     FROM medicines
                                     WHERE medicine_name ILIKE $1
                                     ORDER BY medicine_name LIMIT 100`, [`%${search}%`]);
    res.json({ medicines: result.rows });
});

router.get("/me/availability", async (req, res) => {
    const result = await pool.query(`SELECT * FROM doctor_availability
                                     WHERE doctor_id = $1
                                     ORDER BY available_date, start_time`, [req.authDoctorId]);
    res.json({ availability: result.rows });
});

router.post("/me/availability", async (req, res) => {
    const { available_date, start_time, end_time, slot_duration_minutes } = req.body;
    const duration = Number(slot_duration_minutes || 15);
    if (!available_date || !start_time || !end_time) return res.status(400).json({ message: "Date and time range are required" });
    if (start_time >= end_time) return res.status(400).json({ message: "End time must be later than start time" });
    if (!Number.isInteger(duration) || duration < 5) return res.status(400).json({ message: "Slot duration must be at least 5 minutes" });
    const overlap = await pool.query(`SELECT availability_id FROM doctor_availability
                                      WHERE doctor_id = $1 AND available_date = $2
                                      AND start_time < $4::time AND end_time > $3::time LIMIT 1`,
        [req.authDoctorId, available_date, start_time, end_time]);
    if (overlap.rows.length) return res.status(409).json({ message: "This availability overlaps another saved entry" });
    const result = await pool.query(`INSERT INTO doctor_availability
                                     (doctor_id, available_date, start_time, end_time, slot_duration_minutes)
                                     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [req.authDoctorId, available_date, start_time, end_time, duration]);
    res.status(201).json({ message: "Availability added successfully", availability: result.rows[0] });
});

router.delete("/me/availability/:availabilityId", async (req, res) => {
    const result = await pool.query(`DELETE FROM doctor_availability
                                     WHERE availability_id = $1 AND doctor_id = $2 RETURNING *`,
        [req.params.availabilityId, req.authDoctorId]);
    if (!result.rows.length) return res.status(404).json({ message: "Availability not found for this doctor" });
    res.json({ message: "Availability deleted" });
});

export default router;

import express from "express";
import bcrypt from "bcrypt";
import pool from "../db.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = express.Router();
router.use(authenticate, authorize("admin"));

router.get("/dashboard", async (_req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                (SELECT COUNT(*) FROM doctors) AS total_doctors,
                (SELECT COUNT(*) FROM patients) AS total_patients,
                (SELECT COUNT(*) FROM health_camps) AS total_camps,
                (SELECT COUNT(*) FROM appointments) AS total_appointments,
                (SELECT COUNT(*) FROM health_camps WHERE start_datetime > CURRENT_TIMESTAMP) AS upcoming_camps,
                (SELECT COUNT(*) FROM health_camps WHERE status = 'completed') AS completed_camps,
                (SELECT COUNT(*) FROM appointments WHERE status = 'pending') AS pending_appointments
        `);
        res.json({ stats: result.rows[0] });
    } catch (error) {
        console.error("Admin dashboard error:", error.message);
        res.status(500).json({ message: "Unable to load dashboard" });
    }
});

router.get("/doctors", async (req, res) => {
    try {
        const search = `%${String(req.query.search || "").trim()}%`;
        const result = await pool.query(`
            SELECT d.doctor_id, d.specialization, d.qualification, d.license_number,
                   u.full_name, u.email, u.phone
            FROM doctors d
            JOIN users u ON u.user_id = d.user_id
            WHERE u.full_name ILIKE $1 OR u.email ILIKE $1 OR d.specialization ILIKE $1
            ORDER BY u.full_name`,
            [search]
        );
        res.json({ doctors: result.rows });
    } catch (error) {
        console.error("Doctors list error:", error.message);
        res.status(500).json({ message: "Unable to load doctors" });
    }
});

router.post("/doctors", async (req, res) => {
    const client = await pool.connect();
    try {
        const { full_name, email, phone, password, specialization, qualification, license_number } = req.body;
        if (!full_name || !email || !password || !specialization || !license_number) {
            return res.status(400).json({ message: "Name, email, password, specialization and license number are required" });
        }
        await client.query("BEGIN");
        const duplicate = await client.query("SELECT user_id FROM users WHERE email = $1", [email.trim().toLowerCase()]);
        if (duplicate.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "A user with this email already exists" });
        }
        const license = await client.query("SELECT doctor_id FROM doctors WHERE license_number = $1", [license_number.trim()]);
        if (license.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "This license number is already registered" });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await client.query(
            `INSERT INTO users (full_name, email, phone, password_hash, role)
             VALUES ($1, $2, $3, $4, 'doctor') RETURNING user_id`,
            [full_name.trim(), email.trim().toLowerCase(), phone || null, passwordHash]
        );
        const doctor = await client.query(
            `INSERT INTO doctors (user_id, specialization, qualification, license_number)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [user.rows[0].user_id, specialization.trim(), qualification || null, license_number.trim()]
        );
        await client.query("COMMIT");
        res.status(201).json({ doctor: doctor.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Create doctor error:", error.message);
        res.status(500).json({ message: "Unable to create doctor" });
    } finally {
        client.release();
    }
});

router.put("/doctors/:doctorId", async (req, res) => {
    const client = await pool.connect();
    try {
        const { full_name, phone, specialization, qualification } = req.body;
        if (!full_name || !specialization) {
            return res.status(400).json({ message: "Name and specialization are required" });
        }
        await client.query("BEGIN");
        const doctor = await client.query("SELECT user_id FROM doctors WHERE doctor_id = $1", [req.params.doctorId]);
        if (!doctor.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Doctor not found" });
        }
        await client.query("UPDATE users SET full_name = $1, phone = $2 WHERE user_id = $3",
            [full_name.trim(), phone || null, doctor.rows[0].user_id]);
        const updated = await client.query(
            `UPDATE doctors SET specialization = $1, qualification = $2
             WHERE doctor_id = $3 RETURNING *`,
            [specialization.trim(), qualification || null, req.params.doctorId]
        );
        await client.query("COMMIT");
        res.json({ doctor: updated.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Update doctor error:", error.message);
        res.status(500).json({ message: "Unable to update doctor" });
    } finally {
        client.release();
    }
});

router.get("/patients", async (req, res) => {
    try {
        const search = `%${String(req.query.search || "").trim()}%`;
        const result = await pool.query(`
            SELECT p.patient_id, p.date_of_birth, p.gender, p.address,
                   u.full_name, u.email, u.phone
            FROM patients p
            JOIN users u ON u.user_id = p.user_id
            WHERE u.full_name ILIKE $1 OR u.email ILIKE $1
            ORDER BY u.full_name`,
            [search]
        );
        res.json({ patients: result.rows });
    } catch (error) {
        console.error("Patients list error:", error.message);
        res.status(500).json({ message: "Unable to load patients" });
    }
});

router.get("/appointments", async (req, res) => {
    try {
        const { date, doctor_id, patient_id, status } = req.query;
        const clauses = [];
        const values = [];
        const add = value => { values.push(value); return `$${values.length}`; };
        if (date) clauses.push(`a.appointment_date = ${add(date)}`);
        if (doctor_id) clauses.push(`a.doctor_id = ${add(doctor_id)}`);
        if (patient_id) clauses.push(`a.patient_id = ${add(patient_id)}`);
        if (status) clauses.push(`a.status = ${add(status)}`);
        const result = await pool.query(`
            SELECT a.*, du.full_name AS doctor_name, pu.full_name AS patient_name
            FROM appointments a
            LEFT JOIN doctors d ON d.doctor_id = a.doctor_id
            LEFT JOIN users du ON du.user_id = d.user_id
            LEFT JOIN patients p ON p.patient_id = a.patient_id
            LEFT JOIN users pu ON pu.user_id = p.user_id
            ${clauses.length ? "WHERE " + clauses.join(" AND ") : ""}
            ORDER BY a.appointment_date DESC, a.appointment_time DESC`,
            values
        );
        res.json({ appointments: result.rows });
    } catch (error) {
        console.error("Appointments list error:", error.message);
        res.status(500).json({ message: "Unable to load appointments" });
    }
});

router.put("/appointments/:appointmentId/status", async (req, res) => {
    const { status } = req.body;
    if (!["pending", "confirmed", "in_consultation", "completed", "cancelled"].includes(status)) {
        return res.status(400).json({ message: "Invalid appointment status" });
    }
    try {
        const result = await pool.query(
            "UPDATE appointments SET status = $1 WHERE appointment_id = $2 RETURNING *",
            [status, req.params.appointmentId]
        );
        if (!result.rows.length) return res.status(404).json({ message: "Appointment not found" });
        res.json({ appointment: result.rows[0] });
    } catch (error) {
        console.error("Appointment status error:", error.message);
        res.status(500).json({ message: "Unable to update appointment" });
    }
});

router.get("/camps", async (_req, res) => {
    try {
        const result = await pool.query(`
            SELECT hc.*, COALESCE(
                json_agg(json_build_object(
                    'doctor_id', cd.doctor_id,
                    'department_id', cd.department_id
                )) FILTER (WHERE cd.camp_id IS NOT NULL), '[]'
            ) AS assignments
            FROM health_camps hc
            LEFT JOIN camp_doctors cd ON cd.camp_id = hc.camp_id
            GROUP BY hc.camp_id
            ORDER BY hc.start_datetime DESC
        `);
        res.json({ camps: result.rows });
    } catch (error) {
        console.error("Camps list error:", error.message);
        res.status(500).json({ message: "Unable to load camps" });
    }
});

router.post("/camps", async (req, res) => {
    const { camp_name, location, start_datetime, end_datetime, capacity, status } = req.body;
    if (!camp_name || !location || !start_datetime || !end_datetime) {
        return res.status(400).json({ message: "Camp name, location and dates are required" });
    }
    if (new Date(end_datetime) <= new Date(start_datetime)) {
        return res.status(400).json({ message: "End date must be after start date" });
    }
    if (capacity !== undefined && (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)) {
        return res.status(400).json({ message: "Capacity must be a positive integer" });
    }
    try {
        const result = await pool.query(
            `INSERT INTO health_camps (camp_name, location, start_datetime, end_datetime, capacity, status)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [camp_name.trim(), location.trim(), start_datetime, end_datetime, capacity || null, status || "planned"]
        );
        res.status(201).json({ camp: result.rows[0] });
    } catch (error) {
        console.error("Create camp error:", error.message);
        res.status(500).json({ message: "Unable to create camp" });
    }
});

router.put("/camps/:campId", async (req, res) => {
    const { camp_name, location, start_datetime, end_datetime, capacity, status } = req.body;
    if (!camp_name || !location || !start_datetime || !end_datetime) {
        return res.status(400).json({ message: "Camp name, location and dates are required" });
    }
    if (new Date(end_datetime) <= new Date(start_datetime)) {
        return res.status(400).json({ message: "End date must be after start date" });
    }
    try {
        const result = await pool.query(
            `UPDATE health_camps
             SET camp_name = $1, location = $2, start_datetime = $3, end_datetime = $4,
                 capacity = $5, status = $6
             WHERE camp_id = $7 RETURNING *`,
            [camp_name.trim(), location.trim(), start_datetime, end_datetime, capacity || null, status || "planned", req.params.campId]
        );
        if (!result.rows.length) return res.status(404).json({ message: "Camp not found" });
        res.json({ camp: result.rows[0] });
    } catch (error) {
        console.error("Update camp error:", error.message);
        res.status(500).json({ message: "Unable to update camp" });
    }
});

router.post("/camps/:campId/assignments", async (req, res) => {
    const { doctor_id, department_id } = req.body;
    if (!doctor_id) return res.status(400).json({ message: "Doctor is required" });
    try {
        const result = await pool.query(
            `INSERT INTO camp_doctors (camp_id, doctor_id, department_id)
             VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING
             RETURNING *`,
            [req.params.campId, doctor_id, department_id || null]
        );
        if (!result.rows.length) return res.status(409).json({ message: "Doctor is already assigned to this camp" });
        res.status(201).json({ assignment: result.rows[0] });
    } catch (error) {
        console.error("Camp assignment error:", error.message);
        res.status(500).json({ message: "Unable to assign doctor" });
    }
});

router.get("/departments", async (_req, res) => {
    try {
        const result = await pool.query("SELECT * FROM departments ORDER BY department_name");
        res.json({ departments: result.rows });
    } catch (error) {
        console.error("Departments error:", error.message);
        res.status(500).json({ message: "Unable to load departments" });
    }
});

router.post("/departments", async (req, res) => {
    const { department_name, status } = req.body;
    if (!department_name) return res.status(400).json({ message: "Department name is required" });
    try {
        const result = await pool.query(
            "INSERT INTO departments (department_name, status) VALUES ($1, $2) RETURNING *",
            [department_name.trim(), status || "active"]
        );
        res.status(201).json({ department: result.rows[0] });
    } catch (error) {
        if (error.code === "23505") return res.status(409).json({ message: "Department already exists" });
        console.error("Create department error:", error.message);
        res.status(500).json({ message: "Unable to create department" });
    }
});

router.get("/reports", async (req, res) => {
    const { start_date, end_date } = req.query;
    const values = [];
    const clauses = [];
    if (start_date) { values.push(start_date); clauses.push(`appointment_date >= $${values.length}`); }
    if (end_date) { values.push(end_date); clauses.push(`appointment_date <= $${values.length}`); }
    try {
        const appointmentFilter = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
        const [appointments, consultations, camps] = await Promise.all([
            pool.query(`SELECT status, COUNT(*)::int AS count FROM appointments ${appointmentFilter} GROUP BY status`, values),
            pool.query("SELECT COUNT(*)::int AS count FROM consultations"),
            pool.query("SELECT status, COUNT(*)::int AS count FROM health_camps GROUP BY status")
        ]);
        res.json({
            appointments: appointments.rows,
            completed_consultations: consultations.rows[0].count,
            camps: camps.rows
        });
    } catch (error) {
        console.error("Reports error:", error.message);
        res.status(500).json({ message: "Unable to generate report" });
    }
});

export default router;

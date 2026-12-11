import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import pool from "../db.js";

const router = express.Router();

router.post("/register", async (req, res) => {
    const { full_name, email, phone, password, date_of_birth, gender, address } = req.body;
    if (!full_name?.trim() || !email?.trim() || !password) {
        return res.status(400).json({ message: "Name, email and password are required" });
    }
    if (password.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
    }
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const normalizedEmail = email.trim().toLowerCase();
        const existing = await client.query("SELECT user_id FROM users WHERE email = $1", [normalizedEmail]);
        if (existing.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "An account already exists for this email" });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await client.query(
            `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
             VALUES ($1,$2,$3,$4,'patient',true) RETURNING user_id`,
            [full_name.trim(), normalizedEmail, phone?.trim() || null, passwordHash]
        );
        const patient = await client.query(
            `INSERT INTO patients (user_id, date_of_birth, gender, address)
             VALUES ($1,$2,$3,$4) RETURNING *`,
            [user.rows[0].user_id, date_of_birth || null, gender || null, address?.trim() || null]
        );
        await client.query("COMMIT");
        res.status(201).json({ message: "Patient account created successfully", patient: patient.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Patient registration error:", error.message);
        res.status(500).json({ message: "Unable to create patient account" });
    } finally {
        client.release();
    }
});

router.post("/login", async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }
    if (!process.env.JWT_SECRET) {
        return res.status(503).json({ message: "JWT_SECRET is not configured" });
    }

    try {
        const columns = await pool.query(
            `SELECT column_name
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'users'`
        );
        const names = new Set(columns.rows.map(row => row.column_name));
        const emailColumn = names.has("email") ? "email" : (names.has("email_address") ? "email_address" : null);
        const passwordColumn = names.has("password_hash") ? "password_hash" : (names.has("password") ? "password" : null);

        if (!emailColumn || !passwordColumn) {
            return res.status(500).json({ message: "The users table is missing supported login fields" });
        }

        const roleColumn = names.has("role") ? ", role" : "";
        const statusColumn = names.has("is_active") ? ", is_active" : (names.has("active") ? ", active" : "");
        const result = await pool.query(
            `SELECT user_id, full_name, ${emailColumn} AS email, ${passwordColumn} AS password_hash${roleColumn}${statusColumn}
             FROM users
             WHERE ${emailColumn} = $1
             LIMIT 1`,
            [email.trim().toLowerCase()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        const user = result.rows[0];
        if (user.is_active === false || user.active === false) {
            return res.status(403).json({ message: "Your account is inactive" });
        }

        const passwordMatches = await bcrypt.compare(password, user.password_hash);
        if (!passwordMatches) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        let role = String(user.role || "").toLowerCase();
        let doctorId = null;
        if (!role) {
            const doctor = await pool.query("SELECT doctor_id FROM doctors WHERE user_id = $1 LIMIT 1", [user.user_id]);
            role = doctor.rows.length ? "doctor" : "patient";
        }
        if (role === "doctor") {
            const doctor = await pool.query("SELECT doctor_id FROM doctors WHERE user_id = $1 LIMIT 1", [user.user_id]);
            doctorId = doctor.rows[0]?.doctor_id || null;
        }

        const token = jwt.sign(
            { userId: user.user_id, role, email: user.email, name: user.full_name },
            process.env.JWT_SECRET,
            { expiresIn: "8h" }
        );

        res.json({
            message: "Login successful",
            token,
            user: { id: user.user_id, doctorId, name: user.full_name, email: user.email, role }
        });
    } catch (error) {
        console.error("Login error:", error.message);
        res.status(500).json({ message: "Unable to log in" });
    }
});

export default router;

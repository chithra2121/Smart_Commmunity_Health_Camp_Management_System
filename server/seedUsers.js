import bcrypt from "bcrypt";
import pool from "./db.js";
import dotenv from "dotenv";

dotenv.config();

const accounts = [
  {
    fullName: "System Administrator",
    email: "admin@example.com",
    role: "admin",
    password: "password123"
  },
  {
    fullName: "Dr. Sample",
    email: "doctor@example.com",
    role: "doctor",
    password: "password123"
  },
  {
    fullName: "Sample Patient",
    email: "patient@example.com",
    role: "patient",
    password: "password123"
  }
];

try {
  for (const account of accounts) {
    const passwordHash = await bcrypt.hash(account.password, 12);
    await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (email)
       DO UPDATE SET
         full_name = EXCLUDED.full_name,
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         is_active = true`,
      [account.fullName, account.email, passwordHash, account.role]
    );
  }

  console.log("Demo accounts are ready:");
  console.log("  admin@example.com / password123");
  console.log("  doctor@example.com / password123");
  console.log("  patient@example.com / password123");
} finally {
  await pool.end();
}

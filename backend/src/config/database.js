import mysql from "mysql2/promise";

const requiredVariables = [
  "DB_HOST",
  "DB_USER",
  "DB_NAME",
  "SESSION_SECRET",
];

for (const variable of requiredVariables) {
  if (!process.env[variable]) {
    throw new Error(`Missing ${variable} in backend/.env`);
  }
}

if (process.env.SESSION_SECRET.length < 40) {
  throw new Error("SESSION_SECRET must be at least 40 characters long.");
}

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "Z",

  // TiDB Cloud requires TLS for public Starter connections.
  ssl:
    process.env.DB_SSL === "true"
      ? { minVersion: "TLSv1.2" }
      : undefined,
});
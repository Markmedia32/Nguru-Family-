import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../config/database.js";
import {
  clearSession,
  issueSession,
  requireAuth,
} from "../middleware/requireAuth.js";

const router = Router();

function cleanName(value) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, " ")
    : "";
}

function validPassword(value) {
  return typeof value === "string" &&
    value.length >= 10 &&
    value.length <= 200;
}

async function findAttendeeByName(name, connection = pool, lock = false) {
  const lockClause = lock ? " FOR UPDATE" : "";

  const [rows] = await connection.execute(
    `SELECT person_id, full_name
       FROM people
      WHERE LOWER(TRIM(full_name)) = LOWER(TRIM(?))
        AND attendance_status = 'attending'
        AND draw_eligible = TRUE
      LIMIT 1${lockClause}`,
    [name]
  );

  return rows[0] || null;
}

router.post("/status", async (req, res, next) => {
  try {
    const name = cleanName(req.body?.name);

    if (!name) {
      return res.status(400).json({ message: "Enter your full name." });
    }

    const attendee = await findAttendeeByName(name);

    if (!attendee) {
      return res.status(404).json({
        message: "We couldn’t find that name among this year’s attendees.",
      });
    }

    const [accounts] = await pool.execute(
      "SELECT person_id FROM person_accounts WHERE person_id = ? LIMIT 1",
      [attendee.person_id]
    );

    return res.json({ needsSetup: accounts.length === 0 });
  } catch (error) {
    next(error);
  }
});

/*
  First-time setup: the attendee enters their name and chooses a password.
  Setup codes are no longer required.
*/
router.post("/setup", async (req, res, next) => {
  let connection;

  try {
    const name = cleanName(req.body?.name);
    const password = req.body?.password;

    if (!name || !validPassword(password)) {
      return res.status(400).json({
        message: "Enter your name and a password of at least 10 characters.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const attendee = await findAttendeeByName(name, connection, true);

    if (!attendee) {
      await connection.rollback();
      return res.status(404).json({
        message: "We couldn’t find that name among this year’s attendees.",
      });
    }

    const [accounts] = await connection.execute(
      "SELECT person_id FROM person_accounts WHERE person_id = ? FOR UPDATE",
      [attendee.person_id]
    );

    if (accounts.length) {
      await connection.rollback();
      return res.status(409).json({
        message: "This account already has a password. Sign in instead.",
      });
    }

    await connection.execute(
      `INSERT INTO person_accounts (person_id, password_hash)
       VALUES (?, ?)`,
      [attendee.person_id, passwordHash]
    );

    await connection.commit();
    issueSession(res, attendee.person_id);

    return res.json({ ok: true });
  } catch (error) {
    if (connection) await connection.rollback();

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "This account was just set up. Sign in with its password.",
      });
    }

    next(error);
  } finally {
    connection?.release();
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const name = cleanName(req.body?.name);
    const password = req.body?.password;

    if (!name || typeof password !== "string") {
      return res.status(400).json({
        message: "Enter your name and password.",
      });
    }

    const attendee = await findAttendeeByName(name);

    if (!attendee) {
      return res.status(401).json({
        message: "Name or password is incorrect.",
      });
    }

    const [accounts] = await pool.execute(
      `SELECT password_hash
         FROM person_accounts
        WHERE person_id = ?
        LIMIT 1`,
      [attendee.person_id]
    );

    const account = accounts[0];

    if (
      !account ||
      !(await bcrypt.compare(password, account.password_hash))
    ) {
      return res.status(401).json({
        message: "Name or password is incorrect.",
      });
    }

    issueSession(res, attendee.person_id);
    return res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", requireAuth, (req, res) => {
  clearSession(res);
  return res.json({ ok: true });
});

export default router;
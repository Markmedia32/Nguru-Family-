import jwt from "jsonwebtoken";
import { pool } from "../config/database.js";

const cookieName = "nguru_session";

export function issueSession(res, personId) {
  const token = jwt.sign(
    { sub: String(personId) },
    process.env.SESSION_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearSession(res) {
  res.clearCookie(cookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

export async function requireAuth(req, res, next) {
  const token = req.cookies[cookieName];

  if (!token) {
    return res.status(401).json({ message: "Sign in to open your Lockbox." });
  }

  let personId;

  try {
    const decoded = jwt.verify(token, process.env.SESSION_SECRET);
    personId = Number(decoded.sub);

    if (!Number.isInteger(personId) || personId < 1) {
      throw new Error("Invalid session.");
    }
  } catch {
    clearSession(res);
    return res.status(401).json({
      message: "Your session has expired. Sign in again.",
    });
  }

  try {
    const [accounts] = await pool.execute(
      "SELECT person_id FROM person_accounts WHERE person_id = ? LIMIT 1",
      [personId]
    );

    if (!accounts.length) {
      clearSession(res);
      return res.status(401).json({
        message: "Your account needs a new password. Please set one again.",
      });
    }

    req.personId = personId;
    return next();
  } catch (error) {
    return next(error);
  }
}
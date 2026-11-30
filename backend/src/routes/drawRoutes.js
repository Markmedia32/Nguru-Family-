import { Router } from "express";
import { pool } from "../config/database.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();
const eventId = Number(process.env.DRAW_EVENT_ID || 1);

router.post("/my-assignment", requireAuth, async (req, res, next) => {
  try {
    const [events] = await pool.execute(
      `SELECT draw_status
         FROM draw_events
        WHERE draw_event_id = ?
        LIMIT 1`,
      [eventId]
    );

    if (!events.length) {
      return res.status(404).json({ message: "The family draw was not found." });
    }

    if (events[0].draw_status !== "complete") {
      return res.status(409).json({
        message: "The family draw is not ready to reveal yet.",
      });
    }

    const [rows] = await pool.execute(
      `SELECT recipient.full_name AS recipient
         FROM draw_assignments AS assignment
         JOIN people AS recipient
           ON recipient.person_id = assignment.recipient_person_id
         JOIN people AS giver
           ON giver.person_id = assignment.giver_person_id
        WHERE assignment.draw_event_id = ?
          AND assignment.giver_person_id = ?
          AND giver.attendance_status = 'attending'
          AND giver.draw_eligible = TRUE
        LIMIT 1`,
      [eventId, req.personId]
    );

    if (!rows.length) {
      return res.status(404).json({
        message: "Your assignment is not available. Please contact the organizer.",
      });
    }

    res.set("Cache-Control", "no-store");
    return res.json({ recipient: rows[0].recipient });
  } catch (error) {
    next(error);
  }
});

export default router;
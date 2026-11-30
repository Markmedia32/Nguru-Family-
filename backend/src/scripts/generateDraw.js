import "dotenv/config";
import crypto from "node:crypto";
import { pool } from "../config/database.js";

const eventId = Number(process.env.DRAW_EVENT_ID || 1);

const requiredPairs = [
  ["Mark Mutwiri", "Evangeline Kanyiri"],
  ["Grace Kaigongi", "Mark Mutwiri"],
];

function shuffled(items) {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1);
    [result[index], result[swapIndex]] = [
      result[swapIndex],
      result[index],
    ];
  }

  return result;
}

function isAllowed(giverId, recipientId, peopleById, exclusions) {
  const giver = peopleById.get(giverId);
  const recipient = peopleById.get(recipientId);

  if (!giver || !recipient) return false;
  if (giverId === recipientId) return false;

  // A person cannot gift someone in the same family group.
  if (giver.family_group_id === recipient.family_group_id) return false;

  // Children may gift adults. Adults may gift children or adults.
  if (
    giver.person_type === "child" &&
    recipient.person_type === "child"
  ) {
    return false;
  }

  // Includes the special Ruth, Grace and Stephen restrictions.
  if (exclusions.has(`${giverId}:${recipientId}`)) return false;

  return true;
}

function solveAssignments(people, peopleById, exclusions, fixedAssignments) {
  const assigned = new Map(fixedAssignments);
  const takenRecipients = new Set(fixedAssignments.values());

  function search() {
    if (assigned.size === people.length) {
      return true;
    }

    let selectedGiver = null;
    let selectedCandidates = null;

    // Choose the remaining giver with the fewest valid choices.
    for (const giver of people) {
      if (assigned.has(giver.person_id)) continue;

      const candidates = shuffled(
        people
          .filter((recipient) => !takenRecipients.has(recipient.person_id))
          .map((recipient) => recipient.person_id)
          .filter((recipientId) =>
            isAllowed(giver.person_id, recipientId, peopleById, exclusions)
          )
      );

      if (candidates.length === 0) {
        return false;
      }

      if (
        selectedCandidates === null ||
        candidates.length < selectedCandidates.length
      ) {
        selectedGiver = giver.person_id;
        selectedCandidates = candidates;
      }
    }

    for (const recipientId of selectedCandidates || []) {
      assigned.set(selectedGiver, recipientId);
      takenRecipients.add(recipientId);

      if (search()) {
        return true;
      }

      assigned.delete(selectedGiver);
      takenRecipients.delete(recipientId);
    }

    return false;
  }

  return search() ? assigned : null;
}

let connection;

try {
  if (!Number.isInteger(eventId) || eventId < 1) {
    throw new Error("DRAW_EVENT_ID must be a positive number.");
  }

  connection = await pool.getConnection();
  await connection.beginTransaction();

  // Serializes draw generation for this event.
  const [events] = await connection.execute(
    `SELECT draw_status
       FROM draw_events
      WHERE draw_event_id = ?
      FOR UPDATE`,
    [eventId]
  );

  if (!events.length) {
    throw new Error(`Draw event ${eventId} was not found.`);
  }

  if (events[0].draw_status === "complete") {
    throw new Error(
      "This draw is already complete and cannot be rerolled."
    );
  }

  const [people] = await connection.execute(
    `SELECT person_id, full_name, family_group_id, person_type
       FROM people
      WHERE attendance_status = 'attending'
        AND draw_eligible = TRUE
      ORDER BY person_id`
  );

  if (people.length !== 13) {
    throw new Error(
      `Expected 13 eligible attendees, but found ${people.length}. Check attendance and eligibility in phpMyAdmin.`
    );
  }

  const peopleById = new Map(
    people.map((person) => [person.person_id, person])
  );

  const peopleByName = new Map(
    people.map((person) => [
      person.full_name.trim().toLowerCase(),
      person,
    ])
  );

  const [excludedRows] = await connection.execute(
    `SELECT giver_person_id, excluded_recipient_id
       FROM draw_exclusions
      WHERE draw_event_id = ?`,
    [eventId]
  );

  const exclusions = new Set(
    excludedRows.map(
      (row) =>
        `${row.giver_person_id}:${row.excluded_recipient_id}`
    )
  );

  const [savedRows] = await connection.execute(
    `SELECT giver_person_id, recipient_person_id
       FROM draw_assignments
      WHERE draw_event_id = ?`,
    [eventId]
  );

  const fixedAssignments = new Map();
  const reservedRecipients = new Set();

  // Keep and validate any assignments already saved for this event.
  for (const row of savedRows) {
    const giverId = row.giver_person_id;
    const recipientId = row.recipient_person_id;

    if (!isAllowed(giverId, recipientId, peopleById, exclusions)) {
      throw new Error(
        `A saved assignment violates the family rules. Check giver person ID ${giverId}.`
      );
    }

    if (fixedAssignments.has(giverId)) {
      throw new Error("A giver has more than one saved assignment.");
    }

    if (reservedRecipients.has(recipientId)) {
      throw new Error("A recipient has more than one saved giver.");
    }

    fixedAssignments.set(giverId, recipientId);
    reservedRecipients.add(recipientId);
  }

  // Add the two requested fixed pairs if they are not already saved.
  for (const [giverName, recipientName] of requiredPairs) {
    const giver = peopleByName.get(giverName.trim().toLowerCase());
    const recipient = peopleByName.get(recipientName.trim().toLowerCase());

    if (!giver || !recipient) {
      throw new Error(
        `A required fixed pair is missing from the eligible attendee list: ${giverName} → ${recipientName}.`
      );
    }

    const existingRecipient = fixedAssignments.get(giver.person_id);

    if (
      existingRecipient !== undefined &&
      existingRecipient !== recipient.person_id
    ) {
      throw new Error(
        `${giverName} already has a different saved assignment. No changes were made.`
      );
    }

    const existingGiver = [...fixedAssignments.entries()].find(
      ([, savedRecipient]) => savedRecipient === recipient.person_id
    );

    if (existingGiver && existingGiver[0] !== giver.person_id) {
      throw new Error(
        `${recipientName} already has a different saved giver. No changes were made.`
      );
    }

    if (
      !isAllowed(
        giver.person_id,
        recipient.person_id,
        peopleById,
        exclusions
      )
    ) {
      throw new Error(
        `The fixed pair ${giverName} → ${recipientName} conflicts with a family rule.`
      );
    }

    fixedAssignments.set(giver.person_id, recipient.person_id);
    reservedRecipients.add(recipient.person_id);
  }

  const solution = solveAssignments(
    people,
    peopleById,
    exclusions,
    fixedAssignments
  );

  if (!solution || solution.size !== people.length) {
    throw new Error(
      "No complete draw satisfies all the family rules. Nothing was saved."
    );
  }

  const savedGivers = new Set(
    savedRows.map((row) => row.giver_person_id)
  );

  for (const [giverId, recipientId] of solution.entries()) {
    if (savedGivers.has(giverId)) continue;

    await connection.execute(
      `INSERT INTO draw_assignments
         (draw_event_id, giver_person_id, recipient_person_id)
       VALUES (?, ?, ?)`,
      [eventId, giverId, recipientId]
    );
  }

  await connection.execute(
    `UPDATE draw_events
        SET draw_status = 'complete'
      WHERE draw_event_id = ?`,
    [eventId]
  );

  await connection.commit();

  console.log(`Draw ${eventId} is locked with ${solution.size} assignments.`);
  console.log("Each attendee has one giver and one recipient.");
  console.log("The draw is complete and cannot be generated again.");
} catch (error) {
  if (connection) {
    await connection.rollback();
  }

  console.error(error.message);
  process.exitCode = 1;
} finally {
  connection?.release();
  await pool.end();
}
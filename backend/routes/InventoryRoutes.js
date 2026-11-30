const crypto = require("crypto");
const express = require("express");

const router = express.Router();

const getInventory = async (pool) => {
  const [books] = await pool.query(`
    SELECT
      b.accession_id AS id,
      COALESCE(b.isbn, '') AS isbn,
      b.title,
      b.author,
      b.category,
      b.branch,
      COALESCE(b.shelf, '') AS shelf,
      b.total_copies AS copies,
      b.supplied_copies AS supplied,
      COUNT(l.id) AS borrowed,
      DATE_FORMAT(b.updated_at, '%d %b %Y') AS updated
    FROM library_books b
    LEFT JOIN library_loans l ON l.book_id = b.id AND l.returned_at IS NULL
    GROUP BY b.id
    ORDER BY b.title ASC
  `);

  const [loans] = await pool.query(`
    SELECT
      l.loan_code AS id,
      b.accession_id AS bookId,
      l.borrower_name AS borrower,
      l.membership_number AS membership,
      DATE_FORMAT(l.borrowed_on, '%d %b %Y') AS borrowedOn,
      DATE_FORMAT(l.due_date, '%d %b %Y') AS due,
      CASE
        WHEN l.due_date < CURRENT_DATE THEN 'Overdue'
        WHEN l.due_date <= DATE_ADD(CURRENT_DATE, INTERVAL 3 DAY) THEN 'Due soon'
        ELSE 'On loan'
      END AS status
    FROM library_loans l
    INNER JOIN library_books b ON b.id = l.book_id
    WHERE l.returned_at IS NULL
    ORDER BY l.due_date ASC, l.id DESC
  `);

  const [supplies] = await pool.query(`
    SELECT
      s.supply_code AS id,
      b.accession_id AS bookId,
      b.title,
      b.author,
      b.branch,
      s.copies_received AS copies,
      COALESCE(s.supplier_name, '') AS supplier,
      DATE_FORMAT(s.received_on, '%d %b %Y') AS receivedOn
    FROM library_supplies s
    INNER JOIN library_books b ON b.id = s.book_id
    ORDER BY s.received_on DESC, s.id DESC
  `);

  return { books, loans, supplies };
};

router.get("/", async (req, res) => {
  try {
    res.json(await getInventory(req.pool));
  } catch (error) {
    console.error("Error loading library inventory:", error);
    res.status(500).json({ message: "Could not load library inventory." });
  }
});

router.post("/supplies", async (req, res) => {
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const author = typeof req.body.author === "string" ? req.body.author.trim() : "";
  const isbn = typeof req.body.isbn === "string" ? req.body.isbn.trim() : "";
  const category = typeof req.body.category === "string" ? req.body.category.trim() : "";
  const branch = typeof req.body.branch === "string" ? req.body.branch.trim() : "";
  const shelf = typeof req.body.shelf === "string" ? req.body.shelf.trim() : "";
  const supplier = typeof req.body.supplier === "string" ? req.body.supplier.trim() : "";
  const copies = Number(req.body.copies);

  if (!title || !author || !category || !branch || !Number.isSafeInteger(copies) || copies < 1) {
    return res.status(400).json({ message: "Title, author, category, branch and a positive whole number of copies are required." });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await req.pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    let [matches] = isbn
      ? await connection.query("SELECT id, accession_id, title FROM library_books WHERE isbn = ? AND branch = ? LIMIT 1 FOR UPDATE", [isbn, branch])
      : [[]];
    let bookId;

    if (matches.length) {
      const existing = matches[0];
      bookId = existing.id;
      await connection.query(
        "UPDATE library_books SET total_copies = total_copies + ?, supplied_copies = supplied_copies + ?, supplier_name = ? WHERE id = ?",
        [copies, copies, supplier || null, existing.id]
      );
    } else {
      const [result] = await connection.query(
        "INSERT INTO library_books (accession_id, isbn, title, author, category, branch, shelf, total_copies, supplied_copies, supplier_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [`TMP-${crypto.randomBytes(8).toString("hex")}`, isbn || null, title, author, category, branch, shelf || null, copies, copies, supplier || null]
      );
      bookId = result.insertId;
      const accessionId = `NLN-${String(result.insertId).padStart(6, "0")}`;
      await connection.query("UPDATE library_books SET accession_id = ? WHERE id = ?", [accessionId, result.insertId]);
    }

    const supplyCode = `SUP-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    await connection.query(
      "INSERT INTO library_supplies (supply_code, book_id, copies_received, supplier_name, received_on) VALUES (?, ?, ?, ?, CURRENT_DATE)",
      [supplyCode, bookId, copies, supplier || null]
    );

    await connection.commit();
    transactionStarted = false;
    res.status(201).json(await getInventory(req.pool));
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback().catch(() => {});
    console.error("Error recording supplied books:", error);
    res.status(500).json({ message: "Could not record the supplied books." });
  } finally {
    connection?.release();
  }
});

router.post("/loans", async (req, res) => {
  const accessionId = typeof req.body.bookId === "string" ? req.body.bookId.trim() : "";
  const borrower = typeof req.body.borrower === "string" ? req.body.borrower.trim() : "";
  const membership = typeof req.body.membership === "string" ? req.body.membership.trim() : "";
  const due = typeof req.body.due === "string" ? req.body.due.trim() : "";

  const parsedDueDate = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(`${due}T00:00:00.000Z`) : null;
  const validDueDate = parsedDueDate && !Number.isNaN(parsedDueDate.getTime()) && parsedDueDate.toISOString().slice(0, 10) === due;
  if (!accessionId || !borrower || !membership || !validDueDate) {
    return res.status(400).json({ message: "Book, borrower, membership number and a valid due date are required." });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await req.pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [[book]] = await connection.query(
      "SELECT id, title, total_copies FROM library_books WHERE accession_id = ? FOR UPDATE",
      [accessionId]
    );
    if (!book) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ message: "Book title was not found." });
    }

    const [[{ borrowed }]] = await connection.query(
      "SELECT COUNT(*) AS borrowed FROM library_loans WHERE book_id = ? AND returned_at IS NULL",
      [book.id]
    );
    if (Number(borrowed) >= book.total_copies) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ message: "No copies of this title are currently available." });
    }

    const loanCode = `LN-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    await connection.query(
      "INSERT INTO library_loans (loan_code, book_id, borrower_name, membership_number, borrowed_on, due_date) VALUES (?, ?, ?, ?, CURRENT_DATE, ?)",
      [loanCode, book.id, borrower, membership, due]
    );
    await connection.commit();
    transactionStarted = false;
    res.status(201).json(await getInventory(req.pool));
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback().catch(() => {});
    console.error("Error issuing library book:", error);
    res.status(500).json({ message: "Could not issue the selected book." });
  } finally {
    connection?.release();
  }
});

router.post("/loans/:loanCode/return", async (req, res) => {
  let connection;
  try {
    connection = await req.pool.getConnection();
    const [result] = await connection.query(
      "UPDATE library_loans SET returned_at = CURRENT_TIMESTAMP WHERE loan_code = ? AND returned_at IS NULL",
      [req.params.loanCode]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Active loan was not found." });
    }
    res.json(await getInventory(req.pool));
  } catch (error) {
    console.error("Error returning library book:", error);
    res.status(500).json({ message: "Could not return the selected book." });
  } finally {
    connection?.release();
  }
});

module.exports = router;
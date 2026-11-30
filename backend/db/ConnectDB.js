//importing the mysql2/promise for using async await in conenction function and in querys
const mysql = require("mysql2/promise");
const crypto = require("crypto");

const demoBooks = [
  ["NLN-000184", "9789785324106", "Things Fall Apart", "Chinua Achebe", "Nigerian fiction", "Abuja Headquarters", "AF 823.3 ACH", 28, 0],
  ["NLN-000265", "9789788431192", "Half of a Yellow Sun", "Chimamanda Ngozi Adichie", "Nigerian fiction", "Lagos Branch", "AF 823.9 ADI", 19, 0],
  ["NLN-000391", "9789785281272", "The Famished Road", "Ben Okri", "Nigerian fiction", "Abuja Headquarters", "AF 823.9 OKR", 16, 0],
  ["NLN-000427", "9789785916120", "Nigeria: A New History", "Richard Bourne", "History", "Kaduna Branch", "DT Nigeria BOU", 12, 0],
  ["NLN-000588", "9789785912771", "The Joys of Motherhood", "Buchi Emecheta", "Nigerian fiction", "Enugu Branch", "AF 823.9 EME", 22, 0],
  ["NLN-000631", "9789785917098", "A History of the Igbo People", "Elizabeth Isichei", "History", "Enugu Branch", "DT Nigeria ISI", 18, 0],
  ["NLN-000742", "9789785918316", "Nigerian Languages and Literature", "Ayo Bamgbose", "Language", "Abuja Headquarters", "PL 800 BAM", 34, 0],
  ["NLN-000806", "9789786023669", "African Oral Literature", "Isidore Okpewho", "African studies", "Lagos Branch", "PL 800 OKP", 25, 0],
];

const demoLoans = [
  ["NLN-000184", "Amaka Okafor", "NLN-20418", "2026-11-18", "2026-12-02"],
  ["NLN-000265", "Ibrahim Musa", "NLN-18307", "2026-11-17", "2026-12-01"],
  ["NLN-000391", "Ngozi Eze", "NLN-21562", "2026-11-16", "2026-11-30"],
  ["NLN-000427", "Tunde Adebayo", "NLN-17496", "2026-11-15", "2026-11-29"],
  ["NLN-000588", "Fatima Bello", "NLN-19622", "2026-11-14", "2026-11-28"],
  ["NLN-000184", "Chidi Nwosu", "NLN-20873", "2026-11-13", "2026-11-27"],
];

//the async await function which connects to the database using the credentials in the .env files
const ConnectDB = async () => {
  const database = process.env.DB_DATABASE || "national_library";
  const usersTable = process.env.DB_TABLENAME || "users";
  if (!/^[A-Za-z0-9_]+$/.test(database) || !/^[A-Za-z0-9_]+$/.test(usersTable)) {
    throw new Error("DB_DATABASE and DB_TABLENAME must contain only letters, numbers and underscores.");
  }

  const connectionOptions = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: process.env.DB_WAITFORCONNECTIONS !== "false",
    connectionLimit: Number(process.env.DB_CONNECTIONLIMIT || 10),
    queueLimit: Number(process.env.DB_QUEUELIMIT || 0)
  };

  const bootstrap = await mysql.createConnection({
    host: connectionOptions.host,
    port: connectionOptions.port,
    user: connectionOptions.user,
    password: connectionOptions.password,
  });
  try {
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  } finally {
    await bootstrap.end();
  }
  console.log(`Database ${database} created or already exists.`);

  const pool = mysql.createPool({ ...connectionOptions, database });
  console.log(`Connected to database ${database}`);

  // async await query which creates the 'users' table if it doesn't exist and creates table for id, name, email
  await pool.query(`CREATE TABLE IF NOT EXISTS \`${usersTable}\` (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(50) NOT NULL,
        email VARCHAR(100) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  console.log(`${usersTable} table created or already exists.`);

  await pool.query(`CREATE TABLE IF NOT EXISTS library_books (
    id INT AUTO_INCREMENT PRIMARY KEY,
    accession_id VARCHAR(40) NOT NULL UNIQUE,
    isbn VARCHAR(20) NULL,
    title VARCHAR(180) NOT NULL,
    author VARCHAR(140) NOT NULL,
    category VARCHAR(80) NOT NULL,
    branch VARCHAR(120) NOT NULL,
    shelf VARCHAR(80) NULL,
    total_copies INT UNSIGNED NOT NULL,
    supplied_copies INT UNSIGNED NOT NULL DEFAULT 0,
    supplier_name VARCHAR(160) NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_library_books_isbn_branch (isbn, branch)
  ) ENGINE=InnoDB`);

  await pool.query(`CREATE TABLE IF NOT EXISTS library_loans (
    id INT AUTO_INCREMENT PRIMARY KEY,
    loan_code VARCHAR(40) NOT NULL UNIQUE,
    book_id INT NOT NULL,
    borrower_name VARCHAR(120) NOT NULL,
    membership_number VARCHAR(50) NOT NULL,
    borrowed_on DATE NOT NULL,
    due_date DATE NOT NULL,
    returned_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_library_loans_active_book (book_id, returned_at),
    INDEX idx_library_loans_due_date (due_date),
    CONSTRAINT fk_library_loans_book FOREIGN KEY (book_id) REFERENCES library_books(id)
  ) ENGINE=InnoDB`);

  await pool.query(`CREATE TABLE IF NOT EXISTS library_supplies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    supply_code VARCHAR(40) NOT NULL UNIQUE,
    book_id INT NOT NULL,
    copies_received INT UNSIGNED NOT NULL,
    supplier_name VARCHAR(160) NULL,
    received_on DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_library_supplies_received (received_on, id),
    CONSTRAINT fk_library_supplies_book FOREIGN KEY (book_id) REFERENCES library_books(id)
  ) ENGINE=InnoDB`);

  if (process.env.INVENTORY_SEED_DEMO_DATA === "true") {
    const [[{ bookCount }]] = await pool.query("SELECT COUNT(*) AS bookCount FROM library_books");
    if (bookCount === 0) {
      const bookInsert = "INSERT INTO library_books (accession_id, isbn, title, author, category, branch, shelf, total_copies, supplied_copies) VALUES ?";
      await pool.query(bookInsert, [demoBooks]);
      for (const [accessionId, borrower, membership, borrowedOn, dueDate] of demoLoans) {
        const [[book]] = await pool.query("SELECT id FROM library_books WHERE accession_id = ?", [accessionId]);
        const loanCode = `LN-2026-${String(318 - demoLoans.findIndex((loan) => loan[0] === accessionId && loan[1] === borrower)).padStart(3, "0")}`;
        await pool.query(
          "INSERT INTO library_loans (loan_code, book_id, borrower_name, membership_number, borrowed_on, due_date) VALUES (?, ?, ?, ?, ?, ?)",
          [loanCode, book.id, borrower, membership, borrowedOn, dueDate]
        );
      }
      console.log("Seeded the empty inventory with demo catalogue and loan records.");
    }
  }

  // returning pool to further add querys in the database we did till now
  return pool;
};

//exporting the function
module.exports = ConnectDB;

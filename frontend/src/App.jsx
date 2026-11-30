import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import "./styles/App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api/inventory";

const navItems = [
  { label: "Collection", icon: "▤" },
  { label: "Borrowed books", icon: "↗" },
  { label: "New supplies", icon: "＋" },
  { label: "Branches", icon: "⌖" },
];

function App() {
  const [books, setBooks] = useState([]);
  const [loans, setLoans] = useState([]);
  const [supplies, setSupplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeNav, setActiveNav] = useState("Collection");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState("");
  const [bookForm, setBookForm] = useState({ title: "", author: "", isbn: "", category: "Nigerian fiction", branch: "Abuja Headquarters", copies: "", supplier: "" });
  const [loanForm, setLoanForm] = useState({ bookId: "", borrower: "", membership: "", due: "2026-12-14" });

  const applyInventory = (inventory) => {
    setBooks(inventory.books.map((book) => ({
      ...book,
      copies: Number(book.copies),
      borrowed: Number(book.borrowed),
      supplied: Number(book.supplied),
    })));
    setLoans(inventory.loans);
    setSupplies(inventory.supplies);
  };

  const loadInventory = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await axios.get(API_URL);
      applyInventory(data);
    } catch (error) {
      setLoadError(error.response?.data?.message || "Could not connect to the library inventory database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    axios.get(API_URL)
      .then(({ data }) => {
        if (!active) return;
        setBooks(data.books.map((book) => ({
          ...book,
          copies: Number(book.copies),
          borrowed: Number(book.borrowed),
          supplied: Number(book.supplied),
        })));
        setLoans(data.loans);
        setSupplies(data.supplies);
      })
      .catch((error) => {
        if (active) setLoadError(error.response?.data?.message || "Could not connect to the library inventory database.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const totalCopies = books.reduce((sum, book) => sum + book.copies, 0);
  const borrowedCopies = books.reduce((sum, book) => sum + book.borrowed, 0);
  const availableCopies = totalCopies - borrowedCopies;
  const suppliedCopies = supplies.reduce((sum, supply) => sum + Number(supply.copies), 0);
  const categories = [...new Set(books.map((book) => book.category))].sort();
  const bookById = (id) => books.find((book) => book.id === id);

  const visibleBooks = useMemo(() => books.filter((book) => {
    const matchesCategory = category === "All categories" || book.category === category;
    const term = query.trim().toLowerCase();
    const matchesSearch = !term || `${book.id} ${book.isbn} ${book.title} ${book.author} ${book.category} ${book.branch}`.toLowerCase().includes(term);
    const matchesView = activeNav !== "New supplies" || book.supplied > 0;
    return matchesCategory && matchesSearch && matchesView;
  }), [books, category, query, activeNav]);

  const visibleLoans = useMemo(() => loans.filter((loan) => {
    const term = query.trim().toLowerCase();
    const loanBook = books.find((book) => book.id === loan.bookId);
    return !term || `${loan.id} ${loan.borrower} ${loan.membership} ${loanBook?.title || ""}`.toLowerCase().includes(term);
  }), [loans, books, query]);

  const visibleSupplies = useMemo(() => supplies.filter((supply) => {
    const term = query.trim().toLowerCase();
    return !term || `${supply.id} ${supply.title} ${supply.author} ${supply.branch} ${supply.supplier}`.toLowerCase().includes(term);
  }), [supplies, query]);

  const showNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const addSupply = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { data } = await axios.post(`${API_URL}/supplies`, bookForm);
      applyInventory(data);
      showNotice("Supplied copies recorded in the collection");
      setBookForm({ title: "", author: "", isbn: "", category: "Nigerian fiction", branch: "Abuja Headquarters", copies: "", supplier: "" });
      setDialog(null);
      setActiveNav("New supplies");
    } catch (error) {
      showNotice(error.response?.data?.message || "Could not save this supply. Check the backend connection.");
    } finally {
      setSaving(false);
    }
  };

  const recordLoan = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { data } = await axios.post(`${API_URL}/loans`, loanForm);
      applyInventory(data);
      const book = bookById(loanForm.bookId);
      setLoanForm({ bookId: "", borrower: "", membership: "", due: "2026-12-14" });
      setDialog(null);
      setActiveNav("Borrowed books");
      showNotice(`${book?.title || "Book"} issued and recorded`);
    } catch (error) {
      showNotice(error.response?.data?.message || "Could not issue this book. Check the backend connection.");
    } finally {
      setSaving(false);
    }
  };

  const returnBook = async (loan) => {
    try {
      const { data } = await axios.post(`${API_URL}/loans/${encodeURIComponent(loan.id)}/return`);
      applyInventory(data);
      showNotice(`${bookById(loan.bookId)?.title || "Book"} marked as returned`);
    } catch (error) {
      showNotice(error.response?.data?.message || "Could not return this book. Check the backend connection.");
    }
  };

  const exportCsv = () => {
    const rows = activeNav === "Borrowed books"
      ? [["Loan ID", "Title", "Borrower", "Membership", "Borrowed on", "Due date", "Status"], ...visibleLoans.map((loan) => [loan.id, bookById(loan.bookId)?.title || "", loan.borrower, loan.membership, loan.borrowedOn, loan.due, loan.status])]
      : activeNav === "New supplies"
        ? [["Supply ID", "Title", "Author", "Branch", "Copies received", "Supplier", "Received on"], ...visibleSupplies.map((supply) => [supply.id, supply.title, supply.author, supply.branch, supply.copies, supply.supplier, supply.receivedOn])]
      : [["Accession ID", "ISBN", "Title", "Author", "Category", "Branch", "Shelf", "Total copies", "Borrowed", "Available", "Last updated"], ...visibleBooks.map((book) => [book.id, book.isbn, book.title, book.author, book.category, book.branch, book.shelf || "", book.copies, book.borrowed, book.copies - book.borrowed, book.updated])];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `nln-${activeNav === "Borrowed books" ? "loans" : activeNav === "New supplies" ? "supplies" : "collection"}-2026.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const title = activeNav === "Borrowed books" ? "Borrowed books" : activeNav === "New supplies" ? "New supplies" : activeNav === "Branches" ? "Branch holdings" : "Collection overview";
  const description = activeNav === "Borrowed books"
    ? "Track checked-out books, due dates and returns across library branches."
    : activeNav === "New supplies"
      ? "Recent additions received by the National Library of Nigeria."
      : activeNav === "Branches"
        ? "See where catalogued titles and available copies are held."
        : "A live view of catalogued titles, available copies and circulation.";

  return (
    <div className="bookkeeping-app">
      <aside className="sidebar">
        <a className="brand" href="#collection" aria-label="National Library of Nigeria collection home">
          <span className="brand-seal">NL</span>
          <span className="brand-copy"><strong>National Library</strong><small>of Nigeria · Collection</small></span>
        </a>
        <div className="nav-caption">LIBRARY RECORDS</div>
        <nav className="primary-nav" aria-label="Library inventory navigation">
          {navItems.map((item) => <button key={item.label} type="button" className={`nav-link ${activeNav === item.label ? "active" : ""}`} onClick={() => setActiveNav(item.label)}>
            <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>{item.label === "Borrowed books" && <span className="nav-count">{loans.length}</span>}
          </button>)}
        </nav>
        <div className="nav-caption tools-caption">QUICK ACTIONS</div>
        <button type="button" className="nav-link utility-link" onClick={() => setDialog("supply")}><span className="nav-icon" aria-hidden="true">＋</span><span>Record new supply</span></button>
        <div className="sidebar-bottom">
          <div className="fund-status"><span className="status-indicator"/><span><strong>All branches</strong><small>National collection register</small></span><span className="status-chevron">⌄</span></div>
          <div className="profile-row"><span className="profile-avatar">AO</span><span><strong>Library Officer</strong><small>Headquarters · Abuja</small></span><button aria-label="Account options" type="button" className="more-button">···</button></div>
        </div>
      </aside>

      <main className="main-content" id="collection" aria-busy={saving}>
        <header className="topbar">
          <div className="breadcrumbs"><span>Library records</span><span className="breadcrumb-slash">/</span><strong>{activeNav}</strong></div>
          <div className="topbar-right"><span className={`demo-chip ${loadError ? "offline-chip" : ""}`}><span/>{loading ? "CONNECTING" : loadError ? "DATABASE OFFLINE" : "MYSQL CONNECTED"}</span><span className="topbar-divider"/><span className="topbar-date">MON, 30 NOV 2026</span><button className="notification-button" type="button" aria-label="Notifications" onClick={() => showNotice("You are all caught up")}>♧<i/></button><span className="profile-avatar top-avatar">AO</span></div>
        </header>

        <div className="content-wrap">
          <section className="page-heading">
            <div><p className="eyebrow">NATIONAL LIBRARY OF NIGERIA <span>/</span> COLLECTION REGISTER</p><h1>{title}</h1><p className="page-subtitle">{description}</p></div>
            <div className="heading-actions"><button className="secondary-button" type="button" onClick={() => { setLoanForm((current) => ({ ...current, bookId: "" })); setDialog("loan"); }}><span aria-hidden="true">↗</span> Issue a book</button><button className="primary-button" type="button" onClick={() => setDialog("supply")}><span aria-hidden="true">＋</span> Record supply</button></div>
          </section>

          {loadError && <div className="database-error" role="alert"><span><strong>Inventory database unavailable</strong><small>{loadError}</small></span><button type="button" onClick={loadInventory} disabled={loading}>{loading ? "Connecting…" : "Retry connection"}</button></div>}

          <section className="metrics" aria-label="Collection summary">
            <article className="metric balance-metric"><div className="metric-top"><span className="metric-label">TOTAL BOOK COPIES</span><span className="metric-icon balance-icon" aria-hidden="true">▤</span></div><strong>{totalCopies.toLocaleString("en-NG")}</strong><small><span className="trend-positive">{books.length} titles</span><span className="metric-note"> in this register</span></small><div className="balance-line"><span/></div></article>
            <article className="metric"><div className="metric-top"><span className="metric-label">AVAILABLE TO BORROW</span><span className="metric-icon income-icon" aria-hidden="true">✓</span></div><strong>{availableCopies.toLocaleString("en-NG")}</strong><small><span className="metric-note">Across registered titles</span></small><div className="mini-bars income-bars" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></article>
            <article className="metric"><div className="metric-top"><span className="metric-label">CURRENTLY BORROWED</span><span className="metric-icon expense-icon" aria-hidden="true">↗</span></div><strong>{borrowedCopies.toLocaleString("en-NG")}</strong><small><span className="metric-note">{loans.length} active loan records</span></small><div className="mini-bars expense-bars" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></article>
            <article className="metric"><div className="metric-top"><span className="metric-label">COPIES SUPPLIED</span><span className="metric-icon pending-icon" aria-hidden="true">＋</span></div><strong>{suppliedCopies.toLocaleString("en-NG")}</strong><small><span className="pending-note">Recorded</span><span className="metric-note">Copies received into stock</span></small><div className="pending-rule"/></article>
          </section>

          <section className="analysis-grid inventory-analysis" aria-label="Collection summary charts">
            <article className="panel cashflow-panel collection-panel">
              <div className="panel-heading"><div><h2>Collection at a glance</h2><p>Copy availability by status</p></div><span className="chart-caption">{books.length} titles catalogued</span></div>
              <div className="collection-visual"><div className="collection-ring" style={{ "--available": `${totalCopies ? availableCopies / totalCopies * 100 : 0}%` }}><div><strong>{totalCopies.toLocaleString("en-NG")}</strong><span>total copies</span></div></div><div className="collection-key"><div><i className="legend-income"/><span>Available</span><strong>{availableCopies.toLocaleString("en-NG")}</strong></div><div><i className="legend-expense"/><span>On loan</span><strong>{borrowedCopies.toLocaleString("en-NG")}</strong></div><div className="key-note">Circulation is reflected against each title’s registered copy count.</div></div></div>
              <div className="chart-footnote"><span className="chart-foot-dot"/> <strong>Collection register</strong> updated as supplies and returns are recorded <span className="chart-foot-right">MySQL-backed</span></div>
            </article>

            <article className="panel fund-panel branch-panel">
              <div className="panel-heading"><div><h2>Holdings by branch</h2><p>Registered copies across locations</p></div><button type="button" className="quiet-icon" aria-label="View branch holdings" onClick={() => setActiveNav("Branches")}>→</button></div>
              <div className="branch-list">{[...new Set(books.map((book) => book.branch))].map((branch) => {
                const count = books.filter((book) => book.branch === branch).reduce((sum, book) => sum + book.copies, 0);
                const available = books.filter((book) => book.branch === branch).reduce((sum, book) => sum + book.copies - book.borrowed, 0);
                return <div className="branch-row" key={branch}><span className="branch-mark">⌖</span><span className="branch-name">{branch}</span><span className="branch-count">{count} copies</span><span className="branch-available">{available} avail.</span><div className="branch-meter"><i style={{ width: `${totalCopies ? count / totalCopies * 100 : 0}%` }}/></div></div>;
              })}</div>
              <button className="panel-link" type="button" onClick={() => setActiveNav("Branches")}>View branch register <span>→</span></button>
            </article>
          </section>

          {activeNav === "New supplies" && <section className="panel ledger-panel acquisition-ledger" aria-label="Book supply history">
            <div className="ledger-toolbar"><div><h2>Supply history</h2><p>Each receipt recorded against its title and receiving branch</p></div><div className="ledger-tools"><label className="search-box"><span aria-hidden="true">⌕</span><span className="sr-only">Search supplied records</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search supplies"/></label><button className="export-button" type="button" onClick={exportCsv}><span aria-hidden="true">↓</span> Export</button></div></div>
            <div className="table-scroll"><table className="ledger-table inventory-table supply-table"><thead><tr><th>SUPPLY ID</th><th>TITLE / AUTHOR</th><th>RECEIVING BRANCH</th><th className="copies-heading">COPIES RECEIVED</th><th>SUPPLIER / DONOR</th><th>RECEIVED</th></tr></thead><tbody>{visibleSupplies.map((supply) => <tr key={supply.id}><td className="reference-cell">{supply.id}</td><td><strong className="entry-description">{supply.title}</strong><small className="entry-payee">{supply.author}</small></td><td className="date-cell">{supply.branch}</td><td className="copies-cell">{supply.copies}</td><td className="date-cell">{supply.supplier || "Not recorded"}</td><td className="date-cell">{supply.receivedOn}</td></tr>)}</tbody></table>{visibleSupplies.length === 0 && <div className="no-results">No supply records match this search.</div>}</div>
            <footer className="ledger-footer"><span><strong>{visibleSupplies.length}</strong> supply records · <strong>{suppliedCopies.toLocaleString("en-NG")}</strong> total copies received</span></footer>
          </section>}

          <section className={`panel ledger-panel ${activeNav === "New supplies" ? "supplies-view" : ""}`} aria-label={activeNav === "Borrowed books" ? "Active loans" : "Book collection register"}>
            <div className="ledger-toolbar"><div><h2>{activeNav === "Borrowed books" ? "Active loans" : activeNav === "New supplies" ? "Recently supplied titles" : activeNav === "Branches" ? "Branch collection register" : "Book collection"}</h2><p>{activeNav === "Borrowed books" ? "Books currently with readers, including due dates" : "Catalogued titles, copy counts and shelf locations"}</p></div><div className="ledger-tools"><label className="search-box"><span aria-hidden="true">⌕</span><span className="sr-only">Search books and borrowers</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={activeNav === "Borrowed books" ? "Search loans or readers" : "Search title, author or ISBN"}/></label>{activeNav !== "Borrowed books" && <label className="filter-select"><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option>All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>}<button className="export-button" type="button" onClick={exportCsv}><span aria-hidden="true">↓</span> Export</button></div></div>
            {activeNav === "Borrowed books" ? <div className="table-scroll"><table className="ledger-table inventory-table loans-table"><thead><tr><th>LOAN ID</th><th>BOOK TITLE</th><th>BORROWER</th><th>ISSUED</th><th>DUE DATE</th><th>STATUS</th><th className="amount-heading">RETURN</th></tr></thead><tbody>{visibleLoans.map((loan) => <tr key={loan.id}><td className="reference-cell">{loan.id}</td><td><strong className="entry-description">{bookById(loan.bookId)?.title || "Unknown title"}</strong><small className="entry-payee">{bookById(loan.bookId)?.id}</small></td><td><strong className="entry-description">{loan.borrower}</strong><small className="entry-payee">{loan.membership}</small></td><td className="date-cell">{loan.borrowedOn}</td><td className="date-cell">{loan.due}</td><td><span className={`status-pill ${loan.status === "Overdue" ? "pending" : loan.status === "Due soon" ? "received" : "approved"}`}><i/>{loan.status}</span></td><td className="amount-cell"><button className="return-button" type="button" onClick={() => returnBook(loan)}>Mark returned</button></td></tr>)}</tbody></table>{visibleLoans.length === 0 && <div className="no-results">No active loans match this search.</div>}</div> : <div className="table-scroll"><table className="ledger-table inventory-table"><thead><tr><th>ACCESSION ID</th><th>TITLE / AUTHOR</th><th>CATEGORY</th><th>BRANCH / SHELF</th><th className="copies-heading">TOTAL</th><th className="copies-heading">BORROWED</th><th className="copies-heading">AVAILABLE</th><th>UPDATED</th><th className="amount-heading">ACTION</th></tr></thead><tbody>{visibleBooks.map((book) => <tr key={book.id}><td className="reference-cell">{book.id}<small className="entry-category">ISBN {book.isbn}</small></td><td><strong className="entry-description">{book.title}</strong><small className="entry-payee">{book.author}</small></td><td><span className="fund-tag">{book.category}</span>{book.supplied > 0 && <small className="entry-category">+{book.supplied} supplied</small>}</td><td><strong className="entry-description">{book.branch}</strong><small className="entry-payee">{book.shelf || "Shelf not assigned"}</small></td><td className="copies-cell">{book.copies}</td><td className="copies-cell">{book.borrowed}</td><td className="copies-cell available-cell">{book.copies - book.borrowed}</td><td className="date-cell">{book.updated}</td><td className="amount-cell"><button className="row-issue-button" type="button" disabled={book.copies <= book.borrowed} onClick={() => { setLoanForm((current) => ({ ...current, bookId: book.id })); setDialog("loan"); }}>Issue</button></td></tr>)}</tbody></table>{visibleBooks.length === 0 && <div className="no-results">No books match this search.</div>}</div>}
            <footer className="ledger-footer"><span>Showing <strong>{activeNav === "Borrowed books" ? visibleLoans.length : visibleBooks.length}</strong> {activeNav === "Borrowed books" ? "active loans" : "of"} {activeNav === "Borrowed books" ? "" : <><strong>{books.length}</strong> titles</>}</span><button type="button" className="panel-link" onClick={() => setActiveNav(activeNav === "Borrowed books" ? "Collection" : "Borrowed books")}>{activeNav === "Borrowed books" ? "View collection" : `View ${loans.length} active loans`} <span>→</span></button></footer>
          </section>
          <footer className="page-footer"><span>National Library of Nigeria <i/> Collection & Circulation Register</span><span>{loadError ? "Database connection required" : "Records stored in MySQL"}</span></footer>
        </div>
      </main>

      {notice && <div className="notice" role="status">{notice}</div>}
      {dialog === "supply" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}><section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="supply-title"><div className="modal-heading"><div><p className="eyebrow">COLLECTION REGISTER · NEW ACQUISITION</p><h2 id="supply-title">Record books supplied</h2><p className="modal-subtitle">Add new titles or add copies to an existing ISBN.</p></div><button type="button" className="modal-close" aria-label="Close dialog" onClick={() => setDialog(null)}>×</button></div><form onSubmit={addSupply}><div className="form-grid"><label className="field-label full-field">Book title<input required maxLength="140" value={bookForm.title} onChange={(event) => setBookForm({ ...bookForm, title: event.target.value })} placeholder="Title as printed on the book"/></label><label className="field-label">Author / editor<input required maxLength="100" value={bookForm.author} onChange={(event) => setBookForm({ ...bookForm, author: event.target.value })} placeholder="Author name"/></label><label className="field-label">ISBN<input value={bookForm.isbn} onChange={(event) => setBookForm({ ...bookForm, isbn: event.target.value })} placeholder="ISBN-13, if available"/></label><label className="field-label">Copies received<input required type="number" min="1" step="1" value={bookForm.copies} onChange={(event) => setBookForm({ ...bookForm, copies: event.target.value })} placeholder="Number of copies"/></label><label className="field-label">Category<select value={bookForm.category} onChange={(event) => setBookForm({ ...bookForm, category: event.target.value })}><option>Nigerian fiction</option><option>History</option><option>African studies</option><option>Language</option><option>Reference</option><option>Children&apos;s books</option><option>Other</option></select></label><label className="field-label">Receiving branch<select value={bookForm.branch} onChange={(event) => setBookForm({ ...bookForm, branch: event.target.value })}><option>Abuja Headquarters</option><option>Lagos Branch</option><option>Kaduna Branch</option><option>Enugu Branch</option><option>Port Harcourt Branch</option></select></label><label className="field-label">Supplier / donor<input value={bookForm.supplier} onChange={(event) => setBookForm({ ...bookForm, supplier: event.target.value })} placeholder="Optional"/></label></div><div className="modal-actions"><button className="secondary-button" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" type="submit">Add to collection <span>→</span></button></div></form></section></div>}
      {dialog === "loan" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}><section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="loan-title"><div className="modal-heading"><div><p className="eyebrow">CIRCULATION DESK · BOOK LOAN</p><h2 id="loan-title">Issue a book</h2><p className="modal-subtitle">Record the reader and expected return date.</p></div><button type="button" className="modal-close" aria-label="Close dialog" onClick={() => setDialog(null)}>×</button></div><form onSubmit={recordLoan}><div className="form-grid"><label className="field-label full-field">Book title<select required value={loanForm.bookId} onChange={(event) => setLoanForm({ ...loanForm, bookId: event.target.value })}><option value="">Select an available title</option>{books.filter((book) => book.copies > book.borrowed).map((book) => <option key={book.id} value={book.id}>{book.title} · {book.copies - book.borrowed} available</option>)}</select></label><label className="field-label">Borrower name<input required maxLength="100" value={loanForm.borrower} onChange={(event) => setLoanForm({ ...loanForm, borrower: event.target.value })} placeholder="Reader's full name"/></label><label className="field-label">Membership number<input required maxLength="40" value={loanForm.membership} onChange={(event) => setLoanForm({ ...loanForm, membership: event.target.value })} placeholder="e.g. NLN-24018"/></label><label className="field-label">Due date<input required type="date" value={loanForm.due} onChange={(event) => setLoanForm({ ...loanForm, due: event.target.value })}/></label></div><div className="modal-actions"><button className="secondary-button" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" type="submit" disabled={!loanForm.bookId}>Confirm loan <span>→</span></button></div></form></section></div>}
    </div>
  );
}

export default App;
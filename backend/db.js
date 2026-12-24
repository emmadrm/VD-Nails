const { Pool, types } = require('pg');
require('dotenv').config();

// Το DATE column επιστρέφεται ως ωμό string 'YYYY-MM-DD' αντί για JS Date,
// ώστε να μην εφαρμόζεται μετατροπή ζώνης ώρας (η προεπιλογή του pg μετατοπίζει
// την ημερομηνία κατά μία μέρα σε ζώνες ώρας μπροστά από UTC, π.χ. Europe/Athens).
types.setTypeParser(1082, (val) => val);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const initDatabase = async () => {
  try {
    // 1. ΠΙΝΑΚΑΣ: Προϊόντα
    await pool.query(`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        price DECIMAL(10,2) NOT NULL,
        image_url TEXT,
        stock INT DEFAULT 10,
        category VARCHAR(100) NOT NULL DEFAULT 'Γενικά',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS category VARCHAR(100) NOT NULL DEFAULT 'Γενικά';`);

    // 2. ΠΙΝΑΚΑΣ: Παραγγελίες
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        client_name VARCHAR(255) NOT NULL,
        client_email VARCHAR(255) NOT NULL,
        client_phone VARCHAR(20) NOT NULL,
        products JSONB NOT NULL,
        boxnow_locker TEXT NOT NULL,
        total_amount DECIMAL(10,2) NOT NULL,
        payment_status VARCHAR(50) DEFAULT 'pending',
        status VARCHAR(20) DEFAULT 'pending',
        shipped BOOLEAN DEFAULT FALSE,
        stripe_payment_intent_id VARCHAR(255),
        user_id INT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_link TEXT;`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_notes TEXT;`);

    // Στοιχεία παραγγελίας/ραντεβού που περιμένουν online πληρωμή. Αποθηκεύονται πριν τη χρέωση,
    // ώστε το Stripe webhook να ολοκληρώνει την καταχώρηση ακόμα κι αν ο πελάτης κλείσει τον browser.
    // result: το τελικό αποτέλεσμα της καταχώρησης (καταγράφεται μία φορά ανά πληρωμή).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pending_checkouts (
        payment_intent_id VARCHAR(255) PRIMARY KEY,
        type VARCHAR(20) NOT NULL,
        payload JSONB NOT NULL,
        result JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP
      );
    `);

    // 3. ΠΙΝΑΚΑΣ: Ραντεβού
    await pool.query(`
      CREATE TABLE IF NOT EXISTS appointments (
        id SERIAL PRIMARY KEY,
        client_name VARCHAR(255) NOT NULL,
        client_email VARCHAR(255) NOT NULL,
        client_phone VARCHAR(20) NOT NULL,
        service_name VARCHAR(150) NOT NULL,
        appointment_date DATE NOT NULL,
        appointment_time VARCHAR(50) NOT NULL,
        payment_type VARCHAR(50) NOT NULL,
        service_price NUMERIC(10,2) NOT NULL,
        payment_status VARCHAR(50) DEFAULT 'pending',
        duration INT DEFAULT NULL,
        status VARCHAR(20) DEFAULT 'confirmed',
        stripe_payment_intent_id VARCHAR(255),
        user_id INT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    // Δεν στέλνουμε πλέον email επιβεβαίωσης για ραντεβού (μόνο SMS) — επιτρέπουμε το email
    // να λείπει, ώστε ο admin να μπορεί να κλείνει ραντεβού για πελάτες χωρίς λογαριασμό/email ακόμα.
    await pool.query(`ALTER TABLE appointments ALTER COLUMN client_email DROP NOT NULL;`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10,2);`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS completion_payment_method VARCHAR(20);`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS appointment_notes TEXT;`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS confirmation_sms_enabled BOOLEAN NOT NULL DEFAULT TRUE;`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reminder_sms_sent_at TIMESTAMP;`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS deleted_appointments (
        appointment_id INTEGER PRIMARY KEY,
        appointment_data JSONB NOT NULL,
        deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 4. ΠΙΝΑΚΑΣ: Υπηρεσίες (Περιλαμβάνει πλέον description)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS services (
        id SERIAL PRIMARY KEY,
        category VARCHAR(100) NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        price DECIMAL(10,2) NOT NULL,
        duration_minutes INT DEFAULT 60
      );
    `);

    // 5. ΠΙΝΑΚΑΣ: Διαθέσιμες Ώρες
    await pool.query(`
      CREATE TABLE IF NOT EXISTS time_slots (
        id SERIAL PRIMARY KEY,
        slot_date DATE NOT NULL,
        slot_time TIME NOT NULL,
        is_booked BOOLEAN DEFAULT FALSE,
        UNIQUE(slot_date, slot_time)
      );
    `);

    // 5b. ΠΙΝΑΚΑΣ: Ειδικό Ωράριο Λειτουργίας ανά Ημερομηνία (override του προεπιλεγμένου ωραρίου)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS business_hours (
        id SERIAL PRIMARY KEY,
        date DATE NOT NULL UNIQUE,
        open_time TIME NOT NULL,
        close_time TIME NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`
      UPDATE business_hours
      SET close_time = '19:00'
      WHERE date >= CURRENT_DATE
        AND EXTRACT(ISODOW FROM date) = 1
        AND open_time = '11:00'
        AND close_time = '18:00';
    `);

    // 6. ΠΙΝΑΚΑΣ: Χρήστες
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        phone VARCHAR(20) NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    // Επιτρέπουμε "πελάτες-πρόχειρα" (δημιουργημένους από τον admin, με όνομα+τηλέφωνο μόνο):
    // χωρίς email/κωδικό δεν μπορούν να συνδεθούν, μέχρι να κάνουν οι ίδιοι εγγραφή.
    await pool.query(`ALTER TABLE users ALTER COLUMN email DROP NOT NULL;`);
    await pool.query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS appointment_blacklist (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(20) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES users(id) ON DELETE CASCADE,
        token VARCHAR(128) NOT NULL UNIQUE,
        expires_at TIMESTAMP NOT NULL,
        used BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Αρχικές τιμές για Υπηρεσίες αν είναι άδειες
    const serviceCheck = await pool.query('SELECT COUNT(*) FROM services');
    if (parseInt(serviceCheck.rows[0].count) === 0) {
      await pool.query(`
        INSERT INTO services (category, name, description, price, duration_minutes) VALUES
        ('Χέρια', 'Μανικιούρ Απλό', 'Καθαρισμός επωνυχίων και περιποίηση νυχιών.', 15.00, 60),
        ('Χέρια', 'Μανικιούρ Ημιμόνιμο', 'Το κλασικό μανικιούρ με διάρκεια χρώματος έως 3 εβδομάδες.', 20.00, 90),
        ('Χέρια', 'Gel / Ακρυλικό', 'Ενίσχυση για τέλειο σχήμα και μεγάλη αντοχή.', 35.00, 120),
        ('Πόδια', 'Πεντικιούρ Απλό', 'Περιποίηση πέλματος και νυχιών.', 20.00, 60);
      `);
    }

    // Κάθε πληρωμή Stripe μπορεί να καταχωρηθεί μόνο μία φορά (προστασία από επανάληψη/ταυτόχρονα αιτήματα)
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS stripe_payment_intent_id VARCHAR(255);`);
    await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS stripe_payment_intent_id VARCHAR(255);`);
    for (const table of ['orders', 'appointments']) {
      try {
        await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS ${table}_stripe_pi_unique ON ${table} (stripe_payment_intent_id) WHERE stripe_payment_intent_id IS NOT NULL;`);
      } catch (idxErr) {
        console.error(`⚠️ Δεν δημιουργήθηκε μοναδικό index πληρωμών στον πίνακα ${table} (υπάρχουν διπλές εγγραφές;):`, idxErr.message);
      }
    }

    console.log("✅ Η βάση δεδομένων είναι ενημερωμένη και έτοιμη!");
  } catch (err) {
    console.error("❌ Σφάλμα αρχικοποίησης βάσης:", err);
  }
};

module.exports = pool;
module.exports.initDatabase = initDatabase;
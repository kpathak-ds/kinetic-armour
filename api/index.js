// Suppress Node.js experimental warnings for SQLite
const originalEmitWarning = process.emitWarning;
process.emitWarning = function (warning, ...args) {
  if (typeof warning === 'string' && warning.includes('SQLite')) {
    return;
  }
  if (warning instanceof Error && warning.message && warning.message.includes('SQLite')) {
    return;
  }
  originalEmitWarning.call(process, warning, ...args);
};

require('dotenv').config();
const express = require('express');
const { DatabaseSync } = require('node:sqlite');
const nodemailer = require('nodemailer');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize Database (Use /tmp on Vercel read-only filesystem, parent dir locally)
const dbPath = process.env.VERCEL
  ? path.join('/tmp', 'database.sqlite')
  : path.join(__dirname, '..', 'database.sqlite');
const db = new DatabaseSync(dbPath);

// Create tables if they don't exist
db.exec(`
  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    email TEXT NOT NULL,
    height INTEGER NOT NULL,
    weight INTEGER NOT NULL,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL,
    payment_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    mobile TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Configure Nodemailer SMTP Transporter
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.EMAIL_PORT) || 465,
  secure: process.env.EMAIL_SECURE === 'true' || true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static assets from parent folder
app.use(express.static(path.join(__dirname, '..')));

// Route to serve index.html by default
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// API - Register Membership (Join Form)
app.post('/api/join', (req, res) => {
  try {
    const { username, email, height, weight, age, gender, payment_id } = req.body;

    if (!username || !email || !height || !weight || !age || !gender) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }

    const insertStmt = db.prepare(`
      INSERT INTO members (username, email, height, weight, age, gender, payment_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    
    insertStmt.run(username, email, parseInt(height), parseInt(weight), parseInt(age), gender, payment_id || null);

    res.json({ success: true, message: 'Registration saved successfully!' });
  } catch (error) {
    console.error('Error saving registration:', error);
    res.status(500).json({ success: false, message: 'Database error occurred.' });
  }
});

// API - Send Contact Message & Email Notification
app.post('/api/contact', (req, res) => {
  try {
    const { name, email, mobile, message } = req.body;

    if (!name || !email || !mobile || !message) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }

    const insertStmt = db.prepare(`
      INSERT INTO messages (name, email, mobile, message)
      VALUES (?, ?, ?, ?)
    `);

    insertStmt.run(name, email, mobile, message);

    // Asynchronously send email notification
    sendEmailNotification(name, email, mobile, message);

    res.json({ success: true, message: 'Message sent successfully!' });
  } catch (error) {
    console.error('Error saving message:', error);
    res.status(500).json({ success: false, message: 'Database error occurred.' });
  }
});

// API - Retrieve Data for Admin Dashboard
app.get('/api/admin/data', (req, res) => {
  try {
    const membersQuery = db.prepare('SELECT * FROM members ORDER BY created_at DESC');
    const members = membersQuery.all();

    const messagesQuery = db.prepare('SELECT * FROM messages ORDER BY created_at DESC');
    const messages = messagesQuery.all();

    res.json({ success: true, data: { members, messages } });
  } catch (error) {
    console.error('Error fetching admin data:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch data.' });
  }
});

// Helper: Send HTML email notifications
function sendEmailNotification(name, email, mobile, message) {
  // If email configuration variables are not set, log and skip gracefully
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.log('Email notification skipped: EMAIL_USER or EMAIL_PASS not configured in .env');
    return;
  }

  const recipient = process.env.EMAIL_TO || process.env.EMAIL_USER;

  const mailOptions = {
    from: `"KineticArmor Contact Alert" <${process.env.EMAIL_USER}>`,
    to: recipient,
    subject: `New Gym Inquiry from ${name}`,
    text: `You have received a new contact submission from your gym website:\n\n` +
          `Name: ${name}\n` +
          `Email: ${email}\n` +
          `Mobile: ${mobile}\n\n` +
          `Message:\n${message}\n`,
    html: `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 25px; border: 1px solid rgba(0,0,0,0.1); border-radius: 12px; background-color: #ffffff; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
        <h2 style="color: #ff4d24; border-bottom: 2px solid #ff4d24; padding-bottom: 12px; margin-top: 0; font-size: 22px; font-weight: 700;">New Contact Form Message</h2>
        <p style="font-size: 15px; color: #4b5563; line-height: 1.5;">You have received a new message submission from the KineticArmor website contact form:</p>
        
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px;">
          <tr>
            <td style="padding: 10px 0; font-weight: bold; border-bottom: 1px solid #f3f4f6; color: #374151; width: 120px;">Sender Name:</td>
            <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; color: #1f2937;">${name}</td>
          </tr>
          <tr>
            <td style="padding: 10px 0; font-weight: bold; border-bottom: 1px solid #f3f4f6; color: #374151;">Email:</td>
            <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; color: #1f2937;"><a href="mailto:${email}" style="color: #ff4d24; text-decoration: none;">${email}</a></td>
          </tr>
          <tr>
            <td style="padding: 10px 0; font-weight: bold; border-bottom: 1px solid #f3f4f6; color: #374151;">Mobile Number:</td>
            <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; color: #1f2937;">${mobile}</td>
          </tr>
        </table>
        
        <div style="background-color: #f9fafb; padding: 18px; border-left: 4px solid #ff4d24; border-radius: 8px; margin-top: 15px;">
          <p style="font-weight: bold; margin-top: 0; color: #4b5563; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Message Details:</p>
          <p style="white-space: pre-wrap; margin-bottom: 0; color: #1f2937; line-height: 1.6; font-size: 14px;">${message}</p>
        </div>
        
        <p style="font-size: 11px; color: #9ca3af; text-align: center; margin-top: 35px; border-top: 1px solid #f3f4f6; padding-top: 20px; letter-spacing: 0.5px;">
          This message has also been saved to your local administration database. Sent from KineticArmor Gym Backend.
        </p>
      </div>
    `
  };

  transporter.sendMail(mailOptions, (error, info) => {
    if (error) {
      console.error('Error sending email notification:', error);
    } else {
      console.log('Email notification sent successfully:', info.messageId);
    }
  });
}

// Start Server (Only listen locally, bypass in Vercel Serverless environment)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
  });
}

// Export the Express app for Vercel Serverless runtime
module.exports = app;

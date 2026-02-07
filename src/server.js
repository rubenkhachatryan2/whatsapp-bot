require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const twilio = require('twilio');

const db = require('./db/database');
const ConversationHandler = require('./bot/ConversationHandler');
const whatsappRoutes = require('./routes/whatsapp');
const adminRoutes = require('./routes/admin');
const scanRoutes = require('./routes/scan');

// ── Initialize ──
const app = express();
const PORT = process.env.PORT || 3000;

// Initialize database
db.getDb();
console.log('✅ Database initialized');

// Initialize Twilio client
let twilioClient = null;
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_ACCOUNT_SID !== 'your_account_sid_here') {
  twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  console.log('✅ Twilio client initialized');
} else {
  console.log('⚠️  Twilio not configured — running in test mode');
}

// Initialize conversation handler
const conversationHandler = new ConversationHandler(twilioClient);
whatsappRoutes.init(conversationHandler);

// ── Middleware ──
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

// ── Routes ──
app.use('/api/whatsapp', whatsappRoutes.router);
app.use('/api/admin', adminRoutes);
app.use('/api', scanRoutes);

// ── Test endpoint: simulate WhatsApp conversation ──
app.post('/api/test/chat', async (req, res) => {
  try {
    const { phone, message } = req.body;
    if (!phone || !message) {
      return res.status(400).json({ error: 'phone and message required' });
    }

    const from = `whatsapp:${phone}`;
    const to = process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886';

    // Override send to capture response
    const originalSend = conversationHandler.sendMessage.bind(conversationHandler);
    const responses = [];
    conversationHandler.sendMessage = async (t, f, body) => {
      responses.push(body);
      return body;
    };

    await conversationHandler.handleIncoming(from, message, to);

    // Restore
    conversationHandler.sendMessage = originalSend;

    res.json({ success: true, responses });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Health Check ──
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    twilio: !!twilioClient,
  });
});

// ── Serve Admin Dashboard ──
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/admin.html'));
});

// ── Serve Test Chat Interface ──
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ── Start Server ──
app.listen(PORT, () => {
  console.log(`\n🚀 WhatsApp Domain Scanner Bot`);
  console.log(`   Server:    http://localhost:${PORT}`);
  console.log(`   Test Chat: http://localhost:${PORT}`);
  console.log(`   Admin:     http://localhost:${PORT}/admin`);
  console.log(`   Health:    http://localhost:${PORT}/api/health`);
  console.log(`   Webhook:   POST /api/whatsapp/webhook`);
  console.log(`\n   Twilio: ${twilioClient ? '✅ Connected' : '⚠️  Test mode (set TWILIO credentials in .env)'}`);
  console.log('');
});

module.exports = app;
